import { SupabaseClient } from "@supabase/supabase-js";
import { UserCountry, InventoryMovementType, ProductStockSummary, InventoryDashboardMetrics } from "@/types";
import { mapInventoryMovementFromDb, mapInventoryMovementToDb } from "./mappers";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Get available stock for a specific product and country.
 * Authoritative ledger: public.inventory_transactions
 */
export async function getProductStock(
  supabase: SupabaseClient,
  productId: string,
  country: UserCountry,
  /** undefined: everything (company stock). null: the warehouse. uuid: that salesman's custody. */
  holderId?: string | null
): Promise<number> {
  const client = createAdminClient() || supabase;
  let query = client
    .from("inventory_transactions")
    .select("quantity")
    .eq("product_id", productId)
    .eq("country", country);
  if (holderId === null) query = query.is("holder_id", null);
  else if (typeof holderId === "string") query = query.eq("holder_id", holderId);
  const { data, error } = await query;

  if (error) {
    console.error(`Error calculating stock for product ${productId} (${country}):`, error);
    return 0;
  }

  const total = (data || []).reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  return total;
}

/**
 * The stock location an invoice of this salesman draws from: his own custody
 * when he holds personal stock, otherwise the warehouse (null).
 */
export async function resolveStockHolder(
  supabase: SupabaseClient,
  salesmanId: string | null | undefined
): Promise<string | null> {
  if (!salesmanId) return null;
  const client = createAdminClient() || supabase;
  const { data } = await client
    .from("profiles")
    .select("role, stock_mode")
    .eq("id", salesmanId)
    .maybeSingle();
  return data && data.role === "salesperson" && data.stock_mode === "custody" ? salesmanId : null;
}

/** Holder of an existing invoice (by its salesman). */
async function holderOfInvoice(client: SupabaseClient, invoiceId: string): Promise<string | null> {
  const { data } = await client.from("invoices").select("salesman_id").eq("id", invoiceId).maybeSingle();
  return resolveStockHolder(client, data?.salesman_id);
}

type SaleRow = { product_id: string; quantity: number; batch_id?: string | null; holder_id?: string | null };

/**
 * Pick what an invoice sells out of a salesman's custody, earliest expiry first,
 * never from an expired batch. Returns one ledger row per batch used.
 */
async function allocateFromCustody(
  client: SupabaseClient,
  holderId: string,
  country: UserCountry,
  items: Array<{ productId: string; quantity: number; productName?: string }>
): Promise<SaleRow[]> {
  const today = new Date().toISOString().slice(0, 10);
  const rows: SaleRow[] = [];
  for (const item of items) {
    const { data, error } = await client
      .from("store_batch_stock")
      .select("batch_id, qty, expiry_date")
      .eq("holder_id", holderId)
      .eq("product_id", item.productId)
      .eq("country", country)
      .gt("qty", 0)
      .order("expiry_date", { ascending: true, nullsFirst: false });
    if (error) throw new Error(`Could not read the salesman's stock: ${error.message}`);
    let left = Number(item.quantity);
    for (const b of data || []) {
      if (left <= 0) break;
      if (b.expiry_date && String(b.expiry_date) < today) continue; // expired lots are never sold
      const take = Math.min(left, Number(b.qty));
      rows.push({ product_id: item.productId, quantity: take, batch_id: b.batch_id, holder_id: holderId });
      left -= take;
    }
    if (left > 0) {
      const prodName = item.productName || "Selected product";
      const have = Number(item.quantity) - left;
      throw new Error(`Insufficient stock in your custody for ${prodName}. Available (not expired): ${have}.`);
    }
  }
  return rows;
}

/**
 * Get aggregated stock summary for all active products across UAE & Oman.
 */
export async function getAllProductsStockSummary(
  supabase: SupabaseClient,
  profile?: { role: string; country: string }
): Promise<{ summaries: ProductStockSummary[]; metrics: InventoryDashboardMetrics }> {
  const client = createAdminClient() || supabase;

  // Fetch all active products with categories
  const { data: productsData, error: prodErr } = await client
    .from("products")
    .select("id, sku, name, selling_price, selling_price_omr, unit, product_categories(name)")
    .order("name", { ascending: true });

  if (prodErr) {
    console.error("Error fetching products for inventory summary:", prodErr);
    throw prodErr;
  }

  // Fetch all inventory transactions
  const { data: transactionsData, error: txErr } = await client
    .from("inventory_transactions")
    .select("product_id, country, quantity");

  if (txErr && !txErr.message.includes("does not exist")) {
    console.error("Error fetching inventory transactions:", txErr);
  }

  // Group transactions by product_id and country
  const stockMap = new Map<string, { uae: number; oman: number }>();

  (transactionsData || []).forEach((row: any) => {
    const pid = String(row.product_id);
    const countryStr = String(row.country);
    const qty = Number(row.quantity) || 0;

    if (!stockMap.has(pid)) {
      stockMap.set(pid, { uae: 0, oman: 0 });
    }
    const entry = stockMap.get(pid)!;
    if (countryStr === "Oman") {
      entry.oman += qty;
    } else {
      entry.uae += qty;
    }
  });

  let totalProducts = 0;
  let totalStockUnits = 0;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;

  // Every signed-in role sees only its own country's stock (no global admin).
  const isScoped = Boolean(profile);
  const userCountry = profile?.country;

  const summaries: ProductStockSummary[] = (productsData || []).map((p: any) => {
    totalProducts++;
    const pid = String(p.id);
    const stocks = stockMap.get(pid);

    // CRITICAL: Stock is calculated strictly from transaction ledger. No fallbacks to products.stock_quantity!
    const uaeStock = stocks ? stocks.uae : 0;
    const omanStock = stocks ? stocks.oman : 0;

    // Role-based stock visibility masking
    const visibleUaeStock = (isScoped && userCountry === "Oman") ? 0 : uaeStock;
    const visibleOmanStock = (isScoped && userCountry === "UAE") ? 0 : omanStock;
    const totalStock = isScoped
      ? (userCountry === "Oman" ? visibleOmanStock : visibleUaeStock)
      : uaeStock + omanStock;

    totalStockUnits += totalStock;

    let status: "IN STOCK" | "LOW STOCK" | "OUT OF STOCK" = "IN STOCK";
    if (totalStock <= 0) {
      status = "OUT OF STOCK";
      outOfStockProducts++;
    } else if (totalStock <= 10) {
      status = "LOW STOCK";
      lowStockProducts++;
    }

    const categoryObj = Array.isArray(p.product_categories) ? p.product_categories[0] : p.product_categories;
    const categoryName = categoryObj?.name || "General";

    return {
      productId: pid,
      productCode: p.sku || undefined,
      productName: p.name || "",
      category: categoryName,
      uaeStock: visibleUaeStock,
      omanStock: visibleOmanStock,
      totalStock,
      status,
      masterPrice: Number(userCountry === "Oman" ? p.selling_price_omr : p.selling_price) || 0,
      unit: p.unit || "Item",
    };
  });

  const metrics: InventoryDashboardMetrics = {
    totalProducts,
    totalStockUnits,
    lowStockProducts,
    outOfStockProducts,
  };

  return { summaries, metrics };
}

/**
 * Record a manual or automated inventory transaction.
 */
export async function recordInventoryMovement(
  supabase: SupabaseClient,
  payload: {
    productId: string;
    country: UserCountry;
    movementType: InventoryMovementType;
    quantity: number;
    referenceType?: string;
    referenceId?: string;
    reason?: string;
    notes?: string;
    createdBy?: string;
  }
) {
  const client = createAdminClient() || supabase;
  const dbPayload = mapInventoryMovementToDb(payload);

  const { data, error } = await client
    .from("inventory_transactions")
    .insert([dbPayload])
    .select()
    .single();

  if (error) {
    console.error("Failed to record inventory transaction:", error);
    throw new Error(`Inventory transaction error: ${error.message}`);
  }

  return mapInventoryMovementFromDb(data);
}

/**
 * Server-side atomic validation and deduction of inventory for a confirmed/posted invoice.
 */
export async function validateAndProcessInvoiceInventory(
  supabase: SupabaseClient,
  items: Array<{ productId: string; quantity: number; productName?: string }>,
  country: UserCountry,
  invoiceId: string,
  invoiceNumber: string,
  userId: string
) {
  const client = createAdminClient() || supabase;

  // Filter out items without a valid product_id or with 0 quantity
  const validItems = items.filter((item) => item.productId && Number(item.quantity) > 0);
  if (validItems.length === 0) return;

  const holderId = await holderOfInvoice(client, invoiceId);

  let saleRows: SaleRow[];
  if (holderId) {
    // Salesman holding personal stock: sell from his own batches, earliest expiry first.
    saleRows = await allocateFromCustody(client, holderId, country, validItems);
  } else {
    // 1. Atomic Stock Validation against the warehouse (server is source of truth)
    for (const item of validItems) {
      const currentStock = await getProductStock(client, item.productId, country, null);
      const requestedQty = Number(item.quantity);

      if (currentStock < requestedQty) {
        const prodName = item.productName || "Selected product";
        throw new Error(`Insufficient stock for ${prodName}. Available quantity: ${currentStock}.`);
      }
    }
    saleRows = validItems.map((item) => ({ product_id: item.productId, quantity: Number(item.quantity) }));
  }

  // 2. Process Sale transactions using live DB CHECK constraint value: 'Sale'
  const transactions = saleRows.map((row) => ({
    product_id: row.product_id,
    country,
    transaction_type: "Sale",
    quantity: -Math.abs(Number(row.quantity)), // Sale is deduction (-qty)
    reference_type: "INVOICE",
    reference_id: invoiceId,
    remarks: `Confirmed Invoice ${invoiceNumber}`,
    created_by: userId || null,
    holder_id: row.holder_id ?? null,
    batch_id: row.batch_id ?? null,
  }));

  const { error: insErr } = await client.from("inventory_transactions").insert(transactions);
  if (insErr) {
    console.error("Error inserting invoice inventory transactions:", insErr);
    throw new Error(`Failed to deduct inventory: ${insErr.message}`);
  }
}

/**
 * Reconcile inventory transactions on Invoice editing.
 * Calculates net delta per product between previously posted Sale/Return transactions for this invoice and the updated quantities.
 */
export async function reconcileInvoiceInventoryOnEdit(
  supabase: SupabaseClient,
  invoiceId: string,
  invoiceNumber: string,
  newItems: Array<{ productId: string; quantity: number; productName?: string }>,
  country: UserCountry,
  userId: string
) {
  const client = createAdminClient() || supabase;

  // 1. Fetch previous inventory transactions for this invoice
  const { data: prevTransactions, error: prevErr } = await client
    .from("inventory_transactions")
    .select("product_id, quantity, batch_id, holder_id")
    .eq("reference_id", invoiceId);

  if (prevErr) {
    console.error("Error fetching existing invoice transactions for edit reconciliation:", prevErr);
  }

  // Net deducted quantity per product, batch and stock holder for this invoice
  const previousNetMap = new Map<string, { product_id: string; batch_id: string | null; holder_id: string | null; net: number }>();
  (prevTransactions || []).forEach((m: any) => {
    const key = `${m.product_id}|${m.batch_id || ""}|${m.holder_id || ""}`;
    const cur = previousNetMap.get(key) || { product_id: String(m.product_id), batch_id: m.batch_id || null, holder_id: m.holder_id || null, net: 0 };
    cur.net += Number(m.quantity) || 0;
    previousNetMap.set(key, cur);
  });

  // Step A: Restore original stock consumed by this invoice (Return transactions)
  const returnTransactions: any[] = [];
  previousNetMap.forEach((e) => {
    if (e.net < 0) { // net is negative for Sale (-qty)
      returnTransactions.push({
        product_id: e.product_id,
        country,
        transaction_type: "Return",
        quantity: Math.abs(e.net),
        reference_type: "INVOICE",
        reference_id: invoiceId,
        remarks: `Reversal for edit of Invoice ${invoiceNumber}`,
        created_by: userId || null,
        batch_id: e.batch_id,
        holder_id: e.holder_id,
      });
    }
  });

  let insertedReturnIds: string[] = [];
  if (returnTransactions.length > 0) {
    const { data: returnData, error: retErr } = await client
      .from("inventory_transactions")
      .insert(returnTransactions)
      .select("id");

    if (retErr) {
      console.error("Failed to insert stock reversal transactions on edit:", retErr);
      throw new Error(`Failed to restore original stock for edit: ${retErr.message}`);
    }
    insertedReturnIds = (returnData || []).map((r: any) => r.id);
  }

  // Step B: Validate and deduct new items against freshly restored stock
  try {
    const validItems = newItems.filter((item) => item.productId && Number(item.quantity) > 0);
    if (validItems.length > 0) {
      const holderId = await holderOfInvoice(client, invoiceId);
      let saleRows: SaleRow[];
      if (holderId) {
        saleRows = await allocateFromCustody(client, holderId, country, validItems);
      } else {
        // Validate stock availability in the warehouse for each new line item
        for (const item of validItems) {
          const currentStock = await getProductStock(client, item.productId, country, null);
          const requestedQty = Number(item.quantity);

          if (currentStock < requestedQty) {
            const prodName = item.productName || "Selected product";
            throw new Error(`Insufficient stock for ${prodName}. Available quantity: ${currentStock}.`);
          }
        }
        saleRows = validItems.map((item) => ({ product_id: item.productId, quantity: Number(item.quantity) }));
      }

      // Deduct new inventory quantities
      const saleTransactions = saleRows.map((row) => ({
        product_id: row.product_id,
        country,
        transaction_type: "Sale",
        quantity: -Math.abs(Number(row.quantity)),
        reference_type: "INVOICE",
        reference_id: invoiceId,
        remarks: `Updated Invoice ${invoiceNumber}`,
        created_by: userId || null,
        holder_id: row.holder_id ?? null,
        batch_id: row.batch_id ?? null,
      }));

      const { error: saleErr } = await client.from("inventory_transactions").insert(saleTransactions);
      if (saleErr) {
        throw new Error(`Failed to deduct updated invoice inventory: ${saleErr.message}`);
      }
    }
  } catch (err: any) {
    // ROLLBACK: If new item deduction fails, remove inserted return transactions to leave DB in original state
    if (insertedReturnIds.length > 0) {
      await client.from("inventory_transactions").delete().in("id", insertedReturnIds);
    }
    throw err;
  }
}

/**
 * Reverse all inventory deductions when an invoice is cancelled or soft-deleted.
 * Creates Return (+quantity) transactions so original Sale history is never erased.
 */
export async function reverseInvoiceInventoryOnCancel(
  supabase: SupabaseClient,
  invoiceId: string,
  invoiceNumber: string,
  country: UserCountry,
  userId: string
) {
  const client = createAdminClient() || supabase;

  // Fetch all existing transactions for this invoice
  const { data: existingTransactions, error: fetchErr } = await client
    .from("inventory_transactions")
    .select("product_id, quantity, batch_id, holder_id")
    .eq("reference_id", invoiceId);

  if (fetchErr || !existingTransactions || existingTransactions.length === 0) {
    return;
  }

  // Net remaining balance per product, batch and holder for this invoice
  const netMap = new Map<string, { product_id: string; batch_id: string | null; holder_id: string | null; net: number }>();
  existingTransactions.forEach((m: any) => {
    const key = `${m.product_id}|${m.batch_id || ""}|${m.holder_id || ""}`;
    const cur = netMap.get(key) || { product_id: String(m.product_id), batch_id: m.batch_id || null, holder_id: m.holder_id || null, net: 0 };
    cur.net += Number(m.quantity) || 0;
    netMap.set(key, cur);
  });

  const reversalTransactions: any[] = [];
  netMap.forEach((e) => {
    // If net is negative (e.g. -5), we reverse with +5, back to the same batch and holder
    if (e.net < 0) {
      reversalTransactions.push({
        product_id: e.product_id,
        country,
        transaction_type: "Return",
        quantity: Math.abs(e.net),
        reference_type: "INVOICE",
        reference_id: invoiceId,
        remarks: `Cancelled Invoice ${invoiceNumber}`,
        created_by: userId || null,
        batch_id: e.batch_id,
        holder_id: e.holder_id,
      });
    }
  });

  if (reversalTransactions.length > 0) {
    const { error: revErr } = await client.from("inventory_transactions").insert(reversalTransactions);
    if (revErr) {
      console.error("Error reversing inventory on invoice cancellation:", revErr);
      throw new Error(`Failed to reverse inventory for cancelled invoice: ${revErr.message}`);
    }
  }
}

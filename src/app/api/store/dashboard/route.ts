import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES, NEAR_EXPIRY_DAYS } from "@/lib/store";

export const dynamic = "force-dynamic";

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Stock overview of the user's country: store vs salesmen, by company, expiry, low stock. */
export async function GET() {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const country = profile.country;

    const [products, moves, batches, salesmen, pending] = await Promise.all([
      fetchAll<any>((f, t) => admin.from("products").select("id, name, manufacturer, brand, unit, minimum_stock, is_active").range(f, t)),
      fetchAll<any>((f, t) => admin.from("inventory_transactions").select("product_id, holder_id, quantity").eq("country", country).range(f, t)),
      fetchAll<any>((f, t) => admin.from("store_batch_stock").select("product_id, batch_id, batch_no, expiry_date, qty, holder_id").eq("country", country).gt("qty", 0).range(f, t)),
      admin.from("profiles").select("id, full_name, stock_mode").eq("role", "salesperson").eq("country", country).eq("is_active", true),
      admin.from("stock_returns").select("id", { count: "exact", head: true }).eq("country", country).eq("status", "Pending"),
    ]);

    const nameOf = new Map<string, string>((salesmen.data || []).map((s: any) => [s.id, s.full_name]));
    const prod = new Map<string, any>(products.map((p: any) => [p.id, p]));

    // Quantity per product: in the store and with salesmen.
    const per = new Map<string, { store: number; custody: number }>();
    const bySalesman = new Map<string, { units: number; skus: Set<string> }>();
    for (const m of moves) {
      const e = per.get(m.product_id) || { store: 0, custody: 0 };
      if (m.holder_id) {
        e.custody += Number(m.quantity) || 0;
        const s = bySalesman.get(m.holder_id) || { units: 0, skus: new Set<string>() };
        s.units += Number(m.quantity) || 0;
        bySalesman.set(m.holder_id, s);
      } else {
        e.store += Number(m.quantity) || 0;
      }
      per.set(m.product_id, e);
    }
    // SKU counts per salesman come from the batch view.
    for (const b of batches) {
      if (!b.holder_id) continue;
      const s = bySalesman.get(b.holder_id) || { units: 0, skus: new Set<string>() };
      s.skus.add(b.product_id);
      bySalesman.set(b.holder_id, s);
    }

    const companyOf = (p: any) => (p?.manufacturer || p?.brand || "Unassigned").trim() || "Unassigned";
    const companies = new Map<string, { company: string; store: number; custody: number; skus: number }>();
    let storeUnits = 0;
    let custodyUnits = 0;
    let skusInStock = 0;
    const lowStock: any[] = [];
    for (const [pid, q] of per) {
      const p = prod.get(pid);
      if (!p) continue;
      const total = q.store + q.custody;
      storeUnits += q.store;
      custodyUnits += q.custody;
      if (total > 0) skusInStock++;
      const c = companies.get(companyOf(p)) || { company: companyOf(p), store: 0, custody: 0, skus: 0 };
      c.store += q.store;
      c.custody += q.custody;
      if (total > 0) c.skus++;
      companies.set(c.company, c);
      const min = Number(p.minimum_stock) || 0;
      if (p.is_active !== false && q.store <= Math.max(min, 0) && total > 0 && min > 0) {
        lowStock.push({ productId: pid, name: p.name, store: q.store, custody: q.custody, minimum: min });
      }
    }

    const today = new Date();
    const dayMs = 86400000;
    const lots = batches
      .filter((b: any) => b.expiry_date)
      .map((b: any) => {
        const days = Math.ceil((new Date(b.expiry_date).getTime() - today.getTime()) / dayMs);
        const p = prod.get(b.product_id);
        return {
          productId: b.product_id,
          product: p?.name || "Product",
          company: companyOf(p),
          batchNo: b.batch_no,
          expiry: b.expiry_date,
          days,
          qty: Number(b.qty),
          location: b.holder_id ? nameOf.get(b.holder_id) || "Salesman" : "Store",
        };
      });
    const expired = lots.filter((l) => l.days < 0).sort((a, b) => a.days - b.days);
    const nearExpiry = lots.filter((l) => l.days >= 0 && l.days <= NEAR_EXPIRY_DAYS).sort((a, b) => a.days - b.days);

    return NextResponse.json({
      country,
      nearExpiryDays: NEAR_EXPIRY_DAYS,
      totals: {
        storeUnits,
        custodyUnits,
        totalUnits: storeUnits + custodyUnits,
        skusInStock,
        expiredUnits: expired.reduce((s, l) => s + l.qty, 0),
        nearExpiryUnits: nearExpiry.reduce((s, l) => s + l.qty, 0),
        pendingReturns: pending.count || 0,
      },
      byCompany: Array.from(companies.values())
        .map((c) => ({ ...c, total: c.store + c.custody }))
        .filter((c) => c.total !== 0)
        .sort((a, b) => b.total - a.total),
      nearExpiry,
      expired,
      lowStock: lowStock.sort((a, b) => a.store - b.store).slice(0, 50),
      salesmen: (salesmen.data || [])
        .filter((s: any) => s.stock_mode === "custody")
        .map((s: any) => {
          const e = bySalesman.get(s.id);
          return { id: s.id, name: s.full_name, units: e?.units || 0, skus: e?.skus.size || 0 };
        })
        .sort((a: any, b: any) => b.units - a.units),
    });
  } catch (e) {
    return storeError(e, "Failed to load the stock overview");
  }
}

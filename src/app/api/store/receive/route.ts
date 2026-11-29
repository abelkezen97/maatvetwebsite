import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const { data, error } = await admin
      .from("stock_receipts")
      .select("id, receipt_number, receipt_date, supplier, reference, notes, created_at, stock_receipt_items(quantity, products(name), product_batches:batch_id(batch_no, expiry_date))")
      .eq("country", profile.country)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return NextResponse.json({ receipts: data || [] });
  } catch (e) {
    return storeError(e, "Failed to load stock receipts");
  }
}

/** Receive stock into the warehouse, by batch with expiry. */
export async function POST(request: Request) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const body = await request.json();
    const { data, error } = await admin.rpc("store_receive_stock", {
      p_actor: profile.id,
      p_items: Array.isArray(body.items) ? body.items : [],
      p_supplier: body.supplier ?? null,
      p_reference: body.reference ?? null,
      p_notes: body.notes ?? null,
      p_date: body.date || null,
    });
    if (error) throw error;
    return NextResponse.json({ success: true, id: data });
  } catch (e) {
    return storeError(e, "Failed to receive stock");
  }
}

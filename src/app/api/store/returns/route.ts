import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Returns of the country (store) or of the signed-in salesman (his own). */
export async function GET(request: Request) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES, "salesperson"]);
    const admin = adminOrFail();
    const status = new URL(request.url).searchParams.get("status");
    let q = admin
      .from("stock_returns")
      .select("id, return_number, status, notes, reject_reason, created_at, confirmed_at, salesperson_id, salesperson:profiles!stock_returns_salesperson_id_fkey(full_name), stock_return_items(id, quantity_requested, quantity_received, condition, products(name), product_batches:batch_id(batch_no, expiry_date))")
      .eq("country", profile.country)
      .order("created_at", { ascending: false })
      .limit(100);
    if (profile.role === "salesperson") q = q.eq("salesperson_id", profile.id);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ returns: data || [] });
  } catch (e) {
    return storeError(e, "Failed to load returns");
  }
}

/** A salesman sends unsold stock back (for himself), or the store records it for him. */
export async function POST(request: Request) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES, "salesperson"]);
    const admin = adminOrFail();
    const body = await request.json();
    const salespersonId = profile.role === "salesperson" ? profile.id : body.salespersonId;
    const { data, error } = await admin.rpc("store_request_return", {
      p_actor: profile.id,
      p_salesperson: salespersonId,
      p_items: Array.isArray(body.items) ? body.items : [],
      p_notes: body.notes ?? null,
    });
    if (error) throw error;
    return NextResponse.json({ success: true, id: data });
  } catch (e) {
    return storeError(e, "Failed to create return");
  }
}

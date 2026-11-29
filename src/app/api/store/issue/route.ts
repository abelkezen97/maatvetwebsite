import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const { data, error } = await admin
      .from("stock_issues")
      .select("id, issue_number, issue_date, notes, created_at, salesperson:profiles!stock_issues_salesperson_id_fkey(full_name), stock_issue_items(quantity, products(name), product_batches:batch_id(batch_no, expiry_date))")
      .eq("country", profile.country)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return NextResponse.json({ issues: data || [] });
  } catch (e) {
    return storeError(e, "Failed to load issues");
  }
}

/** Issue stock from the warehouse to a salesman. */
export async function POST(request: Request) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const body = await request.json();
    const { data, error } = await admin.rpc("store_issue_stock", {
      p_actor: profile.id,
      p_salesperson: body.salespersonId,
      p_items: Array.isArray(body.items) ? body.items : [],
      p_notes: body.notes ?? null,
    });
    if (error) throw error;
    return NextResponse.json({ success: true, id: data });
  } catch (e) {
    return storeError(e, "Failed to issue stock");
  }
}

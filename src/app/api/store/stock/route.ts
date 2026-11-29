import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Batches with stock in one place.
 *   ?holder=warehouse            the store
 *   ?holder=<salesman id>        that salesman's custody (a salesman may only ask for his own)
 *   ?usable=1                    leave out expired batches (for issuing)
 */
export async function GET(request: Request) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES, "salesperson"]);
    const admin = adminOrFail();
    const { searchParams } = new URL(request.url);
    const holder = searchParams.get("holder") || "warehouse";
    const usable = searchParams.get("usable") === "1";

    const isStore = profile.role !== "salesperson";
    if (!isStore && holder !== profile.id) {
      return NextResponse.json({ error: "You can only see your own stock" }, { status: 403 });
    }

    let q = admin
      .from("store_batch_stock")
      .select("product_id, batch_id, batch_no, expiry_date, qty, holder_id, products(name, sku, unit, manufacturer, brand)")
      .eq("country", profile.country)
      .gt("qty", 0);
    q = holder === "warehouse" ? q.is("holder_id", null) : q.eq("holder_id", holder);
    if (usable) q = q.or(`expiry_date.is.null,expiry_date.gte.${new Date().toISOString().slice(0, 10)}`);
    const { data, error } = await q.order("expiry_date", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ batches: data || [] });
  } catch (e) {
    return storeError(e, "Failed to load stock");
  }
}

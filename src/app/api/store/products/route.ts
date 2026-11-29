import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Product list for the store forms (no prices). */
export async function GET() {
  try {
    await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const { data, error } = await admin
      .from("products")
      .select("id, name, sku, manufacturer, brand, unit, pack_size, is_active")
      .order("name", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ products: (data || []).filter((p: any) => p.is_active !== false) });
  } catch (e) {
    return storeError(e, "Failed to load products");
  }
}

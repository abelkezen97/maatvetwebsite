import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Active salesmen of the user's country, with whether they hold personal stock. */
export async function GET() {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const { data, error } = await admin
      .from("profiles")
      .select("id, full_name, stock_mode")
      .eq("role", "salesperson")
      .eq("is_active", true)
      .eq("country", profile.country)
      .order("full_name", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ salesmen: data || [] });
  } catch (e) {
    return storeError(e, "Failed to load salesmen");
  }
}

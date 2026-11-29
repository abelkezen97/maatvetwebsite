import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/guard";
import { adminOrFail, storeError, STORE_ROLES } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The store confirms (with the quantity and condition actually received) or rejects a return. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { profile } = await requireAuth([...STORE_ROLES]);
    const admin = adminOrFail();
    const { id } = await params;
    const body = await request.json();
    const { error } = await admin.rpc("store_resolve_return", {
      p_actor: profile.id,
      p_return: id,
      p_approve: body.action !== "reject",
      p_lines: Array.isArray(body.lines) ? body.lines : null,
      p_reason: body.reason ?? null,
    });
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (e) {
    return storeError(e, "Failed to update return");
  }
}

import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth/guard";
import { createAdminClient } from "@/utils/supabase/admin";

/** Roles that run the store. A salesman may only touch his own custody. */
export const STORE_ROLES = ["store_admin", "super_admin", "accountant"] as const;

export function adminOrFail() {
  const admin = createAdminClient();
  if (!admin) throw new AuthError("Server misconfiguration: service role key missing", 500);
  return admin;
}

/** Turn a thrown error (auth or database function) into a JSON response. */
export function storeError(error: any, fallback: string) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const msg = String(error?.message || fallback);
  // Messages raised by our database functions are written for people.
  const friendly = !/permission denied|violates|relation|column|syntax/i.test(msg);
  console.error(fallback, error);
  return NextResponse.json({ error: friendly ? msg : fallback }, { status: friendly ? 400 : 500 });
}

export const NEAR_EXPIRY_DAYS = 90;

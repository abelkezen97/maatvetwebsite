"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/store", label: "Overview" },
  { href: "/store/receive", label: "Receive stock" },
  { href: "/store/issue", label: "Issue to salesman" },
  { href: "/store/returns", label: "Returns" },
];

/** Tab row shared by all store pages. */
export function StoreTabs() {
  const pathname = usePathname();
  return (
    <div className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist">
      {TABS.map((t) => {
        const active = t.href === "/store" ? pathname === "/store" : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold transition ${
              active ? "bg-[#1B2A4A] text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 focus:border-[#1B2A4A] focus:outline-none";
export const labelCls = "mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600";

/** Days until a date, negative when past. */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  return Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
}

export function ExpiryBadge({ date }: { date: string | null | undefined }) {
  const d = daysUntil(date);
  if (d === null) return <span className="text-xs text-slate-400">No expiry</span>;
  const cls = d < 0 ? "bg-rose-50 text-rose-700 border-rose-200" : d <= 90 ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-emerald-50 text-emerald-700 border-emerald-200";
  const text = d < 0 ? `Expired ${-d}d ago` : d === 0 ? "Expires today" : `${d} days`;
  return <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-bold ${cls}`}>{text}</span>;
}

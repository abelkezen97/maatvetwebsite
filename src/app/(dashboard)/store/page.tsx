"use client";

import React, { useEffect, useState } from "react";
import { Boxes, Truck, Users, Clock, AlertTriangle, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DashboardCard } from "@/components/DashboardCard";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { EmptyState } from "@/components/EmptyState";
import { StoreTabs, ExpiryBadge } from "@/components/StoreTabs";
import { useAuth } from "@/hooks/useAuth";
import Link from "next/link";

interface Overview {
  country: string;
  nearExpiryDays: number;
  totals: { storeUnits: number; custodyUnits: number; totalUnits: number; skusInStock: number; expiredUnits: number; nearExpiryUnits: number; pendingReturns: number };
  byCompany: { company: string; store: number; custody: number; total: number; skus: number }[];
  nearExpiry: { product: string; company: string; batchNo: string; expiry: string; days: number; qty: number; location: string }[];
  expired: { product: string; company: string; batchNo: string; expiry: string; days: number; qty: number; location: string }[];
  lowStock: { productId: string; name: string; store: number; custody: number; minimum: number }[];
  salesmen: { id: string; name: string; units: number; skus: number }[];
}

const num = (n: number) => n.toLocaleString("en-US");

function LotTable({ rows }: { rows: Overview["nearExpiry"] }) {
  if (rows.length === 0) return <EmptyState compact title="Nothing here" description="No batches in this list." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
            <th className="py-2 pr-3">Product</th>
            <th className="py-2 pr-3">Company</th>
            <th className="py-2 pr-3">Batch</th>
            <th className="py-2 pr-3">Where</th>
            <th className="py-2 pr-3 text-right">Qty</th>
            <th className="py-2">Expiry</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l, i) => (
            <tr key={i} className="border-b border-slate-50">
              <td className="py-2 pr-3 font-semibold text-slate-800">{l.product}</td>
              <td className="py-2 pr-3 text-slate-600">{l.company}</td>
              <td className="py-2 pr-3 font-mono text-xs">{l.batchNo}</td>
              <td className="py-2 pr-3 text-slate-600">{l.location}</td>
              <td className="py-2 pr-3 text-right font-bold tabular-nums">{num(l.qty)}</td>
              <td className="py-2"><ExpiryBadge date={l.expiry} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StoreOverviewPage() {
  const { profile } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"near" | "expired">("near");

  useEffect(() => {
    fetch("/api/store/dashboard")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 pb-10 md:px-8">
      <PageHeader title="Store" description={`Stock in ${profile?.country || ""}: store, salesmen, expiry`} />
      <StoreTabs />

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</div>}
      {!data && !error && <LoadingSkeleton type="dashboard" />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 xl:grid-cols-6">
            <DashboardCard title="Total stock" value={num(data.totals.totalUnits)} description={`${data.totals.skusInStock} products`} icon={Boxes} theme="teal" />
            <DashboardCard title="In the store" value={num(data.totals.storeUnits)} icon={Truck} theme="indigo" />
            <DashboardCard title="With salesmen" value={num(data.totals.custodyUnits)} icon={Users} theme="emerald" />
            <DashboardCard title={`Expiring ≤ ${data.nearExpiryDays} days`} value={num(data.totals.nearExpiryUnits)} icon={Clock} theme="amber" />
            <DashboardCard title="Expired" value={num(data.totals.expiredUnits)} icon={AlertTriangle} theme="rose" />
            <DashboardCard title="Returns to confirm" value={data.totals.pendingReturns} icon={Undo2} theme="amber" onClick={() => (window.location.href = "/store/returns")} />
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-lg font-extrabold text-slate-800">Stock by company</h2>
            {data.byCompany.length === 0 ? (
              <EmptyState compact title="No stock yet" description="Receive stock to see it here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-3">Company</th>
                      <th className="py-2 pr-3 text-right">Products</th>
                      <th className="py-2 pr-3 text-right">In store</th>
                      <th className="py-2 pr-3 text-right">With salesmen</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byCompany.map((c) => (
                      <tr key={c.company} className="border-b border-slate-50">
                        <td className="py-2 pr-3 font-semibold text-slate-800">{c.company}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{c.skus}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(c.store)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(c.custody)}</td>
                        <td className="py-2 text-right font-bold tabular-nums">{num(c.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-slate-800">Expiry</h2>
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                <button onClick={() => setTab("near")} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${tab === "near" ? "bg-white shadow-sm" : "text-slate-500"}`}>
                  Near expiry ({data.nearExpiry.length})
                </button>
                <button onClick={() => setTab("expired")} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${tab === "expired" ? "bg-white shadow-sm" : "text-slate-500"}`}>
                  Expired ({data.expired.length})
                </button>
              </div>
            </div>
            <LotTable rows={tab === "near" ? data.nearExpiry : data.expired} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-lg font-extrabold text-slate-800">Stock with each salesman</h2>
              {data.salesmen.length === 0 ? (
                <EmptyState compact title="No salesman holds stock" description="Switch on “holds personal stock” on a salesman's profile (Users) to issue stock to him." />
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-3">Salesman</th>
                      <th className="py-2 pr-3 text-right">Products</th>
                      <th className="py-2 text-right">Units</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.salesmen.map((s) => (
                      <tr key={s.id} className="border-b border-slate-50">
                        <td className="py-2 pr-3 font-semibold text-slate-800">{s.name}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{s.skus}</td>
                        <td className="py-2 text-right font-bold tabular-nums">{num(s.units)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-lg font-extrabold text-slate-800">Low in the store</h2>
              {data.lowStock.length === 0 ? (
                <EmptyState compact title="Nothing is low" description="Products at or below their minimum stock show here." />
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3 text-right">In store</th>
                      <th className="py-2 text-right">Minimum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lowStock.map((p) => (
                      <tr key={p.productId} className="border-b border-slate-50">
                        <td className="py-2 pr-3 font-semibold text-slate-800">{p.name}</td>
                        <td className="py-2 pr-3 text-right font-bold tabular-nums text-rose-700">{num(p.store)}</td>
                        <td className="py-2 text-right tabular-nums">{num(p.minimum)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <p className="text-xs text-slate-500">
            Stock is counted by batch from the day a store admin starts receiving it here. <Link href="/store/receive" className="font-bold text-[#1B2A4A] underline">Receive stock</Link>
          </p>
        </>
      )}
    </div>
  );
}

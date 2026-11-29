"use client";

import React, { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ExpiryBadge, inputCls, labelCls } from "@/components/StoreTabs";
import { useAuth } from "@/hooks/useAuth";
import { useDialog } from "@/components/DialogProvider";

interface Batch { product_id: string; batch_id: string; batch_no: string; expiry_date: string | null; qty: number; products: { name: string } }

/** A salesman's own stock (issued by the store) and his returns to the store. */
export default function MyStockPage() {
  const { profile } = useAuth();
  const { toast } = useDialog();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => {
    if (!profile) return;
    Promise.all([
      fetch(`/api/store/stock?holder=${profile.id}`).then((r) => r.json()),
      fetch("/api/store/returns").then((r) => r.json()),
    ])
      .then(([s, r]) => {
        setBatches(s.batches || []);
        setReturns(r.returns || []);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingByBatch = new Map<string, number>();
  returns.filter((r) => r.status === "Pending").forEach((r) =>
    (r.stock_return_items || []).forEach((it: any) => {
      const key = it.product_batches?.batch_no + "|" + it.products?.name;
      pendingByBatch.set(key, (pendingByBatch.get(key) || 0) + it.quantity_requested);
    })
  );

  const submit = async () => {
    const items = Object.entries(qty)
      .map(([batch_id, v]) => ({ batch_id, quantity: Number(v) }))
      .filter((i) => i.quantity > 0);
    if (items.length === 0) return toast("Enter the quantity you are returning.");
    setSaving(true);
    try {
      const res = await fetch("/api/store/returns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, notes }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      toast("Return sent. The store will confirm it when the goods arrive.", "success");
      setQty({});
      setNotes("");
      load();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setSaving(false);
    }
  };

  const total = batches.reduce((s, b) => s + Number(b.qty), 0);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 pb-10 md:px-8">
      <PageHeader title="My stock" description="Stock issued to you by the store. Invoices take from it; send back what you do not sell." />

      {profile?.stock_mode !== "custody" && !loading && (
        <EmptyState title="You do not hold personal stock" description="Your invoices use the store stock directly." />
      )}

      {profile?.stock_mode === "custody" && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold text-slate-800">In my hands</h2>
              <span className="text-sm font-bold text-slate-500">{total.toLocaleString("en-US")} units</span>
            </div>
            {batches.length === 0 && !loading ? (
              <EmptyState compact title="No stock with you" description="Ask the store admin to issue stock." />
            ) : (
              <div className="space-y-2">
                {batches.map((b) => {
                  const pend = pendingByBatch.get(b.batch_no + "|" + b.products?.name) || 0;
                  return (
                    <div key={b.batch_id} className="grid items-center gap-3 rounded-xl border border-slate-100 p-3 md:grid-cols-[3fr_auto_auto_1fr]">
                      <div className="text-sm">
                        <div className="font-semibold text-slate-800">{b.products?.name}</div>
                        <div className="font-mono text-xs text-slate-500">batch {b.batch_no}</div>
                      </div>
                      <ExpiryBadge date={b.expiry_date} />
                      <div className="text-right text-sm"><b className="tabular-nums">{b.qty}</b>{pend > 0 && <span className="ml-1 text-xs text-amber-700">({pend} on its way back)</span>}</div>
                      <div>
                        <label className={labelCls}>Send back</label>
                        <input type="number" min={0} max={b.qty - pend} inputMode="numeric" className={inputCls} value={qty[b.batch_id] || ""} onChange={(e) => setQty({ ...qty, [b.batch_id]: e.target.value })} />
                      </div>
                    </div>
                  );
                })}
                <div className="pt-2">
                  <label className={labelCls}>Note for the store (optional)</label>
                  <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
                <button disabled={saving} onClick={submit} className="mt-2 rounded-xl bg-[#1B2A4A] px-6 py-3 text-sm font-bold text-white hover:bg-[#243659] disabled:opacity-60">
                  {saving ? "Sending…" : "Return to the store"}
                </button>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-lg font-extrabold text-slate-800">My returns</h2>
            {returns.length === 0 ? (
              <EmptyState compact title="No returns yet" />
            ) : (
              <div className="space-y-2">
                {returns.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-sm">
                    <span className="font-bold text-slate-800">{r.return_number}</span>
                    <span className="text-slate-600">{(r.stock_return_items || []).map((it: any) => `${it.products?.name} ${it.quantity_requested}`).join(", ")}</span>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${r.status === "Confirmed" ? "bg-emerald-50 text-emerald-700" : r.status === "Pending" ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700"}`}>
                      {r.status}{r.status === "Rejected" && r.reject_reason ? `: ${r.reject_reason}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

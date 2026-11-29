"use client";

import React, { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StoreTabs, inputCls, ExpiryBadge } from "@/components/StoreTabs";
import { EmptyState } from "@/components/EmptyState";
import { useDialog } from "@/components/DialogProvider";

type Cond = "Good" | "Damaged" | "Expired";

export default function StoreReturnsPage() {
  const { toast, prompt } = useDialog();
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState<Record<string, { qty: string; cond: Cond }>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = () =>
    fetch("/api/store/returns")
      .then((r) => r.json())
      .then((j) => setReturns(j.returns || []))
      .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const val = (it: any) => edits[it.id] || { qty: String(it.quantity_requested), cond: "Good" as Cond };

  const confirm = async (r: any) => {
    const lines = (r.stock_return_items || []).map((it: any) => ({ item_id: it.id, quantity_received: Number(val(it).qty), condition: val(it).cond }));
    setBusy(r.id);
    try {
      const res = await fetch(`/api/store/returns/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm", lines }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      toast("Return confirmed. Good stock is back in the store.", "success");
      load();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(null);
    }
  };

  const reject = async (r: any) => {
    const reason = await prompt({ title: "Reject this return?", message: "Tell the salesman why. The stock stays with him.", confirmText: "Reject", placeholder: "Reason" });
    if (reason === null) return;
    setBusy(r.id);
    try {
      const res = await fetch(`/api/store/returns/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reject", reason }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      load();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(null);
    }
  };

  const pending = returns.filter((r) => r.status === "Pending");
  const done = returns.filter((r) => r.status !== "Pending");

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 pb-10 md:px-8">
      <PageHeader title="Returns" description="Check what a salesman brings back, then confirm it into the store" />
      <StoreTabs />

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-slate-800">To confirm ({pending.length})</h2>
        {!loading && pending.length === 0 && <EmptyState compact title="No returns waiting" description="When a salesman sends unsold stock back, it appears here." />}
        {pending.map((r) => (
          <div key={r.id} className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-slate-800">{r.return_number} · {r.salesperson?.full_name}</div>
              <div className="text-xs text-slate-500">{new Date(r.created_at).toLocaleString()}</div>
            </div>
            {r.notes && <p className="mt-1 text-sm text-slate-600">{r.notes}</p>}
            <div className="mt-3 space-y-2">
              {(r.stock_return_items || []).map((it: any) => (
                <div key={it.id} className="grid items-center gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-[3fr_auto_1fr_1fr]">
                  <div className="text-sm">
                    <div className="font-semibold text-slate-800">{it.products?.name}</div>
                    <div className="font-mono text-xs text-slate-500">{it.product_batches?.batch_no}</div>
                  </div>
                  <ExpiryBadge date={it.product_batches?.expiry_date} />
                  <div>
                    <div className="mb-1 text-xs font-bold uppercase text-slate-500">Received (sent {it.quantity_requested})</div>
                    <input type="number" min={0} max={it.quantity_requested} className={inputCls} value={val(it).qty} onChange={(e) => setEdits({ ...edits, [it.id]: { ...val(it), qty: e.target.value } })} />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-bold uppercase text-slate-500">Condition</div>
                    <select className={inputCls} value={val(it).cond} onChange={(e) => setEdits({ ...edits, [it.id]: { ...val(it), cond: e.target.value as Cond } })}>
                      <option>Good</option>
                      <option>Damaged</option>
                      <option>Expired</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={busy === r.id} onClick={() => confirm(r)} className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Confirm receipt</button>
              <button disabled={busy === r.id} onClick={() => reject(r)} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Reject</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Good stock goes back to the store. Damaged or expired stock is written off.</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-extrabold text-slate-800">History</h2>
        {done.length === 0 ? (
          <EmptyState compact title="No past returns" />
        ) : (
          <div className="space-y-2">
            {done.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-sm">
                <span className="font-bold text-slate-800">{r.return_number} · {r.salesperson?.full_name}</span>
                <span className="text-slate-600">
                  {(r.stock_return_items || []).map((it: any) => `${it.products?.name} ${it.quantity_received ?? it.quantity_requested}${it.condition && it.condition !== "Good" ? " (" + it.condition + ")" : ""}`).join(", ")}
                </span>
                <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${r.status === "Confirmed" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{r.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

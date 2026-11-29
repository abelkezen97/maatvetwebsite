"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StoreTabs, inputCls, labelCls, ExpiryBadge } from "@/components/StoreTabs";
import { EmptyState } from "@/components/EmptyState";
import { useDialog } from "@/components/DialogProvider";

interface Batch { product_id: string; batch_id: string; batch_no: string; expiry_date: string | null; qty: number; products: { name: string; manufacturer?: string } }
interface Line { text: string; batchId: string; qty: string }
const blank = (): Line => ({ text: "", batchId: "", qty: "" });

export default function IssueStockPage() {
  const { toast } = useDialog();
  const [salesmen, setSalesmen] = useState<{ id: string; full_name: string; stock_mode: string }[]>([]);
  const [salesmanId, setSalesmanId] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  const loadStock = () =>
    fetch("/api/store/stock?holder=warehouse&usable=1").then((r) => r.json()).then((j) => setBatches(j.batches || [])).catch(() => {});
  const loadHistory = () =>
    fetch("/api/store/issue").then((r) => r.json()).then((j) => setHistory(j.issues || [])).catch(() => {});

  useEffect(() => {
    fetch("/api/store/salesmen").then((r) => r.json()).then((j) => {
      const list = (j.salesmen || []).filter((s: any) => s.stock_mode === "custody");
      setSalesmen(list);
      if (list.length === 1) setSalesmanId(list[0].id);
    }).catch(() => {});
    loadStock();
    loadHistory();
  }, []);

  const label = (b: Batch) =>
    `${b.products?.name} · batch ${b.batch_no} · exp ${b.expiry_date || "—"} · ${b.qty} in store`;
  const byLabel = useMemo(() => new Map(batches.map((b) => [label(b), b])), [batches]);
  const byId = useMemo(() => new Map(batches.map((b) => [b.batch_id, b])), [batches]);

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salesmanId) return toast("Choose the salesman.");
    const items = lines.map((l) => ({ batch_id: l.batchId, quantity: Number(l.qty) }));
    if (items.some((i) => !i.batch_id || !(i.quantity > 0))) return toast("Every line needs a batch from the list and a quantity.");
    for (const it of items) {
      const b = byId.get(it.batch_id);
      if (b && it.quantity > b.qty) return toast(`Only ${b.qty} of ${b.products?.name} (batch ${b.batch_no}) in the store.`);
    }
    setSaving(true);
    try {
      const res = await fetch("/api/store/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ salespersonId: salesmanId, items, notes }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to issue");
      toast("Stock issued to the salesman", "success");
      setLines([blank()]);
      setNotes("");
      loadStock();
      loadHistory();
    } catch (err: any) {
      toast(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 pb-10 md:px-8">
      <PageHeader title="Issue to salesman" description="Hand stock to a salesman. It leaves the store and shows as his stock until he invoices or returns it." />
      <StoreTabs />

      {salesmen.length === 0 && (
        <EmptyState title="No salesman holds personal stock yet" description="Open Users, edit the salesman and tick “Holds personal stock”. Then you can issue stock to him here." />
      )}

      {salesmen.length > 0 && (
        <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="max-w-md">
            <label className={labelCls}>Salesman</label>
            <select className={inputCls} value={salesmanId} onChange={(e) => setSalesmanId(e.target.value)}>
              <option value="">Choose…</option>
              {salesmen.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
            </select>
          </div>

          <datalist id="store-batches">
            {batches.map((b) => <option key={b.batch_id} value={label(b)} />)}
          </datalist>

          <div className="space-y-3">
            {lines.map((l, i) => {
              const b = l.batchId ? byId.get(l.batchId) : undefined;
              return (
                <div key={i} className="grid items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 md:grid-cols-[3fr_1fr_auto]">
                  <div>
                    <label className={labelCls}>Product and batch</label>
                    <input
                      list="store-batches"
                      className={inputCls}
                      value={l.text}
                      placeholder="Start typing the product…"
                      onChange={(e) => {
                        const hit = byLabel.get(e.target.value);
                        setLine(i, { text: e.target.value, batchId: hit?.batch_id || "" });
                      }}
                    />
                    {b && <div className="mt-1"><ExpiryBadge date={b.expiry_date} /></div>}
                  </div>
                  <div>
                    <label className={labelCls}>Qty</label>
                    <input type="number" min={1} max={b?.qty} inputMode="numeric" className={inputCls} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                  </div>
                  <button type="button" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))} className="rounded-xl p-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
            <button type="button" onClick={() => setLines((ls) => [...ls, blank()])} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
              <Plus className="h-4 w-4" /> Add line
            </button>
          </div>

          <div>
            <label className={labelCls}>Notes</label>
            <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <button disabled={saving} className="rounded-xl bg-[#1B2A4A] px-6 py-3 text-sm font-bold text-white hover:bg-[#243659] disabled:opacity-60">
            {saving ? "Saving…" : "Issue stock"}
          </button>
        </form>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-extrabold text-slate-800">Recent issues</h2>
        {history.length === 0 ? (
          <EmptyState compact title="Nothing issued yet" />
        ) : (
          <div className="space-y-3">
            {history.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-extrabold text-slate-800">{r.issue_number} → {r.salesperson?.full_name}</span>
                  <span className="text-slate-500">{r.issue_date}</span>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {(r.stock_issue_items || []).map((it: any, i: number) => (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{it.products?.name} <span className="font-mono text-xs text-slate-500">{it.product_batches?.batch_no}</span></span>
                      <b className="tabular-nums">{it.quantity}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

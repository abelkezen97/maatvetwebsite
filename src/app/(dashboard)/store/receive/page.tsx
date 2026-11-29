"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StoreTabs, inputCls, labelCls, ExpiryBadge } from "@/components/StoreTabs";
import { EmptyState } from "@/components/EmptyState";
import { useDialog } from "@/components/DialogProvider";

interface Product { id: string; name: string; sku?: string; manufacturer?: string; unit?: string }
interface Line { productText: string; productId: string; batchNo: string; mfg: string; expiry: string; qty: string }
const blank = (): Line => ({ productText: "", productId: "", batchNo: "", mfg: "", expiry: "", qty: "" });

export default function ReceiveStockPage() {
  const { toast } = useDialog();
  const [products, setProducts] = useState<Product[]>([]);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [supplier, setSupplier] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  const loadHistory = () =>
    fetch("/api/store/receive").then((r) => r.json()).then((j) => setHistory(j.receipts || [])).catch(() => {});

  useEffect(() => {
    fetch("/api/store/products").then((r) => r.json()).then((j) => setProducts(j.products || [])).catch(() => {});
    loadHistory();
  }, []);

  const label = (p: Product) => `${p.name}${p.manufacturer ? " · " + p.manufacturer : ""}`;
  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const pickProduct = (i: number, text: string) => {
    const p = products.find((x) => label(x) === text);
    setLine(i, { productText: text, productId: p?.id || "" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = lines.map((l) => ({ product_id: l.productId, batch_no: l.batchNo, manufacture_date: l.mfg || null, expiry_date: l.expiry, quantity: Number(l.qty) }));
    if (items.some((i) => !i.product_id || !i.batch_no.trim() || !i.expiry_date || !(i.quantity > 0))) {
      toast("Every line needs a product from the list, a batch number, an expiry date and a quantity.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/store/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, supplier, reference, notes, date }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to save");
      toast("Stock received", "success");
      setLines([blank()]);
      setSupplier("");
      setReference("");
      setNotes("");
      loadHistory();
    } catch (err: any) {
      toast(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 px-4 pb-10 md:px-8">
      <PageHeader title="Receive stock" description="Book goods into the store, by batch and expiry" />
      <StoreTabs />

      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className={labelCls}>Supplier</label>
            <input className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Delivery note / reference</label>
            <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <datalist id="store-products">
          {products.map((p) => <option key={p.id} value={label(p)} />)}
        </datalist>

        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 md:grid-cols-[2fr_1fr_1fr_1fr_0.7fr_auto]">
              <div>
                <label className={labelCls}>Product</label>
                <input list="store-products" className={inputCls} value={l.productText} onChange={(e) => pickProduct(i, e.target.value)} placeholder="Start typing…" />
              </div>
              <div>
                <label className={labelCls}>Batch no.</label>
                <input className={inputCls} value={l.batchNo} onChange={(e) => setLine(i, { batchNo: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Mfg date</label>
                <input type="date" className={inputCls} value={l.mfg} onChange={(e) => setLine(i, { mfg: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Expiry *</label>
                <input type="date" className={inputCls} value={l.expiry} onChange={(e) => setLine(i, { expiry: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Qty</label>
                <input type="number" min={1} inputMode="numeric" className={inputCls} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
              </div>
              <button
                type="button"
                aria-label="Remove line"
                disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}
                className="rounded-xl p-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setLines((ls) => [...ls, blank()])} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
            <Plus className="h-4 w-4" /> Add line
          </button>
        </div>

        <div>
          <label className={labelCls}>Notes</label>
          <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <button disabled={saving} className="rounded-xl bg-[#1B2A4A] px-6 py-3 text-sm font-bold text-white hover:bg-[#243659] disabled:opacity-60">
          {saving ? "Saving…" : "Receive into store"}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-lg font-extrabold text-slate-800">Recent receipts</h2>
        {history.length === 0 ? (
          <EmptyState compact title="No receipts yet" />
        ) : (
          <div className="space-y-3">
            {history.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-extrabold text-slate-800">{r.receipt_number}</span>
                  <span className="text-slate-500">{r.receipt_date}{r.supplier ? ` · ${r.supplier}` : ""}{r.reference ? ` · ${r.reference}` : ""}</span>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {(r.stock_receipt_items || []).map((it: any, i: number) => (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{it.products?.name} <span className="font-mono text-xs text-slate-500">{it.product_batches?.batch_no}</span></span>
                      <span className="flex items-center gap-3"><ExpiryBadge date={it.product_batches?.expiry_date} /><b className="tabular-nums">{it.quantity}</b></span>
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

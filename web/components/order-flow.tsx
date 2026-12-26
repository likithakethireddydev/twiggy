"use client";
import { useEffect, useState } from "react";
import { ApiError, api, setCart, type Order, type Preview } from "@/lib/api";
import { rupees } from "@/lib/utils";
import { useToast } from "./toast";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";

const EMPTY = { restaurant: null, items: [], item_count: 0, total: 0, eta_minutes: null, delivers_to_you: true, budget: null, over_budget: false, warnings: [] };

/** The website's own checkout: preview, yes, and a second yes when the server asks for one. */
export function Checkout({ onPlaced, disabled }: { onPlaced: (o: Order) => void; disabled?: boolean }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [extra, setExtra] = useState<{ id: string; reasons: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const close = () => { setPreview(null); setExtra(null); };
  async function open() { setBusy(true); try { setPreview(await api<Preview>("/orders/preview", "POST", {})); } catch (e) { toast((e as Error).message, "bad"); } finally { setBusy(false); } }
  async function place() {
    setBusy(true);
    try {
      const order = await api<Order>("/orders", "POST", extra ? { confirmation_id: extra.id, confirm_extra: true } : { confirmation_id: preview!.confirmation_id });
      void setCart({ ...EMPTY, budget: preview!.cart.budget }); close(); onPlaced(order);
    } catch (e) {
      if (e instanceof ApiError && e.code === "EXTRA_CONFIRMATION_REQUIRED") setExtra({ id: e.details!.confirmation_id as string, reasons: e.details!.reasons as string[] });
      else { toast((e as Error).message, "bad"); close(); }
    } finally { setBusy(false); }
  }
  return (
    <>
      <Button size="lg" className="w-full" onClick={open} disabled={busy || disabled}>Review order</Button>
      <Dialog open={!!preview} onOpenChange={(o) => !o && close()}>
        {preview && <DialogContent paper title={extra ? "One more check" : "Does this look right?"} description={extra ? (extra.reasons.includes("HIGH_VALUE") ? `This order is ${rupees(preview.total)}, which is above ₹2,000.` : `This order is ${rupees(preview.total)}, over your usual ₹${preview.cart.budget}.`) : `From ${preview.cart.restaurant!.name} to ${preview.deliver_to.address}, in about ${preview.eta_minutes} minutes.`}>
          {!extra && <ul className="mt-5 space-y-2 border-y border-dashed border-line py-4">{preview.cart.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-4"><span>{i.quantity} × {i.name}</span><span className="figure">{rupees(i.line_total)}</span></li>)}<li className="flex justify-between pt-2 text-lg font-medium"><span>Total</span><span className="figure">{rupees(preview.total)}</span></li></ul>}
          {!extra && preview.cart.warnings.map((w) => <p key={w} className="mt-3 rounded-lg bg-chilliwash p-3 text-chilli">{w}</p>)}
          <p className="mt-4 text-muted">This is a demo, so no payment is taken.</p>
          <div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={close}>Not yet</Button><Button onClick={place} disabled={busy}>{extra ? "Yes, place it anyway" : "Place order"}</Button></div>
        </DialogContent>}
      </Dialog>
    </>
  );
}

/** Follows an order over server-sent events. The browser reconnects by itself if the line drops. */
export function useLiveOrder(id: string, initial?: Order) {
  const [order, setOrder] = useState<Order | undefined>(initial);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (order?.status === "DELIVERED" || order?.status === "CANCELLED") return;
    let source: EventSource, again: ReturnType<typeof setTimeout>;
    const connect = () => {
    source = new EventSource(`/api/orders/${id}/stream`);
    source.onmessage = (e) => { const next = JSON.parse(e.data) as Order; setLost(false); setOrder(next); if (next.status === "DELIVERED" || next.status === "CANCELLED") source.close(); };
    // The browser retries a dropped line by itself, but gives up if the server answers with an error, as it can while waking up.
    source.onerror = () => { setLost(true); if (source.readyState === EventSource.CLOSED) again = setTimeout(connect, 3000); };
    };
    connect();
    return () => { clearTimeout(again); source.close(); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { order, setOrder, lost };
}

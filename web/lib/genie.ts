"use client";
import { useCallback, useRef, useState } from "react";
import { mutate } from "swr";
import { api, setCart, type Cart, type Order, type Preview, type Shown } from "./api";

export type Card = { kind: "dishes"; title: string; dishes: Shown[] } | { kind: "preview"; preview: Preview; extra: boolean } | { kind: "order"; order: Order } | { kind: "choices"; choices: string[] };
export interface Tool { id: number; name: string; args: Record<string, unknown>; status: "running" | "done" | "error"; summary?: string; ms?: number }
export interface Usage { tool_calls: number; input_tokens: number; output_tokens: number; cost_usd: number | null; latency_ms: number }
type Event = { type: "text"; delta: string } | { type: "retract"; cards: boolean } | ({ type: "tool" } & Tool) | { type: "card"; card: Card } | { type: "cart"; cart: Cart } | { type: "engine"; engine: "model" | "rules"; model?: string; note?: string } | { type: "done"; conversation_id: string; usage: Usage } | { type: "error"; message: string };
export interface Message { id: number; role: "user" | "assistant"; text: string; tools: Tool[]; cards: Card[]; engine?: string; note?: string; usage?: Usage; error?: string }

/** A button on this site leaves its question here, in storage no other site can write to. The address alone proves nothing about who made the link. */
export const leaveAsk = (ask: string) => { try { sessionStorage.setItem("ask", ask); } catch { /* private mode: the box is filled instead */ } };
export const takeAsk = () => { try { const ask = sessionStorage.getItem("ask"); sessionStorage.removeItem("ask"); return ask; } catch { return null; } };

let nextId = 1;
const blank = (role: Message["role"], text = ""): Message => ({ id: nextId++, role, text, tools: [], cards: [] });
function apply(m: Message, e: Event): Message {
  switch (e.type) {
    case "text": return { ...m, text: m.text + e.delta };
    case "retract": return { ...m, text: "", cards: e.cards ? [] : m.cards };
    case "tool": { const { type: _, ...tool } = e; const i = m.tools.findIndex((t) => t.id === tool.id); return { ...m, tools: i < 0 ? [...m.tools, tool] : m.tools.with(i, tool) }; }
    case "card": return { ...m, cards: [...m.cards, e.card] };
    case "engine": return { ...m, engine: e.engine === "rules" ? "Built-in rules" : e.model, note: e.note };
    case "done": return { ...m, usage: e.usage };
    case "error": return { ...m, error: e.message };
    default: return m;
  }
}

export function useGenie(onReply?: (text: string) => void) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false), current = useRef<string | null>(null);
  current.current = conversation;

  const send = useCallback(async (message: string, dish_id?: string) => {
    if (lock.current || !message.trim()) return;
    lock.current = true; setBusy(true);
    let reply = blank("assistant");
    setMessages((all) => [...all, blank("user", message.trim()), reply]);
    const update = (e: Event) => { reply = apply(reply, e); setMessages((all) => [...all.slice(0, -1), reply]); };
    try {
      const res = await fetch("/api/genie/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: message.trim(), ...(current.current && { conversation_id: current.current }), ...(dish_id && { dish_id }) }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error?.message ?? "Genie isn't responding. Try again in a moment.");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "", finished = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const frames = buffer.split("\n\n"); buffer = frames.pop()!;
        for (const f of frames) {
          if (!f.startsWith("data: ")) continue;
          const e = JSON.parse(f.slice(6)) as Event;
          if (e.type === "cart") void setCart(e.cart);
          else update(e);
          if (e.type === "card" && e.card.kind === "order") void mutate("/cart");
          if (e.type === "done") { finished = true; setConversation(e.conversation_id); void mutate("/genie/conversations"); }
          if (e.type === "error") finished = true;
        }
      }
      if (!finished) throw new Error("The connection dropped. Check your cart and orders before you try again.");
      onReply?.(reply.text);
    } catch (err) { update({ type: "error", message: err instanceof TypeError ? "Can't reach Genie. Check your connection and try again." : (err as Error).message }); void mutate("/cart"); }
    finally { lock.current = false; setBusy(false); }
  }, [onReply]);

  const open = useCallback(async (id: string) => {
    const rows = await api<{ role: Message["role"]; content: string; parts: Event[] }[]>(`/genie/conversations/${id}`);
    setMessages(rows.map((r) => r.parts.reduce(apply, blank(r.role, r.content)))); setConversation(id);
  }, []);
  const reset = useCallback(() => { setMessages([]); setConversation(null); }, []);
  return { messages, busy, send, open, reset, conversation };
}

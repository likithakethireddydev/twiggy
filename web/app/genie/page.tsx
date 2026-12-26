"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUp, History, Mic, Plus, ShoppingBag, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CartLines, DietCheck } from "@/components/cart-lines";
import { DishPhoto } from "@/components/food";
import { GenieWisp } from "@/components/genie-wisp";
import { CardView, Trace } from "@/components/genie-cards";
import { Page, TabBar } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { api, useApi, useCart, useMe, type Suggestions } from "@/lib/api";
import { takeAsk, useGenie } from "@/lib/genie";
import { speak, useListening } from "@/lib/speech";
import { allergenName, cn, DIET_LABEL, rupees } from "@/lib/utils";

interface Chat { id: string; title: string }
function Side({ chats, current, open, fresh, remove }: { chats?: Chat[]; current: string | null; open: (id: string) => void; fresh: () => void; remove: (id: string) => void }) {
  const { data: me } = useMe();
  const { data: ideas } = useApi<Suggestions>("/suggestions");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-7">
      <Button variant="outline" onClick={fresh}><Plus size={18} />New chat</Button>
      <section aria-label="Past chats" className="min-h-0 flex-1 overflow-y-auto"><h2 className="mb-1.5 font-medium">Chats</h2>
        {chats?.length ? <ul>{chats.map((c) => <li key={c.id} className="group flex items-center"><button type="button" onClick={() => open(c.id)} aria-current={c.id === current || undefined} className={cn("min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left", c.id === current ? "bg-raised font-medium" : "hover:bg-raised/70")}>{c.title}</button><button type="button" aria-label={`Delete ${c.title}`} onClick={() => remove(c.id)} className="grid size-9 place-items-center rounded-lg text-muted opacity-0 hover:text-chilli focus-visible:opacity-100 group-hover:opacity-100 max-lg:opacity-100"><Trash2 size={15} /></button></li>)}</ul> : <p className="text-muted">Your chats will be kept here.</p>}
      </section>
      {me && <section aria-label="What Genie knows" className="border-t border-line pt-5"><div className="mb-2 flex justify-between"><h2 className="font-medium">What Genie keeps to</h2><Link href="/profile" className="text-brass">Edit</Link></div>
        <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 [&_dt]:text-muted"><dt>Diet</dt><dd>{DIET_LABEL[me.diet]}</dd><dt>Avoid</dt><dd>{me.allergens.map(allergenName).join(", ") || "Nothing"}</dd><dt>Budget</dt><dd className="figure">{me.budget ? rupees(me.budget) : "Any"}</dd><dt>Address</dt><dd>{me.address_line}</dd>{ideas?.usuals[0] && <><dt>Usual</dt><dd>{ideas.usuals[0].dish_name}</dd></>}</dl></section>}
    </div>
  );
}
function CartPanel({ busy, send }: { busy: boolean; send: (m: string) => void }) {
  const { data: cart } = useCart();
  if (!cart?.items.length) return <div className="grid flex-1 place-content-center justify-items-center gap-3 text-center"><ShoppingBag size={30} strokeWidth={1.3} className="text-muted" /><p className="max-w-[20ch] text-muted">Dishes you agree on will show up here.</p></div>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="font-medium text-muted">{cart.restaurant!.name}</p>
      <div className="-mr-3 min-h-0 flex-1 overflow-y-auto pr-3"><CartLines cart={cart} compact locked={busy} /></div>
      <div className="space-y-3 border-t border-line pt-4"><DietCheck cart={cart} />
        {cart.over_budget && <p className="rounded-xl bg-brass/25 p-3 font-medium">Over your usual ₹{cart.budget}. Genie will ask twice.</p>}
        <div className="flex items-baseline justify-between"><span><span className="block text-lg font-medium">Total</span><span className="figure text-muted">about {cart.eta_minutes} min</span></span><AnimatePresence mode="popLayout" initial={false}><motion.span key={cart.total} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -16, opacity: 0 }} transition={{ duration: .25 }} className="figure text-3xl">{rupees(cart.total)}</motion.span></AnimatePresence></div>
        <Button size="lg" className="w-full" disabled={busy} onClick={() => send("Preview my order")}>Preview order</Button>
      </div>
    </div>
  );
}

function Workspace() {
  const [text, setText] = useState(""), [voice, setVoice] = useState(false), [lang, setLang] = useState("en-IN");
  const [panel, setPanel] = useState<"chats" | "cart" | null>(null);
  const toast = useToast(), router = useRouter(), params = useSearchParams();
  const { data: me } = useMe();
  const { data: cart } = useCart();
  const { data: ideas } = useApi<Suggestions>("/suggestions");
  const { data: chats, mutate: refresh } = useApi<Chat[]>("/genie/conversations");
  const settings = useRef({ voice, lang }); settings.current = { voice, lang };
  const onReply = useCallback((reply: string) => { if (settings.current.voice) speak(reply, settings.current.lang); }, []);
  const { messages, busy, send, open, reset, conversation } = useGenie(onReply);
  const input = useRef<HTMLTextAreaElement>(null), end = useRef<HTMLDivElement>(null), sent = useRef(false);

  const say = useCallback((m: string, dish?: string) => { setPanel(null); void send(m, dish); }, [send]);
  const heard = useCallback((t: string, final: boolean) => { setText(t); if (final) { setVoice(true); setText(""); void send(t); } }, [send]);
  const mic = useListening(lang, heard, useCallback((m: string) => toast(m, "bad"), [toast]));
  // Only our own buttons may speak for the user. A link from anywhere else fills the box and waits for Send, or it could cancel an order by being opened.
  useEffect(() => {
    const q = params.get("q"); if (!q || sent.current) return;
    sent.current = true; router.replace("/genie");
    if (takeAsk() === q) void send(q); else { setText(q.slice(0, 1000)); input.current?.focus(); }
  }, [params, router, send]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);
  useEffect(() => { const el = input.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 150)}px`; } }, [text]);
  useEffect(() => () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); }, []);
  const submit = () => { if (!busy && text.trim()) { void send(text); setText(""); } };
  const side = <Side chats={chats} current={conversation} open={(id) => { setPanel(null); open(id).catch((e: Error) => toast(e.message, "bad")); }} fresh={() => { setPanel(null); reset(); input.current?.focus(); }} remove={async (id) => { await api(`/genie/conversations/${id}`, "DELETE"); if (id === conversation) reset(); void refresh(); }} />;
  const starters = [ideas?.usuals[0] && ["My usual", ideas.usuals[0].dish_name], ["Something spicy under ₹300 in 35 minutes", "Kadai Paneer"], ["Kuch halka khana hai", "Idli Sambar"], ["A dessert under ₹200", "Gulab Jamun"], ["Biryani for two under ₹900", "Veg Dum Biryani"]].filter(Boolean).slice(0, 4) as [string, string][];
  const still = useReducedMotion(), fresh = !messages.length;
  const [roomy, setRoomy] = useState(false);
  useEffect(() => setRoomy(matchMedia("(min-width: 640px)").matches), []);
  const mood = mic.listening ? "Listening" : busy ? "Working on it" : "Ready";

  return (
    <div className="grid h-[calc(100dvh-4.25rem-3.4rem)] grid-rows-1 sm:h-[calc(100dvh-4.25rem)] lg:grid-cols-[17rem_1fr] xl:grid-cols-[17rem_1fr_21rem]">
      <aside className="hidden min-h-0 flex-col border-r border-line/70 bg-surface/50 p-5 lg:flex">{side}</aside>
      <main className="relative isolate flex min-h-0 min-w-0 flex-col overflow-hidden">
        <motion.div aria-hidden className="absolute -z-10 origin-bottom" initial={false} animate={fresh ? { right: "-6%", bottom: "4%", width: "68%", height: "96%", opacity: .95 } : { right: "-14%", bottom: "0%", width: "52%", height: "82%", opacity: busy || mic.listening ? .5 : .2 }} transition={{ duration: still ? 0 : 1.1, ease: [.22, .8, .2, 1] }}><GenieWisp busy={busy || mic.listening} className="size-full max-sm:translate-x-[24%]" /></motion.div>
        <div className="flex items-center gap-1 border-b border-line/70 px-3 py-1.5">
          <Dialog open={panel === "chats"} onOpenChange={(o) => setPanel(o ? "chats" : null)}><DialogTrigger asChild><Button variant="ghost" size="sm" className="lg:hidden"><History size={18} />Chats</Button></DialogTrigger><DialogContent title="Genie" side="left"><div className="mt-5 flex min-h-0 flex-1 flex-col">{side}</div></DialogContent></Dialog>
          <p className="flex items-center gap-2.5 px-2 py-1.5" aria-live="polite"><span className={cn("size-2 rounded-full transition-colors", busy || mic.listening ? "animate-[blink_1s_ease-in-out_infinite] bg-brass" : "bg-leaf")} /><span className="font-serif text-xl max-lg:hidden">Genie</span><span className="text-muted">{mood}</span></p>
          <Dialog open={panel === "cart"} onOpenChange={(o) => setPanel(o ? "cart" : null)}><DialogTrigger asChild><Button variant="ghost" size="sm" className="ml-auto xl:hidden"><ShoppingBag size={18} />{cart?.item_count ? <span className="figure text-base">{cart.item_count} for {rupees(cart.total)}</span> : "Cart"}</Button></DialogTrigger><DialogContent title="Your cart" side="right"><div className="mt-4 flex min-h-0 flex-1 flex-col"><CartPanel busy={busy} send={say} /></div></DialogContent></Dialog>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" role="log" aria-label="Conversation" aria-live="polite">
          <div className="mx-auto max-w-3xl px-4 py-7 sm:px-8">
            {!messages.length && (
              <div className="flex min-h-[min(34rem,60dvh)] flex-col justify-end pb-2">
                <h1 className="display max-w-[13ch] text-[clamp(2.4rem,4.6vw,4rem)]">What are you hungry for, {me?.name.split(" ")[0]}?</h1>
                <p className="mt-4 max-w-[46ch] text-lg text-ivory/80">Say it in English or Hinglish. Mention a budget, a time or anything you can't eat.</p>
                <ul className="mt-7 grid gap-2 sm:grid-cols-2">{starters.map(([s, dish]) => <li key={s}><button type="button" onClick={() => say(s)} className="group flex w-full items-center gap-3.5 rounded-xl border border-line bg-surface/70 p-2 pr-4 text-left backdrop-blur transition-colors hover:border-brass"><span className="size-14 shrink-0 overflow-hidden rounded-lg"><DishPhoto name={dish} className="size-full transition-transform duration-500 group-hover:scale-110" /></span>{s}</button></li>)}</ul>
              </div>
            )}
            <ol className="space-y-7">
              {messages.map((m, i) => {
                const latest = i === messages.length - 1, active = latest && !busy;
                if (m.role === "user") return <motion.li key={m.id} initial={still ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }} className="flex justify-end"><p className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-md bg-raised px-5 py-3 text-lg">{m.text}</p></motion.li>;
                return (
                  <li key={m.id}>
                    <Trace message={m} live={latest && busy} />
                    {!m.tools.length && !m.text && latest && busy && <p className="font-medium text-muted">Thinking</p>}
                    {m.text && <p className="max-w-[62ch] whitespace-pre-wrap text-lg leading-relaxed">{m.text}</p>}
                    {m.error && <p role="alert" className="mt-2 rounded-xl bg-chilliwash p-3 font-medium text-chilli">{m.error}</p>}
                    {m.cards.length > 0 && <div className="mt-4 space-y-4">{m.cards.map((c, n) => <CardView key={n} card={c} active={active} send={say} onEdit={() => input.current?.focus()} />)}</div>}
                  </li>
                );
              })}
            </ol>
            <div ref={end} />
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="px-3 pb-3 pt-1 sm:px-8 sm:pb-6">
          <div className="mx-auto flex max-w-3xl items-end gap-1.5 rounded-[1.75rem] border border-line bg-field/90 p-1.5 shadow-lift backdrop-blur transition-colors focus-within:border-brass">
            <label htmlFor="say" className="sr-only">Message Genie</label>
            <textarea id="say" ref={input} rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} placeholder={mic.listening ? "Listening" : roomy ? "Tell Genie what you want" : "Ask Genie"} className="min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-lg leading-snug focus:outline-none" />
            {mic.supported && <><button type="button" onClick={() => setLang(lang === "en-IN" ? "hi-IN" : "en-IN")} className="h-10 rounded-lg px-2 font-medium text-muted hover:bg-raised" aria-label={`Voice language: ${lang === "en-IN" ? "English" : "Hindi"}. Tap to switch`}>{lang === "en-IN" ? "EN" : "हि"}</button>
              <Button variant={mic.listening ? "primary" : "ghost"} size="icon" onClick={mic.toggle} aria-pressed={mic.listening} aria-label={mic.listening ? "Stop listening" : "Speak your order"}>{mic.listening ? <Square size={17} /> : <Mic size={20} />}</Button></>}
            <Button variant="ghost" size="icon" onClick={() => { if (voice) speechSynthesis?.cancel(); setVoice(!voice); }} aria-pressed={voice} aria-label={voice ? "Stop reading replies aloud" : "Read replies aloud"}>{voice ? <Volume2 size={20} className="text-brass" /> : <VolumeX size={20} />}</Button>
            <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label="Send"><ArrowUp size={20} /></Button>
          </div>
        </form>
      </main>
      <aside aria-label="Your cart" className="hidden min-h-0 flex-col border-l border-line/70 bg-surface/50 p-5 xl:flex"><h2 className="heading mb-1 text-2xl">Your cart</h2><CartPanel busy={busy} send={say} /></aside>
      <TabBar />
    </div>
  );
}
export default function GeniePage() { return <Page bare><Suspense><Workspace /></Suspense></Page>; }

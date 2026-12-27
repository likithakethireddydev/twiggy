"use client";
import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { mutate } from "swr";
import { DeleteAccount } from "@/components/delete-account";
import { AddressField, AllergenField, BudgetField, DietField, draftOf, saveDraft, type Draft } from "@/components/profile-fields";
import { Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { api, forgetAll, useApi, useMe, type Profile } from "@/lib/api";
import { day } from "@/lib/utils";

function Settings({ me }: { me: Profile }) {
  const [draft, set] = useState<Draft>(draftOf(me));
  const [busy, setBusy] = useState(false);
  const toast = useToast(), router = useRouter();
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(me));
  async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); try { const p = await saveDraft(draft); await mutate("/me", p, { revalidate: false }); set(draftOf(p)); void mutate((k) => typeof k === "string" && k !== "/me"); toast("Profile saved"); } catch (err) { toast((err as Error).message, "bad"); } finally { setBusy(false); } }
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="display text-[clamp(2.2rem,4.2vw,3.4rem)]">{me.name}</h1><p className="mt-3 text-muted">{me.email}</p></div><Button variant="outline" onClick={async () => { await api("/auth/logout", "POST"); await forgetAll(); router.replace("/"); }}>Log out</Button></div>
      <form onSubmit={save} className="mt-12 space-y-12">
        <DietField draft={draft} set={set} /><AllergenField draft={draft} set={set} /><AddressField draft={draft} set={set} /><BudgetField draft={draft} set={set} />
        <div className={changed ? "sticky bottom-20 z-20 sm:bottom-5" : ""}><Button type="submit" size="lg" disabled={!changed || busy} className={changed ? "shadow-lift" : ""}>Save changes</Button></div>
      </form>
      <Assistants />
      <DeleteAccount />
    </>
  );
}

interface Token { id: string; label: string; expires_at: string }
function Assistants() {
  const { data, mutate: refresh } = useApi<Token[]>("/mcp-tokens");
  const [label, setLabel] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const toast = useToast();
  useEffect(() => { setOrigin(location.origin); if (location.hash === "#assistants") document.getElementById("assistants")?.scrollIntoView(); }, []);
  const config = JSON.stringify({ mcpServers: { twiggy: { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${made ?? "YOUR_TOKEN"}` } } } }, null, 2);
  async function create(e: React.FormEvent) { e.preventDefault(); try { setMade((await api<{ token: string }>("/mcp-tokens", "POST", { label })).token); setLabel(""); void refresh(); } catch (err) { toast((err as Error).message, "bad"); } }
  return (
    <section id="assistants" className="mt-20 scroll-mt-24 border-t border-line pt-10">
      <h2 className="heading text-3xl">Connect an assistant</h2>
      <p className="mt-3 max-w-prose text-muted">Give Claude, Cursor or another MCP app a key, and it can order for you under the same rules. A key lasts 30 days. Anyone holding it can order as you, so keep it private.</p>
      <form onSubmit={create} className="mt-6 flex max-w-md gap-2"><label className="sr-only" htmlFor="label">Name this key</label><input id="label" required maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Which app is it for?" className="field" /><Button type="submit">Create key</Button></form>
      {made && <div className="mt-6 rounded-2xl border border-line bg-field p-5"><p className="font-medium">Copy this now. It won't be shown again.</p><Copyable text={config} /></div>}
      {!!data?.length && <ul className="mt-6 divide-y divide-line border-y border-line">{data.map((t) => <li key={t.id} className="flex items-center justify-between gap-4 py-3"><span><span className="font-medium">{t.label}</span><span className="ml-3 text-muted">until {day(t.expires_at)}</span></span><Button size="sm" variant="danger" onClick={async () => { await api(`/mcp-tokens/${t.id}`, "DELETE"); void refresh(); toast("Key turned off"); }}>Turn off</Button></li>)}</ul>}
    </section>
  );
}
function Copyable({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <div className="relative mt-3"><pre className="overflow-x-auto rounded-xl bg-black/25 p-4 pr-14 text-sm leading-relaxed">{text}</pre><button type="button" aria-label="Copy settings" onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }} className="absolute right-2 top-2 grid size-10 place-items-center rounded-lg hover:bg-ivory/15">{done ? <Check size={18} /> : <Copy size={18} />}</button></div>;
}
export default function ProfilePage() { const { data } = useMe(); return <Page scene="chai-pour">{data && <Settings me={data} />}</Page>; }

"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { DishImage, Spice, VegMark } from "@/components/food";
import { Logo } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { api, useApi, type Dish } from "@/lib/api";
import { allergenName, cn, rupees, time } from "@/lib/utils";

interface Group { host: string; expires_at: string; restaurant: { name: string } | null; total: number; items: { dish_id: string; name: string; quantity: number; line_total: number; contributors: Record<string, number> }[]; menu: Dish[] }
export default function GroupPage() {
  const { token } = useParams<{ token: string }>();
  const [name, setName] = useState(""), [joined, setJoined] = useState(false), [avoid, setAvoid] = useState<string[]>([]);
  const { data, error, mutate } = useApi<Group>(`/group/${token}?avoid=${avoid.join(",")}`, { refreshInterval: 5000 });
  const { data: options } = useApi<{ allergens: string[] }>("/options");
  const toast = useToast();
  async function add(d: Dish) { try { await api(`/group/${token}/items`, "POST", { name, dish_id: d.id, quantity: 1, avoid_allergens: avoid }); toast(`Added ${d.name}`); void mutate(); } catch (e) { toast((e as Error).message, "bad"); } }
  if (error) return <main className="mx-auto max-w-xl px-5 py-10"><Logo className="text-burnt" /><h1 className="heading mt-24 text-3xl">{error.message}</h1></main>;
  if (!data) return <div className="h-dvh" aria-busy="true" />;
  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-6 sm:px-6"><Logo className="text-burnt" />
      <h1 className="display mt-10 text-[clamp(2.4rem,6vw,4.2rem)]">{data.host} is ordering{data.restaurant ? ` from ${data.restaurant.name}` : ""}</h1><p className="mt-4 text-lg text-smoke">Add what you'd like before {time(data.expires_at)}. {data.host} will place the order.</p>
      {!joined ? (
        <form onSubmit={(e) => { e.preventDefault(); setJoined(true); }} className="mt-10 max-w-xl space-y-7"><label className="block text-lg font-bold">Your name<input required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className="field mt-2 font-normal" /></label>
          <fieldset><legend className="mb-3 text-lg font-bold">Any allergies?</legend><div className="flex flex-wrap gap-2">{options?.allergens.map((a) => <button key={a} type="button" aria-pressed={avoid.includes(a)} onClick={() => setAvoid(avoid.includes(a) ? avoid.filter((x) => x !== a) : [...avoid, a])} className={cn("rounded-full border-[1.5px] px-4 py-2 font-semibold", avoid.includes(a) ? "border-chilli bg-chilli text-white" : "border-crust bg-paper hover:border-chilli")}>{allergenName(a)}</button>)}</div></fieldset><Button type="submit" size="lg">See the menu</Button></form>
      ) : (
        <div className="mt-10 grid gap-10 md:grid-cols-[1fr_18rem]">
          <ul className="divide-y divide-crust">{data.menu.map((d) => <li key={d.id} className="flex items-center gap-4 py-4"><DishImage name={d.name} size={160} className="size-20" /><div className="min-w-0 flex-1"><p className="flex items-center gap-2 font-bold"><VegMark type={d.veg_type} />{d.name}</p><p className="flex items-center gap-3"><Spice level={d.spice_level} /><span className="figure">{rupees(d.price)}</span></p></div><Button size="sm" variant="outline" onClick={() => add(d)} aria-label={`Add ${d.name}, ${rupees(d.price)}`}>Add</Button></li>)}{!data.menu.length && <li className="py-10 text-smoke">Nothing on this menu fits everyone's rules.</li>}</ul>
          <aside className="slip h-fit bg-paper p-5 md:sticky md:top-6" aria-live="polite"><h2 className="heading text-xl">So far</h2><ul className="mt-3 space-y-3">{data.items.map((i) => <li key={i.dish_id}><span className="flex justify-between gap-3"><span className="font-semibold">{i.quantity} × {i.name}</span><span className="figure">{rupees(i.line_total)}</span></span>{Object.keys(i.contributors).length > 0 && <span className="text-smoke">{Object.entries(i.contributors).map(([n, q]) => `${n} added ${q}`).join(", ")}</span>}</li>)}</ul><p className="mt-4 flex justify-between border-t border-dashed border-crust pt-3 text-lg font-bold"><span>Total</span><span className="figure">{rupees(data.total)}</span></p></aside>
        </div>
      )}
    </main>
  );
}

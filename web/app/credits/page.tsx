import { Header } from "@/components/shell";
import { CREDITS, WITHOUT_PHOTO } from "@/lib/photos";

export const metadata = { title: "Credits" };
const SCANS = [["Brass Pot 01", "brass_pot_01", "Rico Cilliers"], ["Brass Pan 01", "brass_pan_01", "Rico Cilliers"], ["Lime", "food_lime_01", "Oliver Harries"], ["Pomegranate", "food_pomegranate_01", "Oliver Harries"], ["Ginger", "food_ginger_01", "Oliver Harries"], ["Lemon", "lemon", "Kuutti Siitonen"], ["Yellow Onion", "yellow_onion", "Kuutti Siitonen"], ["Wooden Cutting Board", "wooden_cutting_board", "Kuutti Siitonen"]];
const host = (u: string) => new URL(u).hostname.replace("www.", "");
export default function Credits() {
  return (
    <><Header /><main className="mx-auto max-w-4xl px-4 pb-24 pt-14 sm:px-8">
      <h1 className="display text-[clamp(2.4rem,5vw,3.8rem)]">Credits</h1>
      <p className="mt-5 max-w-prose text-lg text-muted">Every photograph is real and openly licensed. They show the kind of dish, not a plate from any restaurant listed here, and a photo never says what a dish contains: the allergen list does. None is computer-generated. We retouched them to look like one set: cropping, enlarging, colour, and in many cases a new table or bowl. The food itself is as it was photographed. Adapted versions of CC BY-SA photos are shared under the same licence.</p>
      <h2 className="heading mb-4 mt-12 text-3xl">Photographs</h2>
      <ul className="divide-y divide-line border-y border-line">{CREDITS.map((c) => <li key={c.name} className="grid items-center gap-x-6 gap-y-1 py-3 sm:grid-cols-[5rem_1fr_14rem_9rem]"><img src={c.thumb} alt="" loading="lazy" className="h-14 w-20 rounded object-cover" /><span><span className="first-letter:uppercase inline-block">{c.name.replaceAll("-", " ")}</span><span className="block text-muted">{c.by ? `${c.by}, ` : ""}<a href={c.source} className="text-brass underline underline-offset-4">{host(c.source)}</a></span></span><span className="text-muted">{c.edit}</span><span className="text-muted">{c.license}</span></li>)}</ul>
      <h2 className="heading mb-4 mt-12 text-3xl">Dishes without a photo</h2>
      <p className="mb-4 max-w-prose text-muted">These show the dish's name instead, because a wrong picture is worse than none.</p>
      <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">{Object.entries(WITHOUT_PHOTO).map(([dish, why]) => <li key={dish}><span className="first-letter:uppercase inline-block">{dish.replaceAll("-", " ")}</span><span className="text-muted">: {why}</span></li>)}</ul>
      <h2 className="heading mb-4 mt-12 text-3xl">3D scans</h2>
      <p className="mb-4 text-muted">From Poly Haven, released into the public domain under CC0.</p>
      <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">{SCANS.map(([name, id, by]) => <li key={id}><a href={`https://polyhaven.com/a/${id}`} className="text-brass underline underline-offset-4">{name}</a><span className="text-muted">, {by}</span></li>)}</ul>
    </main></>
  );
}

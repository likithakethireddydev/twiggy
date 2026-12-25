import { Flame, Star } from "lucide-react";
import { dishUrl } from "@/lib/photos";
import { baseName, cn, hasPhoto } from "@/lib/utils";

/** How wide a photo is drawn in each place, so the browser fetches a file that stays sharp there and no larger. */
const SIZES = { thumb: "8rem", card: "(min-width: 1024px) 26rem, (min-width: 640px) 46vw, 92vw", panel: "(min-width: 1024px) 34rem, 92vw", full: "100vw" };
/** A photograph of the dish from the registry. Dishes without a trustworthy one get their name set in type instead: never a wrong picture. */
export function DishPhoto({ name, className, frame = "thumb", tall, eager, alt = "" }: { name: string; className?: string; frame?: keyof typeof SIZES; tall?: boolean; eager?: boolean; alt?: string }) {
  const common = { alt, loading: eager ? "eager" as const : "lazy" as const, decoding: "async" as const, className: cn("bg-raised object-cover", className) };
  if (hasPhoto(name)) return tall ? <img src={dishUrl(name, "p")} {...common} /> : <img src={dishUrl(name, "m")} srcSet={`${dishUrl(name, "s")} 480w, ${dishUrl(name, "m")} 960w, ${dishUrl(name, "l")} 1600w`} sizes={SIZES[frame]} {...common} />;
  return (
    <span aria-hidden={!alt} className={cn("@container relative isolate grid place-items-center overflow-hidden bg-[#1b1511]", className)}>
      <span className="absolute inset-0 -z-10 bg-[radial-gradient(75%_75%_at_32%_28%,#4a2c1a,transparent_75%)]" />
      <span className="absolute inset-[5cqw] rounded-[2cqw] border border-brass/25" />
      <span className="heading relative px-[11cqw] text-center text-[clamp(.5rem,10.5cqw,3rem)] leading-[1.08] text-[#f5ecdd]">{baseName(name)}</span>
    </span>
  );
}
/** India's own label: a square with a dot for vegetarian, a triangle for non-vegetarian. */
export function VegMark({ type, className }: { type: string; className?: string }) {
  const colour = type === "veg" ? "text-[#2f7a3f]" : type === "egg" ? "text-[#a86a00]" : "text-[#b3241b]";
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={cn("size-4 shrink-0", colour, className)}>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="currentColor" strokeWidth="1.8" />
      {type === "nonveg" ? <path d="M8 4.2 12 11.6H4Z" fill="currentColor" /> : <circle cx="8" cy="8" r="3.4" fill="currentColor" />}
    </svg>
  );
}
export function Spice({ level, className }: { level: number; className?: string }) {
  return <span role="img" aria-label={`Spice level ${level} of 5`} className={cn("inline-flex", className)}>{[1, 2, 3, 4, 5].map((n) => <Flame key={n} size={13} aria-hidden className={n <= level ? "fill-[#d8632f] text-[#d8632f]" : "text-line"} />)}</span>;
}
export function Rating({ value, className }: { value: number; className?: string }) {
  return <span className={cn("figure inline-flex items-center gap-1", className)}><Star size={13} aria-hidden className="fill-brass text-brass" /><span className="sr-only">Rated </span>{value.toFixed(1)}</span>;
}

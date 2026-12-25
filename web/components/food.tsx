import { Flame, Star } from "lucide-react";
import { baseName, cn, hasPhoto, slug } from "@/lib/utils";

/** A real photograph of the dish. Without a verified one, its name is set over spices: honest, and never a wrong picture. */
export function DishPhoto({ name, className, large, eager, alt = "" }: { name: string; className?: string; large?: boolean; eager?: boolean; alt?: string }) {
  if (hasPhoto(name)) return <img src={`/food/${slug(name)}${large ? "" : "-sm"}.webp`} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className={cn("bg-raised object-cover", className)} />;
  return (
    <span aria-hidden={!alt} className={cn("@container relative grid place-items-center overflow-hidden bg-raised", className)}>
      <img src="/scenes/spices.webp" alt="" loading="lazy" className="absolute inset-0 size-full scale-125 object-cover opacity-35" />
      <span className="heading relative px-[8%] text-center text-[clamp(.55rem,11cqw,2.4rem)] text-[#f5ecdd]">{baseName(name)}</span>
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

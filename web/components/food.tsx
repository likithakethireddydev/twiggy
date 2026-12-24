import Image from "next/image";
import { Flame, Star } from "lucide-react";
import { cn, slug } from "@/lib/utils";

export function DishImage({ name, className, size = 320, priority }: { name: string; className?: string; size?: number; priority?: boolean }) {
  return <Image src={`/food/${slug(name)}.webp`} alt="" width={size} height={size} priority={priority} unoptimized className={cn("cutout object-contain", className)} />;
}
/** India's own label: a square with a dot for vegetarian, a triangle for non-vegetarian. */
export function VegMark({ type, className }: { type: string; className?: string }) {
  const colour = type === "veg" ? "text-leaf" : type === "egg" ? "text-[#a86a00]" : "text-chilli";
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={cn("size-4 shrink-0", colour, className)}>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="currentColor" strokeWidth="1.8" />
      {type === "nonveg" ? <path d="M8 4.2 12 11.6H4Z" fill="currentColor" /> : <circle cx="8" cy="8" r="3.4" fill="currentColor" />}
    </svg>
  );
}
export function Spice({ level, className }: { level: number; className?: string }) {
  return (
    <span role="img" aria-label={`Spice level ${level} of 5`} className={cn("inline-flex", className)}>
      {[1, 2, 3, 4, 5].map((n) => <Flame key={n} size={14} aria-hidden className={n <= level ? "fill-burnt text-burnt" : "text-crust"} />)}
    </span>
  );
}
export function Rating({ value, className }: { value: number; className?: string }) {
  return <span className={cn("figure inline-flex items-center gap-1", className)}><Star size={14} aria-hidden className="fill-turmeric text-turmeric" /><span className="sr-only">Rated </span>{value.toFixed(1)}</span>;
}

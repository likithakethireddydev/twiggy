import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const button = cva("inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-[10px] font-semibold transition-[background,color,transform,border-color] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0", {
  variants: {
    variant: {
      primary: "bg-burnt text-malai hover:bg-ember", dark: "bg-charcoal text-malai hover:bg-kiln", cream: "bg-malai text-kiln hover:bg-white",
      outline: "border-[1.5px] border-crust bg-paper text-charcoal hover:border-burnt hover:text-burnt", ghost: "text-charcoal hover:bg-crust/50", danger: "border-[1.5px] border-chilli/40 text-chilli hover:bg-chilliwash",
    },
    size: { sm: "h-9 px-3 text-[.95rem]", md: "h-11 px-4", lg: "h-14 rounded-xl px-6 text-lg", icon: "size-10" },
  },
  defaultVariants: { variant: "primary", size: "md" },
});
export function Button({ className, variant, size, asChild, type = "button", ...props }: React.ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp type={asChild ? undefined : type} className={cn(button({ variant, size }), className)} {...props} />;
}

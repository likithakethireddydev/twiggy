import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const button = cva("inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[background,color,border-color,opacity] duration-200 disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0", {
  variants: {
    variant: {
      primary: "bg-ember text-ivory hover:bg-emberdeep", ivory: "bg-ivory text-coal hover:bg-white",
      outline: "border border-line text-ink hover:border-brass hover:text-brass", ghost: "text-ink hover:bg-raised", danger: "border border-chilli/50 text-chilli hover:bg-chilliwash",
    },
    size: { sm: "h-9 px-4 text-[.95rem]", md: "h-11 px-5", lg: "h-13 px-7 text-lg", icon: "size-10" },
  },
  defaultVariants: { variant: "primary", size: "md" },
});
export function Button({ className, variant, size, asChild, type = "button", ...props }: React.ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp type={asChild ? undefined : type} className={cn(button({ variant, size }), className)} {...props} />;
}

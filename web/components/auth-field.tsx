"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export const EMAIL = /^\S+@\S+\.\S+$/;
type Props = React.ComponentProps<"input"> & { id: string; label: string; error?: string; note?: string; after?: React.ReactNode };
export function TextField({ id, label, error, note = "", after, className, ...props }: Props) {
  return (
    <div><label htmlFor={id} className="mb-1.5 block">{label}</label><div className="relative"><input id={id} name={id} aria-invalid={!!error || undefined} aria-describedby={`${id}-note`} className={cn("field h-12", error && "border-chilli", className)} {...props} />{after}</div><p id={`${id}-note`} className={cn("mb-1.5 mt-1 min-h-6", error ? "text-chilli" : "text-muted")}>{error ?? note}</p></div>
  );
}
export function PasswordField(props: Props) {
  const [shown, setShown] = useState(false);
  return <TextField {...props} type={shown ? "text" : "password"} className="pr-[3.2rem]" after={<button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg text-muted hover:text-ink">{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button>} />;
}
export const FormError = ({ children }: { children?: React.ReactNode }) => children ? <p role="alert" className="mb-3 mt-1 rounded-xl bg-chilliwash px-4 py-3 text-chilli">{children}</p> : null;

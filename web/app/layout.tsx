import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/toast";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Twiggy: order food by saying it", template: "%s | Twiggy" }, description: "Tell Genie what you want, what you can't eat and what you'll spend. It finds the dish and asks before it orders." };
export const viewport: Viewport = { themeColor: "#b9470c" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body><Toaster>{children}</Toaster></body></html>;
}

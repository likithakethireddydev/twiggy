import { Suspense } from "react";
import { AuthStage } from "@/components/auth-form";
export default function Layout({ children }: { children: React.ReactNode }) { return <><Suspense><AuthStage /></Suspense>{children}</>; }

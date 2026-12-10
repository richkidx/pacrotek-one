import { Suspense } from "react";
import { AuthCard } from "@/components/auth-card";
import { ResetForm } from "@/components/auth-forms";
export default function Page() {
  return <AuthCard title="Choose a new password"><Suspense><ResetForm /></Suspense></AuthCard>;
}

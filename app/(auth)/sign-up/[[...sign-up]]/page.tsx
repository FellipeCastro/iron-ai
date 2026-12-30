import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthSkeleton } from "@/components/app/page-skeleton";
import { CHECKOUT_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Criar conta" };

export default function SignUpPage() {
  return (
    <Suspense fallback={<AuthSkeleton />}>
      <SignUp fallback={<AuthSkeleton />} fallbackRedirectUrl={CHECKOUT_URL} signInFallbackRedirectUrl={CHECKOUT_URL} />
    </Suspense>
  );
}

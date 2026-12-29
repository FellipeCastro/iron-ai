"use client";

import * as Sentry from "@sentry/nextjs";
import { ServerCrash, TriangleAlert } from "lucide-react";
import { useEffect, useTransition } from "react";
import { Card, IconTile } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { SERVICE_UNAVAILABLE_DIGEST } from "@/lib/db-errors";

export type ErrorPageProps = { error: Error & { digest?: string }; retry: () => void };

/** Content of the error pages: an outage notice when the database is out, a generic message for anything else. */
export function ErrorPanel({ error, retry }: ErrorPageProps) {
  const [retrying, startTransition] = useTransition();
  const outage = error.digest === SERVICE_UNAVAILABLE_DIGEST;

  useEffect(() => {
    // Errors with a digest come from the server, which already reported them.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto w-full max-w-[560px] py-8 sm:py-16">
      <Card className="p-8 sm:p-10">
        <IconTile icon={outage ? ServerCrash : TriangleAlert} />
        <h1 className="mt-5 text-[24px] leading-tight font-bold tracking-tight sm:text-[28px]">
          {outage ? "Estamos com problemas no servidor" : "Algo deu errado por aqui"}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          {outage
            ? "O Iron AI está temporariamente fora do ar, mas voltaremos em breve. Tente de novo mais tarde."
            : "Já fomos avisados e vamos investigar. Tente novamente em instantes."}
        </p>
        <Button className="mt-8" disabled={retrying} onClick={() => startTransition(retry)}>
          {retrying ? "Tentando..." : "Tentar novamente"}
        </Button>
      </Card>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteSessionAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { HISTORY_URL } from "@/lib/routes";
import { ConfirmDialog } from "./confirm-dialog";
import { TrashIcon } from "./icons";

const REQUEST_FAILED = "Não foi possível concluir. Verifique a conexão e tente de novo.";

/** Delete of the whole workout, confirmed in a dialog. */
export function DeleteSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [leaving, startLeaving] = useTransition();

  async function remove() {
    setPending(true);
    try {
      const result = await deleteSessionAction({ sessionId });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      startLeaving(() => router.push(HISTORY_URL));
    } catch {
      toast.error(REQUEST_FAILED);
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" loading={leaving} className="text-danger hover:bg-danger-bg hover:text-danger">
          <TrashIcon /> Excluir treino
        </Button>
      }
      title="Excluir este treino?"
      description="Não dá para desfazer."
      confirmLabel="Excluir treino"
      pending={pending}
      onConfirm={remove}
    />
  );
}

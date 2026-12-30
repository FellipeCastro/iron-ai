import { Button } from "@/components/ui/button";
import { PlusIcon } from "./icons";

/** "Adicionar série", after the last set of an exercise card. */
export function AddSetButton({ exerciseName, disabled, onClick }: { exerciseName: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" onClick={onClick} disabled={disabled} aria-label={`Adicionar série de ${exerciseName}`} className="mt-3 h-10 max-sm:w-full">
      <PlusIcon /> Adicionar série
    </Button>
  );
}

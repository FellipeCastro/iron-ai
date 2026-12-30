import { Button } from "@/components/ui/button";

/** Dark bar stuck to the bottom while an editor has changes to save. Without `onSave`, its button submits the form around it. */
export function SaveBar({
  message,
  saveLabel,
  saving,
  canSave = true,
  onDiscard,
  onSave,
}: {
  message: string;
  saveLabel: string;
  saving: boolean;
  canSave?: boolean;
  onDiscard: () => void;
  onSave?: () => void;
}) {
  return (
    <div className="sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] z-20 mt-4 flex flex-col gap-2 rounded-card border border-white/10 bg-surface-dark p-3 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pl-6 lg:bottom-6 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
      <span role="status" className="text-[13px] font-medium max-sm:text-center">
        {message}
      </span>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button type="button" variant="ghost" onClick={onDiscard} disabled={saving} className="text-white hover:bg-white/10 hover:text-white">
          Descartar
        </Button>
        <Button type={onSave ? "button" : "submit"} variant="inverse" onClick={onSave} loading={saving} disabled={!canSave}>
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

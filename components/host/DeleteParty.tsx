"use client";
import { useState } from "react";
import { AlertDialog } from "radix-ui";
import { Trash2 } from "lucide-react";
import { useI18n } from "../i18n";

export function DeleteParty({
  name,
  busy,
  error,
  onDelete,
}: {
  name: string;
  busy: boolean;
  error: unknown;
  onDelete: () => Promise<boolean>;
}) {
  const { t, errorText } = useI18n();
  const [failed, setFailed] = useState(false);
  return (
    <AlertDialog.Root onOpenChange={() => setFailed(false)}>
      <AlertDialog.Trigger asChild>
        <button className="quiet-link delete-party" disabled={busy}>
          <Trash2 size={16} aria-hidden />
          {t("deleteParty")}
        </button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="modal-backdrop">
          <AlertDialog.Content
            className="modal"
            onEscapeKeyDown={(event) => {
              if (busy) event.preventDefault();
            }}
          >
            <AlertDialog.Title asChild>
              <h2>{t("deleteTitle", { name })}</h2>
            </AlertDialog.Title>
            <AlertDialog.Description>{t("deleteWarning")}</AlertDialog.Description>
            {failed && !!error && (
              <p className="inline-error" role="alert">
                {errorText(error)}
              </p>
            )}
            <div className="kick-actions">
              <AlertDialog.Cancel className="button secondary cancel-delete" disabled={busy}>
                {t("deleteCancel")}
              </AlertDialog.Cancel>
              <button
                className="button primary confirm-delete"
                disabled={busy}
                onClick={async () => {
                  setFailed(false);
                  if (!(await onDelete())) setFailed(true);
                }}
              >
                {t("deleteConfirm")}
              </button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

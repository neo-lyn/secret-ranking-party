"use client";
import { useState } from "react";
import { Dialog } from "radix-ui";
import { Eye, EyeOff, KeyRound, X } from "lucide-react";
import { useI18n } from "../i18n";
import { CopyButton, InfoTip } from "../ui";

// 다른 기기로 옮길 때 쓰는 개인 코드 (방 머리글 열쇠 버튼으로 열기)
export function PersonalCodeDialog({
  personalCode,
  isHost,
  busy,
  onIssue,
}: {
  personalCode: string;
  isHost: boolean;
  busy: boolean;
  onIssue: () => void;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const formatted = `${personalCode.slice(0, 5)}-${personalCode.slice(5)}`;

  return (
    // 닫으면 다시 가림
    <Dialog.Root onOpenChange={(open) => !open && setVisible(false)}>
      <Dialog.Trigger className="room-key" aria-label={t("myPersonalCode")}>
        <KeyRound size={19} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop">
          <Dialog.Content className="modal personal-code-dialog" aria-describedby={undefined}>
            <Dialog.Close className="close" aria-label={t("close")}>
              <X size={21} />
            </Dialog.Close>
            <span className="dialog-icon">
              <KeyRound />
            </span>
            <div className="personal-code-title">
              <Dialog.Title asChild>
                <h2>{t("myPersonalCode")}</h2>
              </Dialog.Title>
              <InfoTip text={t("personalCodeWhy")} label={t("personalCodeWhyLabel")} />
            </div>
            <p>{isHost ? t("personalCodeHelpHost") : t("personalCodeHelp")}</p>
            {personalCode ? (
              <div className="personal-code-row">
                <div className="personal-code">
                  <b>{visible ? formatted : "•••••-•••••"}</b>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={visible ? t("hideCode") : t("showCode")}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <CopyButton text={personalCode} label={t("copy")} />
              </div>
            ) : (
              <button
                type="button"
                className="button secondary small"
                disabled={busy}
                onClick={onIssue}
              >
                {t("createPersonalCode")}
              </button>
            )}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

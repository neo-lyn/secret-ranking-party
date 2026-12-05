"use client";
import { useState } from "react";
import { Dialog } from "radix-ui";
import { Coffee } from "lucide-react";
import { useI18n } from "../i18n";

const NOTICE_KEY = "ranking-party:voter-notice";

// 이 브라우저에서 본인 퀴즈 알림을 끄지 않았는지 (서버 렌더·저장소 막힘이면 켬)
export function shouldShowVoterNotice(): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) !== "off";
  } catch {
    return true;
  }
}

// 본인 퀴즈를 고르면 띄우는 알림. 대상이 아직 없으면(name null) 일반 문구
export function VoterQuizNotice({
  name,
  open,
  onClose,
}: {
  name: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [again, setAgain] = useState(true);

  function close() {
    if (!again) {
      try {
        localStorage.setItem(NOTICE_KEY, "off");
      } catch {
        // 저장이 막혀 있으면 다음에 또 뜸
      }
    }
    onClose();
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop">
          <Dialog.Content className="modal voter-notice">
            <span className="dialog-icon">
              <Coffee />
            </span>
            <Dialog.Title asChild>
              <h2>{name ? t("voterNoticeTitle", { name }) : t("voterNoticeTitleGeneric")}</h2>
            </Dialog.Title>
            <Dialog.Description asChild>
              <p>{name ? t("voterNoticeBody", { name }) : t("voterNoticeBodyGeneric")}</p>
            </Dialog.Description>
            <button type="button" className="button primary wide" onClick={close}>
              {t("voterNoticeOk")}
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={again}
                onChange={(event) => setAgain(event.target.checked)}
              />
              {t("voterNoticeAgain")}
            </label>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

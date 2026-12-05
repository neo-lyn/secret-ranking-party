"use client";
import { useState, type RefObject } from "react";
import { Dialog } from "radix-ui";
import { UserX } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS } from "@/lib/party/types";
import { useI18n } from "../i18n";
import { InfoTip } from "../ui";

// 참가자 내보내기 확인 창. 비밀번호가 있는 방이면 새 비밀번호로 바꾸기(기본 켬)
// 내보낸 뒤에는 사라진 버튼 대신 참가자 목록 제목으로 포커스 복귀
export function KickDialog({
  member,
  opener,
  focusFallback,
  error,
  hasPassword,
  busy,
  act,
  onClose,
}: {
  member: { id: string; name: string } | null;
  opener: HTMLElement | null;
  focusFallback: RefObject<HTMLHeadingElement | null>;
  error: unknown;
  hasPassword: boolean;
  busy: boolean;
  act: Act;
  onClose: () => void;
}) {
  const { t, errorText } = useI18n();
  const [failed, setFailed] = useState(false);
  const [rotate, setRotate] = useState(true);
  const [password, setPassword] = useState("");
  const rotating = hasPassword && rotate;

  function close() {
    setFailed(false);
    setRotate(true);
    setPassword("");
    onClose();
  }

  async function kick() {
    if (!member) return;
    setFailed(false);
    const done = await act({
      action: "kick",
      memberId: member.id,
      ...(rotating && { newPassword: password }),
    });
    if (done) close();
    else setFailed(true);
  }

  return (
    <Dialog.Root open={!!member} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop">
          <Dialog.Content
            className="modal kick-dialog"
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              (opener?.isConnected ? opener : focusFallback.current)?.focus();
            }}
          >
            <span className="dialog-icon">
              <UserX />
            </span>
            <div className="kick-dialog-title">
              <Dialog.Title asChild>
                <h2>{t("kickConfirm", { name: member?.name ?? "" })}</h2>
              </Dialog.Title>
              <InfoTip text={t("kickWhy")} label={t("kickWhyLabel")} />
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                kick();
              }}
            >
              {hasPassword && (
                <div className="kick-password">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={rotate}
                      onChange={(event) => setRotate(event.target.checked)}
                    />
                    {t("rotatePassword")}
                  </label>
                  <p>{t("rotatePasswordHelp")}</p>
                  {rotate && (
                    <>
                      <label htmlFor="kick-new-password" className="sr-only">
                        {t("newPassword")}
                      </label>
                      <input
                        autoFocus
                        id="kick-new-password"
                        value={password}
                        minLength={LIMITS.passwordMin}
                        maxLength={LIMITS.passwordMax}
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        placeholder={t("newPassword")}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                      />
                    </>
                  )}
                </div>
              )}
              {failed && !!error && (
                <p className="inline-error" role="alert">
                  {errorText(error)}
                </p>
              )}
              <div className="kick-actions">
                {/* 첫 포커스는 새 비밀번호 칸, 없으면 [아니오] (ⓘ가 아니라) */}
                <button
                  type="button"
                  className="button secondary"
                  autoFocus={!rotating}
                  onClick={close}
                >
                  {t("kickNo")}
                </button>
                <button className="button primary" disabled={busy}>
                  {t("kickYes")}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

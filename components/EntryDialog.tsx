"use client";
import { useState } from "react";
import { Dialog } from "radix-ui";
import { Flag, HelpCircle, Users, X } from "lucide-react";
import type { EntryAction } from "@/hooks/usePartyRoom";
import { LIMITS } from "@/lib/party/types";
import { useI18n } from "./i18n";
import { JoinForm } from "./JoinForm";
import { EntryPrivacy } from "./layout";
import { InfoTip } from "./ui";

export type EntryDialogKind = "create" | "join" | "help";

function CreatePartyForm({
  busy,
  send,
}: {
  busy: boolean;
  send: (action: EntryAction) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  return (
    <>
      <span className="dialog-icon">
        <Flag />
      </span>
      <Dialog.Title asChild>
        <h2>{t("createParty")}</h2>
      </Dialog.Title>
      <p>{t("partyNameHelp", { fallback: t("defaultPartyName") })}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send({ action: "create", name: name.trim() || t("defaultPartyName"), password });
        }}
      >
        <label htmlFor="party-name">{t("partyName")}</label>
        <input
          autoFocus
          id="party-name"
          aria-describedby="party-privacy"
          maxLength={LIMITS.partyNameLength}
          placeholder={t("partyNamePlaceholder")}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <p className="field-note privacy-note" id="party-privacy">
          {t("partyPrivacy")}
        </p>
        <div className="label-with-tip">
          <label htmlFor="party-password">{t("roomPasswordOptional")}</label>
          <InfoTip text={t("passwordWhy")} label={t("passwordWhyLabel")} />
        </div>
        <input
          id="party-password"
          value={password}
          maxLength={LIMITS.passwordMax}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={t("roomPasswordPlaceholder", {
            min: LIMITS.passwordMin,
            max: LIMITS.passwordMax,
          })}
          onChange={(event) => setPassword(event.target.value)}
        />
        <EntryPrivacy />
        <button className="button primary wide" disabled={busy}>
          {busy ? t("creating") : t("createParty")}
        </button>
      </form>
      <p className="small muted">{t("creatorIsHost")}</p>
    </>
  );
}

function HowToPlay({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  // [제목, 설명 문단…]
  const steps = [
    [t("helpInviteTitle"), t("helpInviteBody"), t("helpHostSwitch")],
    [t("helpQuestionsTitle"), t("helpQuestionsBody")],
    [t("helpVoteTitle"), t("helpVoteBody")],
    [t("helpGuessTitle"), t("helpGuessBody"), t("helpSitOut")],
  ];
  return (
    <>
      <span className="dialog-icon">
        <HelpCircle />
      </span>
      <Dialog.Title asChild>
        <h2>{t("howToPlay")}</h2>
      </Dialog.Title>
      <ol className="help-list">
        {steps.map(([title, ...bodies]) => (
          <li key={title}>
            <strong>{title}</strong>
            {bodies.map((body) => (
              <p key={body}>{body}</p>
            ))}
          </li>
        ))}
      </ol>
      <p className="small muted">{t("helpFooter")}</p>
      <button className="button primary wide" onClick={onClose}>
        {t("gotIt")}
      </button>
    </>
  );
}

// 파티 만들기·코드로 참여·게임 방법 창. 닫으면 연 버튼으로 포커스 복귀
export function EntryDialog({
  kind,
  opener,
  busy,
  error,
  send,
  onClose,
}: {
  kind: EntryDialogKind | null;
  opener: HTMLElement | null;
  busy: boolean;
  error: unknown;
  send: (action: EntryAction) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t, errorText } = useI18n();

  return (
    <Dialog.Root open={!!kind} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop">
          <Dialog.Content
            className="modal"
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener?.focus();
            }}
          >
            <button className="close" onClick={onClose} aria-label={t("close")}>
              <X size={21} />
            </button>
            {kind === "help" && <HowToPlay onClose={onClose} />}
            {kind === "create" && <CreatePartyForm busy={busy} send={send} />}
            {kind === "join" && (
              <>
                <span className="dialog-icon">
                  <Users />
                </span>
                <Dialog.Title asChild>
                  <h2>{t("joinWithCode")}</h2>
                </Dialog.Title>
                <p>{t("joinWithCodeHelp")}</p>
                <JoinForm error={error} busy={busy} send={send} />
              </>
            )}
            {!!error && kind === "create" && (
              <p className="inline-error" role="alert">
                {errorText(error)}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

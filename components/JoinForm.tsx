"use client";
import { useState } from "react";
import type { EntryAction } from "@/hooks/usePartyRoom";
import { ApiError } from "@/lib/client-request";
import { normalizeCode } from "@/lib/party/rules";
import { LIMITS } from "@/lib/party/types";
import { useI18n } from "./i18n";
import { InfoTip } from "./ui";
import { EntryPrivacy } from "./layout";

// 서버가 비밀번호를 물은 오류
function asksPassword(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.code === "passwordRequired" || error.code === "wrongPassword")
  );
}

// 닉네임으로 참여, 또는 개인 코드로 다른 기기에서 이어하기
export function JoinForm({
  partyCode,
  resumeOnly = false,
  needsPassword = false,
  error,
  busy,
  send,
}: {
  // 초대 링크로 열었으면 이미 정해진 파티 코드
  partyCode?: string;
  resumeOnly?: boolean;
  // 비밀번호가 있는 파티인지 (코드로 참여할 때는 모르니 서버 오류로 알게 됨)
  needsPassword?: boolean;
  error: unknown;
  busy: boolean;
  send: (action: EntryAction) => Promise<boolean>;
}) {
  const { t, errorText } = useI18n();
  const [code, setCode] = useState(partyCode ?? "");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [personalCode, setPersonalCode] = useState("");
  const [recoverySelected, setRecoverySelected] = useState(false);
  const returning = resumeOnly || recoverySelected;
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  // 코드를 직접 입력하는 폼은 지금 입력한 방에 보낸 요청의 오류만 보여 줌
  const currentError = partyCode || submittedCode === code ? error : null;
  // 한번 물었으면 다시 보낼 때(오류가 지워져도) 계속 보임
  const [passwordAsked, setPasswordAsked] = useState(false);
  if (asksPassword(currentError) && !passwordAsked) setPasswordAsked(true);
  const showPassword = needsPassword || passwordAsked;
  let submitLabel = returning ? t("continueAsMe") : t("join");
  if (resumeOnly) submitLabel = t("viewResultsWithCode");
  if (busy) submitLabel = t("checking");

  return (
    <div className="join-entry">
      {!resumeOnly && (
        <div className="join-tabs" role="group" aria-label={t("entryMethod")}>
          <button
            type="button"
            aria-pressed={!returning}
            className={returning ? "" : "active"}
            onClick={() => setRecoverySelected(false)}
          >
            {t("firstTime")}
          </button>
          <button
            type="button"
            aria-pressed={returning}
            className={returning ? "active" : ""}
            onClick={() => setRecoverySelected(true)}
          >
            {t("comingBack")}
          </button>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmittedCode(code);
          send(
            returning
              ? { action: "resume", code, personalCode }
              : { action: "join", code, name, password },
          );
        }}
      >
        {!partyCode && (
          <>
            <label htmlFor="entry-party">{t("inviteCode")}</label>
            <input
              id="entry-party"
              className="code-input"
              value={code}
              minLength={LIMITS.partyCodeLength}
              maxLength={LIMITS.partyCodeLength}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={t("sixCharacters")}
              readOnly={busy}
              onChange={(event) => {
                const next = normalizeCode(event.target.value);
                if (next === code) return;
                setCode(next);
                setSubmittedCode(null);
                setPasswordAsked(false);
                setPassword("");
                setPersonalCode("");
              }}
              required
            />
          </>
        )}
        {returning ? (
          <>
            <label htmlFor="entry-personal">{t("yourPersonalCode")}</label>
            <input
              id="entry-personal"
              className="code-input"
              value={personalCode}
              minLength={LIMITS.personalCodeLength}
              // 붙여넣기 때 하이픈·공백이 섞여도 받도록 여유
              maxLength={LIMITS.personalCodeLength * 2}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={t("tenCharacters")}
              onChange={(event) => setPersonalCode(normalizeCode(event.target.value))}
              required
            />
            <p className="field-note">{t("personalCodeWhere")}</p>
          </>
        ) : (
          <>
            <label htmlFor="entry-name">{t("nickname")}</label>
            <input
              id="entry-name"
              aria-describedby="entry-privacy"
              value={name}
              maxLength={LIMITS.nameLength}
              autoComplete="nickname"
              placeholder={t("nicknamePlaceholder")}
              onChange={(event) => setName(event.target.value)}
              required
            />
            <p className="field-note privacy-note" id="entry-privacy">
              {t("nicknamePrivacy")}
            </p>
            {showPassword && (
              <>
                <div className="label-with-tip">
                  <label htmlFor="entry-password">{t("roomPassword")}</label>
                  <InfoTip text={t("passwordWhy")} label={t("passwordWhyLabel")} />
                </div>
                <input
                  id="entry-password"
                  value={password}
                  maxLength={LIMITS.passwordMax}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder={t("joinPasswordPlaceholder")}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </>
            )}
          </>
        )}
        {!returning && <p className="field-note privacy-note">{t("votePrivacy")}</p>}
        <EntryPrivacy />
        <button className="button primary wide" disabled={busy}>
          {submitLabel}
        </button>
      </form>
      {!partyCode && !!currentError && (
        <p className="inline-error" role="alert">
          {errorText(currentError)}
        </p>
      )}
    </div>
  );
}

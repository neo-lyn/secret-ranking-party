"use client";
import { useState } from "react";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS } from "@/lib/party/types";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { InfoTip } from "../ui";

// 진행자 옆 칸: 방 비밀번호 새로 정하기·없애기 (해시만 저장해서 지금 비밀번호는 못 보여 줌)
export function PasswordSettings({
  view,
  busy,
  act,
}: {
  view: PartyView;
  busy: boolean;
  act: Act;
}) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");

  async function save(next: string) {
    if (await act({ action: "setPassword", password: next })) setPassword("");
  }

  return (
    <section className={`password-panel ${view.hasPassword ? "is-locked" : ""}`}>
      <div className="password-panel-heading">
        {view.hasPassword ? <LockKeyhole size={18} /> : <LockKeyholeOpen size={18} />}
        <h2>{t("roomPassword")}</h2>
        <InfoTip text={t("passwordWhy")} label={t("passwordWhyLabel")} />
      </div>
      <p>{view.hasPassword ? t("passwordOn") : t("passwordOff")}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save(password);
        }}
      >
        <label htmlFor="new-password" className="sr-only">
          {t("newPassword")}
        </label>
        <input
          id="new-password"
          value={password}
          minLength={LIMITS.passwordMin}
          maxLength={LIMITS.passwordMax}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={t("passwordLength", { min: LIMITS.passwordMin, max: LIMITS.passwordMax })}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <button className="button secondary wide" disabled={busy}>
          {t("setPassword")}
        </button>
      </form>
      {view.hasPassword && (
        <button type="button" className="quiet-link" disabled={busy} onClick={() => save("")}>
          {t("removePassword")}
        </button>
      )}
    </section>
  );
}

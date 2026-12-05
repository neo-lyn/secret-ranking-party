"use client";
import { useState } from "react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS } from "@/lib/party/types";
import { useI18n } from "../i18n";

// 참가자 목록의 '나' 옆: 이름 바꾸기 버튼 → 한 줄 폼 (질문 사이에만 보임)
export function RenameForm({ name, busy, act }: { name: string; busy: boolean; act: Act }) {
  const { t } = useI18n();
  // 고치는 중인 이름 (null이면 닫힘)
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null)
    return (
      <button
        type="button"
        className="rename-button"
        disabled={busy}
        onClick={() => setDraft(name)}
      >
        {t("renameMe")}
      </button>
    );

  async function save(next: string) {
    if (await act({ action: "rename", name: next })) setDraft(null);
  }

  return (
    <form
      className="rename-form"
      onSubmit={(event) => {
        event.preventDefault();
        save(draft);
      }}
    >
      <label htmlFor="rename-name" className="sr-only">
        {t("nickname")}
      </label>
      <input
        id="rename-name"
        aria-describedby="rename-privacy"
        value={draft}
        maxLength={LIMITS.nameLength}
        autoComplete="nickname"
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setDraft(null);
        }}
        required
      />
      <button className="button primary" disabled={busy}>
        {t("renameSave")}
      </button>
      <button type="button" className="quiet-link" onClick={() => setDraft(null)}>
        {t("renameCancel")}
      </button>
      <p className="field-note privacy-note" id="rename-privacy">
        {t("nicknamePrivacy")}
      </p>
    </form>
  );
}

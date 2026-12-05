"use client";
import { useState } from "react";
import { Crown } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { InfoTip } from "../ui";

// 진행자 옆 칸: 다른 참가자에게 진행 넘기기 (맞히기 중에는 못 함)
export function HandOverHost({ view, busy, act }: { view: PartyView; busy: boolean; act: Act }) {
  const { t } = useI18n();
  const others = view.members.filter((member) => !member.isHost);
  const [chosenId, setChosenId] = useState("");
  const [confirming, setConfirming] = useState(false);
  if (!others.length) return null;

  const chosen = others.find((member) => member.id === chosenId) ?? others[0];
  const guessing = view.round?.phase === "guess";

  return (
    <section className="host-handover">
      <div className="host-handover-heading">
        <Crown size={18} />
        <h2>{t("handOverHost")}</h2>
        <InfoTip text={t("handOverWhy")} label={t("handOverWhyLabel")} />
      </div>
      <label htmlFor="hand-over-member" className="sr-only">
        {t("hostCandidate")}
      </label>
      <select
        id="hand-over-member"
        value={chosen.id}
        onChange={(event) => {
          setChosenId(event.target.value);
          setConfirming(false);
        }}
      >
        {others.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </select>
      {guessing && <p>{t("handOverDuringGuess")}</p>}
      <button
        type="button"
        className="button secondary wide"
        disabled={busy || guessing}
        aria-expanded={confirming && !guessing}
        onClick={() => setConfirming(!confirming)}
      >
        {t("handOverSubmit")}
      </button>
      {confirming && !guessing && (
        <div className="advance-confirm">
          <p>{t("handOverConfirm", { name: chosen.name })}</p>
          <button
            className="button primary wide"
            disabled={busy}
            onClick={() => act({ action: "handOverHost", memberId: chosen.id })}
          >
            {t("handOverSubmit")}
          </button>
        </div>
      )}
    </section>
  );
}

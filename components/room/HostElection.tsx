"use client";
import { useState } from "react";
import { Crown } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { InfoTip } from "../ui";

// 열린 진행자 바꾸기 제안 (참가자는 찬성, 제안한 사람은 취소, 진행자는 거절)
export function HostElectionBanner({
  view,
  busy,
  act,
}: {
  view: PartyView;
  busy: boolean;
  act: Act;
}) {
  const { t } = useI18n();
  const election = view.hostElection;
  if (!election) return null;
  const electionId = election.id;
  const canReject = view.role === "host" && !election.isProposer;

  return (
    <section className="host-election" aria-live="polite">
      <Crown size={20} />
      <div className="host-election-text">
        <div className="host-election-title">
          <strong>
            {t("hostElectionBanner", {
              proposer: election.proposerName,
              candidate: election.candidateName,
            })}
          </strong>
          <InfoTip text={t("hostElectionWhy")} label={t("hostElectionWhyLabel")} />
        </div>
        <p>{t("hostElectionCount", { approvals: election.approvals, needed: election.needed })}</p>
      </div>
      <div className="host-election-actions">
        {election.canApprove && (
          <button
            className="button primary small"
            disabled={busy}
            onClick={() => act({ action: "approveHost", electionId })}
          >
            {t("approve")}
          </button>
        )}
        {election.approvedByMe && !election.isProposer && <span>{t("approved")}</span>}
        {election.isProposer && (
          <button
            className="button secondary small"
            disabled={busy}
            onClick={() => act({ action: "cancelHostElection", electionId })}
          >
            {t("cancelProposal")}
          </button>
        )}
        {canReject && (
          <button
            className="button secondary small"
            disabled={busy}
            onClick={() => act({ action: "cancelHostElection", electionId })}
          >
            {t("rejectProposal")}
          </button>
        )}
      </div>
    </section>
  );
}

// 참가자 옆 칸: 진행자 바꾸기 제안 (열린 제안이 없을 때만)
export function ProposeHost({ view, busy, act }: { view: PartyView; busy: boolean; act: Act }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [candidateId, setCandidateId] = useState("");
  // 서버와 같은 기준: 참가자 2명 이상. 지금 진행자는 후보가 될 수 없음
  if (view.role !== "member" || view.hostElection || view.members.length < 2) return null;
  const candidates = view.members.filter((member) => !member.isHost);
  const chosenId = candidates.some((member) => member.id === candidateId)
    ? candidateId
    : candidates[0].id;

  async function propose() {
    if (await act({ action: "proposeHost", candidateId: chosenId })) setOpen(false);
  }

  return (
    <section className="propose-host">
      <div className="propose-host-heading">
        <button
          type="button"
          className="quiet-link"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Crown size={15} />
          {t("proposeHost")}
        </button>
        <InfoTip text={t("hostElectionWhy")} label={t("hostElectionWhyLabel")} />
      </div>
      {open && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            propose();
          }}
        >
          <label htmlFor="host-candidate" className="sr-only">
            {t("hostCandidate")}
          </label>
          <select
            id="host-candidate"
            value={chosenId}
            onChange={(event) => setCandidateId(event.target.value)}
          >
            {candidates.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
          <button className="button secondary wide" disabled={busy}>
            {t("proposeHostSubmit")}
          </button>
        </form>
      )}
    </section>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { Check, EyeOff, Monitor, Trophy, UserX } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import type { Phase } from "@/lib/party/types";
import { withSharedRanks } from "@/lib/party/rules";
import type { PartyView } from "@/lib/party/view";
import { roomPath } from "@/lib/room-path";
import { HandOverHost } from "../host/HandOverHost";
import { HostControls } from "../host/HostControls";
import { KickDialog } from "../host/KickDialog";
import { PasswordSettings } from "../host/PasswordSettings";
import { QuestionQueue, type QueueStartBlock } from "../host/QuestionQueue";
import { HostSetup, NextQuestion } from "../host/HostSetup";
import { useI18n } from "../i18n";
import { Avatar, CopyButton, PodiumArt } from "../ui";
import { RenameForm } from "./RenameForm";
import { HostElectionBanner, ProposeHost } from "./HostElection";
import { RoundCard } from "./RoundCard";
import { RoundResult } from "./RoundResult";

// 단계별 진행 표시 위치 (투표 마감도 투표 단계로 보임)
const PHASE_STEP: Record<Phase, number> = { vote: 0, locked: 0, guess: 1, reveal: 2 };

function PhaseSteps({ phase }: { phase: Phase }) {
  const { t } = useI18n();
  const steps = [t("phaseVote"), t("phaseGuess"), t("phaseReveal")];
  const current = PHASE_STEP[phase];
  return (
    <ol className="phase-steps">
      {steps.map((step, index) => {
        const done = index < current;
        let state = "";
        if (done) state = "done";
        else if (index === current) state = "active";
        return (
          <li key={step} className={state}>
            <span>{done ? <Check size={13} /> : index + 1}</span>
            {step}
          </li>
        );
      })}
    </ol>
  );
}

function Scoreboard({ view }: { view: PartyView }) {
  const { t } = useI18n();
  return (
    <section className="scores panel">
      <div className="section-heading">
        <h2>{t("quizScores")}</h2>
        <Trophy size={20} />
      </div>
      <p className="field-note">{t("scoringRule")}</p>
      {withSharedRanks(view.scores).map((row) => (
        <div className={`score-row ${row.id === view.memberId ? "is-me" : ""}`} key={row.id}>
          <span>{row.rank}</span>
          <strong>{row.name}</strong>
          <b>{t("points", { count: row.score })}</b>
        </div>
      ))}
    </section>
  );
}

// 옆 참가자 목록. 진행 중에는 진행자에게 누가 냈는지도 보임 (무엇을 냈는지는 X)
// 진행자는 자기 말고 다른 참가자를 내보낼 수 있음
function MemberPanel({
  view,
  showSubmissions,
  busy,
  error,
  act,
}: {
  view: PartyView;
  showSubmissions: boolean;
  error: unknown;
  busy: boolean;
  act: Act;
}) {
  const { t } = useI18n();
  const isHost = view.role === "host";
  const [kicking, setKicking] = useState<{ id: string; name: string } | null>(null);
  const [kickOpener, setKickOpener] = useState<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // 이름은 질문과 질문 사이에만 바꿈
  const canRename = !view.round || view.round.phase === "reveal";
  // 본인 퀴즈의 대상은 맞히기를 쉼 (TV처럼 이름으로 찾음)
  const sittingOutName =
    view.round?.phase === "guess" && view.round.quizMode === "voter"
      ? view.round.targetPerson
      : null;
  return (
    <section className="members-panel">
      <div className="section-heading">
        <h2 ref={heading} tabIndex={-1}>
          {showSubmissions ? t("submissions") : t("players")}
        </h2>
        <span>{t("peopleCount", { count: view.members.length })}</span>
      </div>
      {showSubmissions && (
        <div className="submission-legend">
          <span>{t("name")}</span>
          <span>{t("voteAndGuess")}</span>
        </div>
      )}
      {view.members.length === 0 ? (
        <p className="muted">{t("inviteFirstFriend")}</p>
      ) : (
        <div className="member-list submission-list">
          {view.members.map((member, index) => {
            const sittingOut = member.name === sittingOutName;
            let guessStatus = member.guessed ? t("done") : t("waiting");
            if (sittingOut) guessStatus = t("sittingOut");
            return (
              <div key={member.id}>
                <Avatar name={member.name} index={index} />
                <span>
                  {member.name}
                  {member.id === view.memberId && <small>{t("me")}</small>}
                </span>
                {showSubmissions && (
                  <span
                    className="submission-status"
                    aria-label={t("submissionStatus", {
                      name: member.name,
                      vote: member.voted ? t("done") : t("waiting"),
                      guess: guessStatus,
                    })}
                  >
                    <i className={member.voted ? "complete" : ""}>
                      {member.voted ? <Check size={12} /> : "·"}
                    </i>
                    {sittingOut && <i className="sitting-out">{t("sittingOut")}</i>}
                    {!sittingOut && (
                      <i className={member.guessed ? "complete" : ""}>
                        {member.guessed ? <Check size={12} /> : "·"}
                      </i>
                    )}
                  </span>
                )}
                {canRename && member.id === view.memberId && (
                  <RenameForm name={member.name} busy={busy} act={act} />
                )}
                {isHost && member.id !== view.memberId && (
                  <button
                    type="button"
                    className="icon-button kick-button"
                    disabled={busy}
                    aria-label={t("kickMemberLabel", { name: member.name })}
                    title={t("kickMember")}
                    onClick={(event) => {
                      setKickOpener(event.currentTarget);
                      setKicking({ id: member.id, name: member.name });
                    }}
                  >
                    <UserX size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {isHost && (
        <KickDialog
          member={kicking}
          opener={kickOpener}
          focusFallback={heading}
          error={error}
          hasPassword={view.hasPassword}
          busy={busy}
          act={act}
          onClose={() => setKicking(null)}
        />
      )}
    </section>
  );
}

function TvLinkPanel({ tvUrl }: { tvUrl: string }) {
  const { t } = useI18n();
  return (
    <section className="tv-link-panel">
      <Monitor size={24} />
      <h2>{t("sharedScreen")}</h2>
      <p>{t("sharedScreenHelp")}</p>
      <a className="button secondary wide" href={tvUrl} target="_blank" rel="noreferrer">
        {t("openTvScreen")}
      </a>
      <CopyButton text={tvUrl} label={t("copyTvLink")} className="quiet-link" />
    </section>
  );
}

function EndPartyButton({ busy, act }: { busy: boolean; act: Act }) {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <button
        className="quiet-link end-button"
        aria-expanded={confirming}
        disabled={busy}
        onClick={() => setConfirming(!confirming)}
      >
        {t("endParty")}
      </button>
      {confirming && (
        <div className="advance-confirm">
          <p>{t("endPartyConfirm")}</p>
          <button
            className="button secondary wide"
            disabled={busy}
            onClick={() => act({ action: "end" })}
          >
            {t("endAndTally")}
          </button>
        </div>
      )}
    </>
  );
}

// 진행 중인 파티 (참가자·진행자)
export function PartyRoom({
  view,
  invite,
  busy,
  error,
  act,
  onShowHistory,
}: {
  view: PartyView;
  invite: string;
  error: unknown;
  busy: boolean;
  act: Act;
  onShowHistory: () => void;
}) {
  const { t } = useI18n();
  const isHost = view.role === "host";
  const round = view.round;
  const betweenRounds = !round || round.phase === "reveal";
  const [queueStartBlock, setQueueStartBlock] = useState<QueueStartBlock>(null);

  // 단계가 바뀌면 질문이 보이게 스크롤
  useEffect(() => {
    document.querySelector(".room-heading")?.scrollIntoView({ block: "start" });
  }, [round?.id, round?.phase]);

  let main: React.ReactNode;
  if (!round && isHost) {
    main = (
      <HostSetup
        view={view}
        invite={invite}
        busy={busy}
        act={act}
        queueStartBlock={queueStartBlock}
      />
    );
  } else if (!round) {
    main = (
      <section className="lobby">
        <PodiumArt />
        <h2>{t("waitingToStart")}</h2>
        <p>{t("waitingToStartHelp")}</p>
        <CopyButton text={invite} label={t("inviteMoreFriends")} className="button secondary" />
      </section>
    );
  } else if (round.phase === "reveal") {
    main = <RoundResult round={round} isPlayer={!!view.memberId} />;
  } else {
    main = <RoundCard view={view} round={round} busy={busy} act={act} />;
  }

  return (
    <>
      {round && <PhaseSteps phase={round.phase} />}
      <HostElectionBanner view={view} busy={busy} act={act} />
      <div className="room-grid">
        <div className="main-column">
          {main}
          {isHost && round && round.phase !== "reveal" && (
            <HostControls view={view} round={round} busy={busy} act={act} />
          )}
          {isHost && round?.phase === "reveal" && (
            <NextQuestion view={view} busy={busy} act={act} queueStartBlock={queueStartBlock} />
          )}
          {round?.phase === "reveal" && (
            <>
              <Scoreboard view={view} />
              <button
                className="button secondary"
                disabled={isHost && !!queueStartBlock}
                onClick={onShowHistory}
              >
                {t("previousResults")}
              </button>
            </>
          )}
          {isHost && betweenRounds && (
            <QuestionQueue
              view={view}
              busy={busy}
              act={act}
              onStartBlockChange={setQueueStartBlock}
            />
          )}
        </div>

        <aside className="room-aside">
          {isHost && view.tvKey && (
            <TvLinkPanel
              tvUrl={location.origin + roomPath(view.code, { tv: true, tvKey: view.tvKey })}
            />
          )}
          {isHost && <PasswordSettings view={view} busy={busy} act={act} />}
          {isHost && <HandOverHost view={view} busy={busy} act={act} />}
          <MemberPanel
            view={view}
            error={error}
            showSubmissions={isHost && !betweenRounds}
            busy={busy}
            act={act}
          />
          <ProposeHost view={view} busy={busy} act={act} />
          <section className="host-note">
            <EyeOff size={19} />
            <strong>{t("secretUntilReveal")}</strong>
            <p>{t("secretUntilRevealHelp")}</p>
            {isHost && <EndPartyButton busy={busy} act={act} />}
          </section>
        </aside>
      </div>
    </>
  );
}

"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import type { Act } from "@/hooks/usePartyRoom";
import { LIMITS } from "@/lib/party/types";
import type { PartyView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { CopyButton } from "../ui";
import type { QueueStartBlock } from "./QuestionQueue";

function StartButton({
  view,
  busy,
  act,
  queueStartBlock,
}: {
  view: PartyView;
  busy: boolean;
  act: Act;
  queueStartBlock: QueueStartBlock;
}) {
  const { t } = useI18n();
  const enoughPlayers = view.members.length >= 2;
  let note = t("questionsWaiting", { count: view.queueCount });
  if (queueStartBlock) note = t(queueStartBlock);
  else if (!enoughPlayers) note = t("needTwoPlayers");
  else if (!view.queueCount) note = t("addQuestionsFirst");

  return (
    <>
      <button
        className="button primary wide"
        disabled={busy || !!queueStartBlock || !enoughPlayers || !view.queueCount}
        onClick={() => act({ action: "startNext", queueRevision: view.queueRevision })}
      >
        {view.round ? t("startNextQuestion") : t("startFirstQuestion")}
      </button>
      <p className="field-note">{note}</p>
    </>
  );
}

// 진행자도 참가자로 함께 투표 (첫 질문 전이나 정답 공개 뒤)
function HostJoinForm({ busy, act }: { busy: boolean; act: Act }) {
  const { t } = useI18n();
  const [hostName, setHostName] = useState("");
  return (
    <>
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          act({ action: "joinHost", name: hostName });
        }}
      >
        <input
          aria-label={t("yourNickname")}
          aria-describedby="host-privacy"
          maxLength={LIMITS.nameLength}
          value={hostName}
          onChange={(event) => setHostName(event.target.value)}
          placeholder={t("yourNickname")}
          required
        />
        <button className="button secondary small" disabled={busy}>
          {t("join")}
        </button>
      </form>
      <p className="field-note privacy-note" id="host-privacy">
        {t("nicknamePrivacy")}
      </p>
    </>
  );
}

type SetupStepProps = {
  done: boolean;
  number: number;
  title: React.ReactNode;
  children: React.ReactNode;
};

function SetupStep({ done, number, title, children }: SetupStepProps) {
  return (
    <li className={done ? "done" : ""}>
      <span className="setup-mark">{done ? <Check size={14} /> : number}</span>
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </li>
  );
}

// 첫 질문 전 진행자 준비: 초대, (선택) 함께 참여, 질문 준비
export function HostSetup({
  view,
  invite,
  busy,
  act,
  queueStartBlock,
}: {
  view: PartyView;
  invite: string;
  busy: boolean;
  act: Act;
  queueStartBlock: QueueStartBlock;
}) {
  const { t } = useI18n();
  const playerCount = view.members.length;

  return (
    <section className="host-setup panel">
      <h2>{t("partySetup")}</h2>
      <ol className="setup-steps">
        <SetupStep done={playerCount >= 2} number={1} title={t("inviteFriends")}>
          <p>{playerCount ? t("playersJoined", { count: playerCount }) : t("nobodyYet")}</p>
          <CopyButton text={invite} label={t("copyInviteLink")} />
        </SetupStep>
        <SetupStep
          done={!!view.memberId}
          number={2}
          title={
            <>
              {t("playAlong")} <span className="optional">{t("optional")}</span>
            </>
          }
        >
          {view.memberId ? <p>{t("playingAlong")}</p> : <HostJoinForm busy={busy} act={act} />}
        </SetupStep>
        <SetupStep done={view.queueCount > 0} number={3} title={t("prepareQuestions")}>
          <p>
            {view.queueCount
              ? t("questionsReady", { count: view.queueCount })
              : t("pickOrWriteQuestions")}
          </p>
        </SetupStep>
      </ol>
      <StartButton view={view} busy={busy} act={act} queueStartBlock={queueStartBlock} />
    </section>
  );
}

// 정답 공개 뒤 진행자에게 보이는 다음 단계
// 질문이 남지 않았으면 더 추가하거나 파티를 끝냄 (마지막 질문도 공개 화면을 먼저 보여 주려고 자동으로 끝내지 않음)
export function NextQuestion({
  view,
  busy,
  act,
  queueStartBlock,
}: {
  view: PartyView;
  busy: boolean;
  act: Act;
  queueStartBlock: QueueStartBlock;
}) {
  const { t } = useI18n();
  const next = view.queue?.[0];
  return (
    <section className="next-up panel">
      <span className="next-up-label">{t("nextQuestion")}</span>
      <h2>{next ? next.title : t("noQuestionsLeft")}</h2>
      {next || queueStartBlock ? (
        <StartButton view={view} busy={busy} act={act} queueStartBlock={queueStartBlock} />
      ) : (
        <>
          <button
            className="button primary wide"
            disabled={busy}
            onClick={() => act({ action: "end" })}
          >
            {t("showFinalResults")}
          </button>
          <p className="field-note">{t("addMoreOrFinish")}</p>
        </>
      )}
      {!view.memberId && (
        <div className="next-up-join">
          <strong>{t("playAlong")}</strong>
          <HostJoinForm busy={busy} act={act} />
        </div>
      )}
    </section>
  );
}

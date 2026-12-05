"use client";
import { useEffect, useRef, useState } from "react";
import { Crown, Monitor, RotateCcw, Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { SiteHeader } from "@/components/layout";
import { FinalResults, RoundHistory } from "@/components/results";
import { PartyRoom } from "@/components/room/PartyRoom";
import { TvScreen } from "@/components/TvScreen";
import type { Act } from "@/hooks/usePartyRoom";
import type { MessageKey } from "@/lib/i18n";
import { applyAction, currentRound } from "@/lib/party/actions";
import {
  DEMO_ME,
  DEMO_STAGES,
  addSimulatedGuesses,
  addSimulatedVotes,
  demoAtStage,
  demoHost,
  type DemoStage,
} from "@/lib/party/demo";
import { GameError } from "@/lib/party/errors";
import type { Party } from "@/lib/party/types";
import { partyView, type Viewer } from "@/lib/party/view";
import { roomPath } from "@/lib/room-path";

type Screen = "host" | "player" | "tv";

const SCREENS: { id: Screen; label: MessageKey; Icon: typeof Crown }[] = [
  { id: "host", label: "demoHostPhone", Icon: Crown },
  { id: "player", label: "demoPlayerPhone", Icon: Smartphone },
  { id: "tv", label: "demoTv", Icon: Monitor },
];

const STAGE_LABELS: Record<DemoStage, MessageKey> = {
  lobby: "demoStageLobby",
  vote: "phaseVote",
  locked: "demoStageLocked",
  guess: "phaseGuess",
  reveal: "phaseReveal",
  finished: "demoStageFinished",
  history: "demoStageHistory",
};

const DEMO_CODE = "DEMO00";

function stageOf(party: Party, showingHistory: boolean): DemoStage {
  if (showingHistory) return "history";
  if (party.ended) return "finished";
  return currentRound(party)?.phase ?? "lobby";
}

// 가상 참가자와 브라우저 안에서 하는 체험 파티 (서버와 같은 applyAction 사용)
// /demo?view=tv&stage=reveal 처럼 화면·단계를 바로 열 수 있음
export default function Demo() {
  const { t, locale, errorText } = useI18n();
  const [party, setParty] = useState<Party>(() => demoAtStage("vote", locale));
  const [screen, setScreen] = useState<Screen>("player");
  const [showingHistory, setShowingHistory] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [expiresAt] = useState(() => Date.now() + 86_400_000);
  const builtLocale = useRef(locale);
  const stage = stageOf(party, showingHistory);

  function goTo(next: DemoStage) {
    setParty(demoAtStage(next, locale));
    setShowingHistory(next === "history");
    setError(null);
  }

  useEffect(() => {
    const params = new URL(location.href).searchParams;
    const view = params.get("view") as Screen | null;
    const start = params.get("stage") as DemoStage | null;
    /* eslint-disable react-hooks/set-state-in-effect -- the URL is only readable after mount */
    if (view && SCREENS.some((option) => option.id === view)) setScreen(view);
    if (start && DEMO_STAGES.includes(start)) goTo(start);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // 언어를 바꾸면 같은 단계로 다시 만들기 (처음 마운트 때는 X: URL 단계를 덮지 않게)
  useEffect(() => {
    if (builtLocale.current === locale) return;
    builtLocale.current = locale;
    setParty(demoAtStage(stage, locale));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the language changes
  }, [locale]);

  function change(mutate: (draft: Party) => void) {
    try {
      const draft = structuredClone(party);
      mutate(draft);
      setParty(draft);
      setError(null);
      return true;
    } catch (failure) {
      setError(failure);
      return false;
    }
  }

  const actor = screen === "player" ? ({ role: "member", memberId: DEMO_ME } as const) : demoHost;
  const viewer: Viewer = screen === "tv" ? { role: "screen", memberId: null } : actor;

  // 서버·다른 기기가 있어야 의미 있는 행동은 막음 (진행자 바꾸기도 화면 하나뿐이라)
  const act: Act = async (action) => {
    switch (action.action) {
      case "joinHost":
      case "issueRecovery":
      case "setPassword":
      case "handOverHost":
      case "proposeHost":
      case "approveHost":
      case "cancelHostElection":
        setError(new GameError("demoUnavailable"));
        return false;
      default:
        return change((draft) => applyAction(draft, actor, action));
    }
  };

  const view = partyView(party, viewer, { code: DEMO_CODE, expiresAt, includeHistory: true });
  const round = currentRound(party);
  const invite = typeof location === "undefined" ? "" : location.origin + roomPath(DEMO_CODE);

  let preview: React.ReactNode;
  if (screen === "tv") preview = <TvScreen view={view} invite={invite} error={null} />;
  else if (showingHistory)
    preview = <RoundHistory view={view} onBack={() => setShowingHistory(false)} />;
  else if (party.ended)
    preview = <FinalResults view={view} onShowHistory={() => setShowingHistory(true)} />;
  else
    preview = (
      <PartyRoom
        view={view}
        error={error}
        invite={invite}
        busy={false}
        act={act}
        onShowHistory={() => setShowingHistory(true)}
      />
    );

  return (
    <div className="demo-studio">
      <SiteHeader>
        <a className="button primary small" href="/?create=1">
          {t("createRealParty")}
        </a>
      </SiteHeader>
      <main>
        <div className="demo-intro">
          <h1>{t("demoTitle")}</h1>
          <p>{t("demoIntro")}</p>
        </div>

        <section className="demo-console" aria-label={t("demoControls")}>
          <div className="demo-row">
            <span className="demo-row-label">{t("demoScreen")}</span>
            <div className="segmented" role="group" aria-label={t("demoScreen")}>
              {SCREENS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  aria-pressed={screen === id}
                  className={screen === id ? "active" : ""}
                  onClick={() => setScreen(id)}
                >
                  <Icon size={16} />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <div className="demo-row">
            <span className="demo-row-label">{t("demoStage")}</span>
            <ol className="demo-stages">
              {DEMO_STAGES.map((id, index) => (
                <li key={id}>
                  <button
                    className={stage === id ? "active" : ""}
                    aria-current={stage === id ? "step" : undefined}
                    onClick={() => goTo(id)}
                  >
                    <span>{index + 1}</span>
                    {t(STAGE_LABELS[id])}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="demo-row">
            <span className="demo-row-label">{t("demoFriends")}</span>
            <div className="demo-actions">
              <button
                className="button secondary small"
                disabled={round?.phase !== "vote"}
                onClick={() => change((draft) => addSimulatedVotes(draft, locale, true))}
              >
                {t("demoSomeVote")}
              </button>
              <button
                className="button secondary small"
                disabled={round?.phase !== "vote"}
                onClick={() => change((draft) => addSimulatedVotes(draft, locale))}
              >
                {t("demoEveryoneVotes")}
              </button>
              <button
                className="button secondary small"
                disabled={round?.phase !== "guess"}
                onClick={() => change(addSimulatedGuesses)}
              >
                {t("demoEveryoneGuesses")}
              </button>
              <button className="button quiet small" onClick={() => goTo("vote")}>
                <RotateCcw size={14} />
                {t("demoRestart")}
              </button>
            </div>
          </div>
        </section>

        {!!error && (
          <p role="alert" className="error-banner">
            {errorText(error)}
          </p>
        )}

        <div className={`demo-preview demo-preview-${screen}`} key={screen}>
          {preview}
        </div>
      </main>
    </div>
  );
}

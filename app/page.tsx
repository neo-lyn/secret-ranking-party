"use client";
import { useEffect, useState } from "react";
import { CircleAlert, HelpCircle, Play, Users, X } from "lucide-react";
import { EntryDialog, type EntryDialogKind } from "@/components/EntryDialog";
import { DeleteParty } from "@/components/host/DeleteParty";
import { useI18n } from "@/components/i18n";
import { JoinForm } from "@/components/JoinForm";
import { Landing } from "@/components/Landing";
import { SiteFooter, SiteHeader } from "@/components/layout";
import { FinalResults, RoundHistory } from "@/components/results";
import { PartyRoom } from "@/components/room/PartyRoom";
import { RoomHeader } from "@/components/room/RoomHeader";
import { TvScreen } from "@/components/TvScreen";
import { isPartyGone, usePartyRoom, wasKicked } from "@/hooks/usePartyRoom";
import { roomPath } from "@/lib/room-path";
import { loadSavedParties } from "@/lib/saved-parties";

// 한 페이지에서 URL로 화면을 고름 (형식은 lib/room-path.ts)
type Route = {
  code: string;
  asHost: boolean;
  tv: boolean;
  tvKey: string;
  withHistory: boolean;
  openDialog: EntryDialogKind | null;
};

function readRoute(): Route {
  const params = new URL(location.href).searchParams;
  let dialog: EntryDialogKind | null = null;
  if (params.get("create") === "1") dialog = "create";
  else if (params.get("join") === "1") dialog = "join";
  return {
    code: (params.get("room") ?? "").toUpperCase(),
    asHost: params.get("host") === "1",
    tv: params.get("screen") === "tv",
    tvKey: params.get("key") ?? "",
    withHistory: params.get("results") === "1",
    openDialog: dialog,
  };
}

export default function Home() {
  // URL·localStorage는 브라우저에만 있어서 마운트 후 화면 결정
  const [route, setRoute] = useState<Route | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only state once
    setRoute(readRoute());
    const reload = () => location.reload();
    window.addEventListener("popstate", reload);
    return () => window.removeEventListener("popstate", reload);
  }, []);
  return route ? <App route={route} /> : null;
}

function App({ route }: { route: Route }) {
  const { t, errorText } = useI18n();
  const [showHistory, setShowHistory] = useState(route.withHistory);
  const room = usePartyRoom({ ...route, withHistory: showHistory });
  const [dialog, setDialog] = useState<EntryDialogKind | null>(route.openDialog);
  const [entrySubmitted, setEntrySubmitted] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [dismissedError, setDismissedError] = useState<unknown>(null);

  const invite = room.code ? location.origin + roomPath(room.code) : "";
  // 입장에 성공하면(room.code가 생기면) 창은 닫힘
  const openKind = room.code ? null : dialog;

  function toggleHistory(show: boolean) {
    setShowHistory(show);
    // 처음 주소의 host=1이 아니라 지금 쓰는 토큰 칸으로 (첫 화면에서 만들었거나 진행자가 바뀐 경우)
    history.pushState({}, "", roomPath(room.code, { asHost: room.asHost, results: show }));
  }

  if (route.tv) {
    // TV 조회(screen=tv)에는 손님 응답이 오지 않음
    const tvView = room.view?.role === "guest" ? null : room.view;
    return <TvScreen view={tvView} invite={invite} error={room.error} />;
  }

  function openDialog(kind: EntryDialogKind, from: HTMLElement) {
    setOpener(from);
    setDialog(kind);
  }

  const { view } = room;
  // 입장 화면의 오류는 폼 아래에 (폰에서 위 배너는 화면 밖)
  const errorNearForm = view?.role === "guest";
  // 닫은 오류는 같은 오류 객체인 동안만 숨김 (새 오류는 다시 보임)
  const showBanner =
    !!room.code &&
    !!room.error &&
    room.error !== dismissedError &&
    !errorNearForm &&
    !wasKicked(room.error);
  let main: React.ReactNode;
  if (!room.code) {
    main = (
      <Landing
        savedParties={loadSavedParties()}
        onCreate={(from) => openDialog("create", from)}
        onJoin={(from) => openDialog("join", from)}
      />
    );
  } else if (room.loading) {
    main = (
      <main className="room-main">
        <div className="empty-state">
          <span className="loading-orbit" />
          <h1>{t("loadingParty")}</h1>
        </div>
      </main>
    );
  } else if (wasKicked(room.error)) {
    // 보던 화면이 남아 있어도 안내만 (폴링은 멈춤)
    main = (
      <main className="room-main">
        <div className="empty-state">
          <h1>{t("kickedTitle")}</h1>
          <p>{t("kickedHelp")}</p>
          <a className="button primary" href="/">
            {t("backToStart")}
          </a>
        </div>
      </main>
    );
  } else if (room.deleted) {
    main = (
      <main className="room-main">
        <div className="empty-state" role="status">
          <h1>{t("deleteDone")}</h1>
          <a className="button primary" href="/">
            {t("backToStart")}
          </a>
        </div>
      </main>
    );
  } else if (!view && isPartyGone(room.error)) {
    main = (
      <main className="room-main">
        <div className="empty-state">
          <h1>{t("partyNotFoundTitle")}</h1>
          <p>{t("partyNotFoundHelp")}</p>
          <a className="button primary" href="/">
            {t("backToStart")}
          </a>
        </div>
      </main>
    );
  } else if (!view) {
    // 연결 오류: 위 오류 배너의 '다시 불러오기'로
    main = (
      <main className="room-main">
        <div className="empty-state">
          <h1>{t("connectionProblemTitle")}</h1>
        </div>
      </main>
    );
  } else if (view.role === "guest") {
    main = (
      <main className="room-main">
        {!view.ended && (
          <RoomHeader
            view={view}
            invite={invite}
            personalCode={room.personalCode}
            busy={room.busy}
            onIssueCode={() => room.send({ action: "issueRecovery" })}
          />
        )}
        <section className="join-room">
          <div className="join-illustration">
            <Users size={40} />
          </div>
          {view.ended ? <h1>{view.name}</h1> : <h2>{t("joinPartyTitle", { name: view.name })}</h2>}
          <p>{view.ended ? t("endedPartyGuest") : t("joinPartyHelp")}</p>
          <JoinForm
            partyCode={room.code}
            resumeOnly={view.ended}
            needsPassword={view.needsPassword}
            error={room.error}
            busy={room.busy}
            send={room.send}
          />
          {!!room.error && (
            <p className="inline-error" role="alert">
              {errorText(room.error)}
            </p>
          )}
          {view.ended ? (
            <a className="quiet-link" href="/">
              {t("backToStart")}
            </a>
          ) : (
            <>
              <p className="muted small">{t("joinWaitNote", { count: view.memberCount })}</p>
              {room.asHost && <p className="small">{t("hostAccessMissing")}</p>}
            </>
          )}
        </section>
      </main>
    );
  } else {
    let content: React.ReactNode;
    if (showHistory) {
      content = <RoundHistory view={view} onBack={() => toggleHistory(false)} />;
    } else if (view.ended) {
      content = <FinalResults view={view} onShowHistory={() => toggleHistory(true)} />;
    } else {
      content = (
        <PartyRoom
          view={view}
          error={room.error}
          invite={invite}
          busy={room.busy}
          act={room.act}
          onShowHistory={() => toggleHistory(true)}
        />
      );
    }
    main = (
      <main className="room-main">
        <RoomHeader
          view={view}
          invite={invite}
          personalCode={room.personalCode}
          busy={room.busy}
          onIssueCode={() => room.send({ action: "issueRecovery" })}
        />
        {content}
        {view.role === "host" && !showHistory && (
          <DeleteParty
            name={view.name}
            busy={room.busy}
            error={room.error}
            onDelete={() => room.send({ action: "deleteParty" })}
          />
        )}
      </main>
    );
  }

  return (
    <div className="app-shell">
      <SiteHeader isLanding={!room.code}>
        {room.code ? (
          <a className="quiet-link" href="/">
            {t("leave")}
          </a>
        ) : (
          <>
            <button
              className="quiet-link"
              onClick={(event) => openDialog("help", event.currentTarget)}
            >
              <HelpCircle size={17} />
              {t("howToPlay")}
            </button>
            <a className="quiet-link" href="/demo">
              <Play size={15} />
              {t("tryDemo")}
            </a>
          </>
        )}
      </SiteHeader>

      {/* 강퇴는 가운데 안내, 입장 오류는 폼 아래에 보여 주므로 배너는 생략 */}
      {showBanner && (
        <div className="error-banner" role="alert">
          <CircleAlert size={18} aria-hidden />
          <span className="error-banner-text">{errorText(room.error)}</span>
          <button onClick={room.refresh} className="quiet-link">
            {t("reload")}
          </button>
          <button
            className="error-banner-close"
            aria-label={t("close")}
            onClick={() => setDismissedError(room.error)}
          >
            <X size={17} />
          </button>
        </div>
      )}

      {main}
      <SiteFooter />

      <EntryDialog
        kind={openKind}
        opener={opener}
        busy={room.busy}
        error={entrySubmitted ? room.error : null}
        send={(action) => {
          setEntrySubmitted(true);
          return room.send(action);
        }}
        onClose={() => {
          setEntrySubmitted(false);
          setDialog(null);
        }}
      />
    </div>
  );
}

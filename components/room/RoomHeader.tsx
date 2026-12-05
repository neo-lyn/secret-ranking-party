"use client";
import { useState } from "react";
import { Crown, Share2, Users } from "lucide-react";
import type { RoomView } from "@/lib/party/view";
import { useI18n } from "../i18n";
import { CopyButton, QrCode } from "../ui";
import { PersonalCodeDialog } from "./PersonalCodeDialog";

// 파티 이름, 내 역할, 초대 코드 (누르면 QR·링크 패널), 개인 코드 (손님 제외)
export function RoomHeader({
  view,
  invite,
  personalCode,
  busy,
  onIssueCode,
}: {
  view: RoomView;
  invite: string;
  personalCode: string;
  busy: boolean;
  onIssueCode: () => void;
}) {
  const { t } = useI18n();
  const [sharing, setSharing] = useState(false);
  const isHost = view.role === "host";
  let role = t("roleInvited");
  if (isHost) role = view.memberId ? t("roleHostAndPlayer") : t("roleHost");
  else if (view.role === "member") role = t("rolePlayer");
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <>
      <div className="room-heading">
        <div>
          <span className={`role-label ${isHost ? "host" : ""}`}>
            {isHost ? <Crown size={14} /> : <Users size={14} />}
            {role}
          </span>
          <h1>{view.name}</h1>
        </div>
        <div className="room-codes">
          <button
            className="room-code"
            onClick={() => setSharing(!sharing)}
            aria-expanded={sharing}
          >
            <span>{t("inviteCode")}</span>
            <strong>{view.code}</strong>
            <Share2 size={16} />
          </button>
          {view.role !== "guest" && (
            <PersonalCodeDialog
              personalCode={personalCode}
              isHost={isHost}
              busy={busy}
              onIssue={onIssueCode}
            />
          )}
        </div>
      </div>
      {sharing && (
        <div className="share-panel">
          <QrCode value={invite} label={t("inviteQr")} />
          <div className="share-panel-body">
            <strong>{t("shareTitle")}</strong>
            <p>{t("shareHelp")}</p>
            <input
              aria-label={t("inviteLink")}
              readOnly
              value={invite}
              onFocus={(event) => event.target.select()}
            />
            <div className="share-buttons">
              <CopyButton text={invite} label={t("copyLink")} />
              {canShare && (
                <button
                  className="button secondary small"
                  onClick={() =>
                    navigator
                      .share({ title: view.name, text: t("shareMessage"), url: invite })
                      .catch(() => {})
                  }
                >
                  <Share2 size={15} />
                  {t("share")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

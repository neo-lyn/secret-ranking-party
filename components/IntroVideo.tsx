"use client";
import { Play, X } from "lucide-react";
import { Dialog } from "radix-ui";
import englishVideo from "@/docs/screenshots/en/promo-en.mp4?url";
import englishThumbnail from "@/docs/screenshots/en/tv-reveal.png?url";
import koreanVideo from "@/docs/screenshots/ko/promo-ko.mp4?url";
import koreanThumbnail from "@/docs/screenshots/ko/tv-reveal.png?url";
import { useI18n } from "./i18n";

const intro = {
  ko: { video: koreanVideo, thumbnail: koreanThumbnail },
  en: { video: englishVideo, thumbnail: englishThumbnail },
};

export function IntroVideo() {
  const { t, locale } = useI18n();
  const { video, thumbnail } = intro[locale];

  return (
    <Dialog.Root>
      <Dialog.Trigger className="intro-video-button">
        <span className="intro-video-thumbnail" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- Vite serves the thumbnail as a static asset. */}
          <img src={thumbnail} alt="" width={96} height={54} />
          <Play size={21} fill="currentColor" />
        </span>
        {t("watchIntroVideo")}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop">
          <Dialog.Content className="modal intro-video-modal" aria-describedby={undefined}>
            <Dialog.Title asChild>
              <h2>{t("introVideo")}</h2>
            </Dialog.Title>
            <Dialog.Close className="close" aria-label={t("close")}>
              <X size={21} aria-hidden="true" />
            </Dialog.Close>
            <video src={video} aria-label={t("introVideo")} controls autoPlay muted playsInline />
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

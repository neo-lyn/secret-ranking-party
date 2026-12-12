"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import englishPoster from "@/docs/screenshots/en/promo-poster.jpg?url";
import englishVideo from "@/docs/screenshots/en/promo-en.mp4?url";
import koreanPoster from "@/docs/screenshots/ko/promo-poster.jpg?url";
import koreanVideo from "@/docs/screenshots/ko/promo-ko.mp4?url";
import { useI18n } from "./i18n";

const intro = {
  ko: { video: koreanVideo, poster: koreanPoster },
  en: { video: englishVideo, poster: englishPoster },
};

export function HeroVideo() {
  const { t, locale } = useI18n();
  const { video, poster } = intro[locale];
  const player = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  function play(element: HTMLVideoElement) {
    // 자동 재생이 차단되거나 재생 도중 멈춘 경우 실제 상태를 따른다.
    void element.play().catch(() => setPlaying(!element.paused));
  }

  useEffect(() => {
    const element = player.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!motion.matches) play(element);

    // 설정을 꺼도 사용자가 멈춘 영상을 다시 틀지 않는다.
    const onMotionChange = () => {
      if (motion.matches) element.pause();
    };
    motion.addEventListener("change", onMotionChange);
    return () => motion.removeEventListener("change", onMotionChange);
  }, []);

  function toggle() {
    const element = player.current;
    if (!element) return;
    if (element.error) element.load();
    if (element.paused) play(element);
    else element.pause();
  }

  return (
    <figure className="hero-video">
      <video
        ref={player}
        src={video}
        poster={poster}
        aria-label={t("introVideo")}
        preload="none"
        muted
        loop
        playsInline
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setPlaying(false)}
      />
      <button
        type="button"
        className="hero-video-toggle"
        onClick={toggle}
        aria-label={playing ? t("pauseVideo") : t("playVideo")}
      >
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
    </figure>
  );
}

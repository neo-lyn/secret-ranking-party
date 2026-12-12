"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Info } from "lucide-react";
import { Popover } from "radix-ui";
import qrcode from "qrcode-generator";
import { LOCALE_NAMES, LOCALES } from "@/lib/i18n";
import { useI18n } from "./i18n";

// 시상대 로고 (public/favicon.svg와 같은 모양)
function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1.5" y="15" width="9.5" height="15.5" rx="2.5" fill="var(--yellow)" />
      <rect x="11.25" y="9" width="9.5" height="21.5" rx="2.5" fill="var(--blue)" />
      <rect x="21" y="20" width="9.5" height="10.5" rx="2.5" fill="var(--pink)" />
      <circle cx="16" cy="4.6" r="3.1" fill="var(--ink)" />
    </svg>
  );
}

export function Logo() {
  const { t } = useI18n();
  return (
    <span className="brand">
      <BrandMark />
      {t("appName")}
    </span>
  );
}

// 대기 화면용 빈 시상대
export function PodiumArt() {
  const steps = [
    { place: "2", x: 6, top: 44, fill: "var(--yellow)", text: "var(--ink)" },
    { place: "1", x: 43, top: 26, fill: "var(--blue)", text: "#fff" },
    { place: "3", x: 80, top: 58, fill: "var(--pink)", text: "var(--ink)" },
  ];
  return (
    <svg className="podium-art" viewBox="0 0 120 92" aria-hidden="true">
      {steps.map((step) => (
        <g key={step.place}>
          <circle
            cx={step.x + 17}
            cy={step.top - 13}
            r="9"
            fill="#fff"
            stroke="var(--line-strong)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <text x={step.x + 17} y={step.top - 9} textAnchor="middle" className="podium-q">
            ?
          </text>
          <rect x={step.x} y={step.top} width="34" height={92 - step.top} rx="6" fill={step.fill} />
          <text
            x={step.x + 17}
            y={step.top + 17}
            textAnchor="middle"
            fill={step.text}
            className="podium-n"
          >
            {step.place}
          </text>
        </g>
      ))}
    </svg>
  );
}

// 이름 첫 글자 배지. 순서대로 색이 돌아 옆끼리 다름
export function Avatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <span className={`face face-${index % 5}`} aria-hidden="true">
      {/* 이모지가 반으로 잘리지 않게 글자 단위로 */}
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

export function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let squares = "";
    for (let row = 0; row < count; row++)
      for (let col = 0; col < count; col++)
        if (qr.isDark(row, col)) squares += `M${col} ${row}h1v1h-1z`;
    return { path: squares, size: count };
  }, [value]);
  return (
    <svg
      className="qr-code"
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="currentColor" />
    </svg>
  );
}

// 복사 후 잠깐 '복사했어요' 표시. 막히면 직접 복사 안내
export function CopyButton({
  text,
  label,
  className = "button secondary small",
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 2500);
  }
  return (
    <button type="button" className={className} onClick={copy} aria-live="polite">
      {status === "copied" ? <Check size={15} /> : <Copy size={15} />}
      {{ idle: label, copied: t("copied"), failed: t("copyManually") }[status]}
    </button>
  );
}

export function LanguageSwitch() {
  const { t, locale, setLocale } = useI18n();
  return (
    <div className="language-switch" role="group" aria-label={t("language")}>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={locale === option}
          onClick={() => setLocale(option)}
        >
          {LOCALE_NAMES[option]}
        </button>
      ))}
    </div>
  );
}

// 의도 설명(ⓘ). 클릭 또는 키보드로 열고 닫음
export function InfoTip({ text, label }: { text: string; label: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger type="button" className="info-tip" aria-label={label}>
        <Info size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="info-tip-content"
          side="top"
          align="center"
          sideOffset={6}
          collisionPadding={16}
        >
          {text}
          <Popover.Arrow className="info-tip-arrow" width={12} height={6} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const SCROLL_SPEED = 22; // 초당 픽셀
const SCROLL_PAUSE = 3000; // 위·아래 끝에서 멈추는 시간 (ms)

// TV용 목록 상자. 아무도 스크롤하지 않는 화면이라 넘치면 천천히 위아래로 흘러감
export function AutoScroll({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let pauseUntil = 0;
    let direction = 1;
    let position = 0;
    const step = (now: number) => {
      const max = box.scrollHeight - box.clientHeight;
      box.classList.toggle("is-overflowing", max > 2);
      position = Math.min(position, Math.max(max, 0));
      if (max > 2 && now >= pauseUntil) {
        position += (direction * SCROLL_SPEED * (now - last)) / 1000;
        if (position >= max || position <= 0) {
          position = Math.min(Math.max(position, 0), max);
          direction = -direction;
          pauseUntil = now + SCROLL_PAUSE;
        }
        box.scrollTop = position;
      }
      last = now;
      frame = requestAnimationFrame(step);
    };
    const applyMotion = () => {
      cancelAnimationFrame(frame);
      // 움직임 줄이기 설정이면 손으로 스크롤
      if (motion.matches) {
        box.style.overflowY = "auto";
        box.classList.remove("is-overflowing");
        return;
      }
      box.style.overflowY = "";
      position = box.scrollTop;
      last = performance.now();
      pauseUntil = last + SCROLL_PAUSE;
      frame = requestAnimationFrame(step);
    };
    applyMotion();
    motion.addEventListener("change", applyMotion);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", applyMotion);
    };
  }, []);

  return (
    <div ref={ref} className={`auto-scroll ${className ?? ""}`}>
      {children}
    </div>
  );
}

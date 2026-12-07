"use client";

import { useEffect, useRef } from "react";
import { LoadingTips } from "@/components/ui/loading-tips";

/** 손글씨 줄 길이(%). 마지막 줄이 짧아야 평가지처럼 보인다 */
const LINES = [92, 78, 86, 54];

/**
 * 면접이 끝나고 보고서가 나올 때까지 면접장을 흐리게 덮는 대기 화면.
 * 평가지에 줄이 써지고 빨간 펜이 동그라미를 치는 동작이 반복돼 멈춘 화면처럼 보이지 않게 한다.
 */
export function GradingOverlay() {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus(), []);

  // 블러는 Tailwind 유틸리티로 준다. globals.css에 쓰면 빌드가 -webkit- 접두어만 남겨 Chrome에서 꺼진다
  return (
    <div className="grading-backdrop fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4 backdrop-blur-xl backdrop-saturate-125">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="grading-title"
        aria-describedby="grading-desc"
        aria-busy="true"
        className="rise w-full max-w-[420px] rounded-[var(--radius-lg)] bg-white px-6 pb-6 pt-8 text-center shadow-[var(--shadow-float)] sm:px-8"
      >
        <figure aria-hidden className="grading-paper mx-auto w-[184px] rounded-[6px] bg-paper px-5 pb-5 pt-4 shadow-[var(--shadow-paper)]">
          <div className="flex items-baseline justify-between border-b border-hairline/70 pb-2">
            <span className="h-[7px] w-14 rounded-full bg-ink/15" />
            <span className="font-pen text-[20px] leading-none text-pen-ink">평가</span>
          </div>
          <div className="relative mt-3 space-y-2.5">
            {LINES.map((w, i) => (
              <span
                key={i}
                className="grading-line block h-[6px] rounded-full bg-ink/20"
                style={{ width: `${w}%`, ["--i" as string]: i }}
              />
            ))}
            <svg className="pointer-events-none absolute -left-2 top-[11px] h-[26px] w-[112%]" viewBox="0 0 100 30" preserveAspectRatio="none">
              <path
                d="M4 15 C 8 2, 92 0, 96 13 C 99 26, 10 30, 3 17"
                fill="none"
                stroke="var(--pen)"
                strokeWidth="1.4"
                strokeLinecap="round"
                pathLength={400}
                className="grading-circle"
              />
            </svg>
          </div>
        </figure>

        <h2 ref={titleRef} id="grading-title" tabIndex={-1} className="step-title mt-7 text-[24px]">
          고생하셨어요!
        </h2>
        <p id="grading-desc" className="mt-2 text-[15px] leading-relaxed text-ink-2">
          면접관들이 평가지를 작성하고 있어요.
          <br />
          조금만 기다려 주세요.
        </p>

        <LoadingTips className="mt-6" intervalMs={4200} />
      </section>
    </div>
  );
}

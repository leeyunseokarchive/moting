"use client";

import { useEffect, useState } from "react";
import { Lightbulb } from "@phosphor-icons/react";

const LOADING_TIPS = [
  "첫 문장에 결론을 먼저 말하면(두괄식) 면접관이 핵심을 놓치지 않습니다.",
  "자소서에 적은 수치(예: 응답속도 50% 개선)는 측정 도구와 환경을 함께 답할 준비를 해두세요.",
  "다대일 면접에서는 질문한 면접관을 주로 보되, 마무리할 때 다른 면접관에게도 시선을 나눠주세요.",
  "압박 질문은 공격이 아니라 논리적 근거를 확인하려는 신호입니다. 짧고 침착하게 사실부터 답하세요.",
  "'열심히', '최대한' 같은 모호한 부사 대신 본인이 직접 수행한 행동과 결과 수치를 말씀해 보세요.",
  "모르는 개념이 나오면 아는 척하기보다, 아는 범위까지 솔직히 말하고 유사한 해결 경험을 덧붙이세요.",
  "1분 자기소개는 이력서 요약이 아니라 '이번 직무에서 가장 먼저 꺼내고 싶은 무기 1가지'에 집중하세요.",
];

/** 기다리는 동안 실전 면접 팁을 번갈아 보여 준다. 면접장 구성과 평가지 작성 대기 화면이 함께 쓴다. */
export function LoadingTips({ className = "", intervalMs = 3200 }: { className?: string; intervalMs?: number }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % LOADING_TIPS.length), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);

  return (
    <div className={`rounded-[var(--radius-md)] bg-canvas p-4 text-left ${className}`}>
      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-accent-press">
        <Lightbulb size={15} weight="fill" />
        <span className="tabular">
          실전 면접 팁 ({idx + 1}/{LOADING_TIPS.length})
        </span>
      </div>
      <p key={idx} className="rise mt-1 min-h-[3lh] text-[14px] leading-relaxed text-ink">
        {LOADING_TIPS[idx]}
      </p>
    </div>
  );
}

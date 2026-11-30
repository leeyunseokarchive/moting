"use client";

import { ArrowRight, SlidersHorizontal } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { resolvePortrait } from "@/lib/interviewers";
import type { PublicSession } from "@/client/api";

const PRESSURE_LABEL = ["", "온화한", "부드러운", "보통", "날카로운", "집요한"];

/** 요약 우선 시작 화면: 한눈에 확인하고 바로 입장, 세부 설정은 요청 시에만 펼친다. */
export function SetupSummary({
  session,
  planCount,
  saving,
  detailsOpen,
  onStart,
  onEdit,
}: {
  session: PublicSession;
  planCount: number;
  saving: boolean;
  detailsOpen: boolean;
  onStart: () => void;
  onEdit: () => void;
}) {
  // 세부 설정에서 고친 값(profile)을 보여 준다
  const { match, profile } = session;
  const stats = [
    { label: "예상 시간", value: `${profile.durationMin}분` },
    { label: "압박 강도", value: PRESSURE_LABEL[profile.pressure] ?? "보통", sub: `${profile.pressure} / 5` },
    { label: "준비된 질문", value: `${planCount}개` },
  ];
  const step = (n: number) => ({ animationDelay: `${n * 70}ms` });

  return (
    <section aria-labelledby="summary-title" className="rounded-[var(--radius-lg)] bg-white px-6 py-10 ring-1 ring-hairline sm:px-12 sm:py-14">
      <p className="rise text-[14px] font-medium text-accent" style={step(0)}>
        {profile.stage}
      </p>
      <h1 id="summary-title" className="rise mt-1 text-[30px] sm:text-[40px]" style={step(1)}>
        {[profile.company, profile.job].filter(Boolean).join(" · ")}
      </h1>
      {match.summary && (
        <p className="rise mt-3 max-w-xl text-[16px] text-ink-2" style={step(2)}>
          {match.summary}
        </p>
      )}

      <ul className="mt-10 flex flex-wrap gap-x-10 gap-y-6" aria-label="면접관">
        {profile.interviewers.map((iv, i) => (
          <li key={iv.id} className="rise flex items-center gap-3.5" style={step(3 + i)}>
            <img src={resolvePortrait(iv)} alt="" width={64} height={64} className="size-16 rounded-full object-cover ring-2 ring-white" />
            <div className="min-w-0">
              <p className="text-[17px] font-semibold text-ink">{iv.name.split(/\s+/)[0]}</p>
              <p className="text-[14px] text-ink-2">{iv.role}</p>
            </div>
          </li>
        ))}
      </ul>

      <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-hairline/70 pt-8">
        {stats.map((s, i) => (
          <div key={s.label} className="rise" style={step(6 + i)}>
            <dt className="text-[13px] text-ink-2">{s.label}</dt>
            <dd className="tabular mt-1 text-[20px] font-semibold text-ink sm:text-[24px]">{s.value}</dd>
            {s.sub && <dd className="tabular text-[13px] text-ink-2">{s.sub}</dd>}
          </div>
        ))}
      </dl>

      <div className="rise mt-10 flex flex-wrap items-center gap-3" style={step(9)}>
        <Button size="lg" onClick={onStart} loading={saving}>
          면접 시작
          <ArrowRight size={18} />
        </Button>
        <Button type="button" size="lg" variant="secondary" onClick={onEdit} aria-expanded={detailsOpen} aria-controls="setup-details">
          <SlidersHorizontal size={18} />
          {detailsOpen ? "세부 설정 접기" : "세부 설정"}
        </Button>
      </div>
    </section>
  );
}

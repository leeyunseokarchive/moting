"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Sparkle } from "@phosphor-icons/react";
import { TopBar } from "@/components/ui/top-bar";
import { Button, Spinner } from "@/components/ui/button";
import { Card, Notice } from "@/components/ui/controls";
import { LoadingTips } from "@/components/ui/loading-tips";
import { createSession, type CreateStep } from "@/client/api";
import type { JobCategoryId } from "@/lib/jobs";
import { CUSTOM, CompanyStep, JobStep, MaterialStep, StartStep, blank, filled, type CustomCompany, type DocInput, type Route } from "./steps";

const SAMPLE_POSTING = `[네이버] 2026 신입 백엔드 개발자 공개채용 (검색·추천 플랫폼)
- 담당업무: 대규모 검색 트래픽을 처리하는 API 서버 설계·개발, 캐시 계층 최적화, 장애 대응 자동화
- 자격요건: Java/Kotlin 또는 Go 기반 서버 개발 경험, RDBMS 및 Redis 이해, 컴퓨터공학 기초(네트워크·OS·자료구조)
- 우대사항: 대규모 트래픽 부하 테스트 경험, 분산 트랜잭션·메시지 큐(Kafka) 활용 경험
- 전형절차: 서류전형 → 코딩테스트 → 1차 기술면접(실무진 다대일, 45분) → 2차 임원면접`;

const SAMPLE_COVER = `1. 지원동기 및 입사 후 포부
하루 수천만 건의 질의를 흔들림 없이 처리하는 네이버 검색 플랫폼에서 지연 시간 1ms를 줄이는 엔지니어가 되고 싶습니다. 학부 캡스톤에서 캠퍼스 식권 예약 서비스를 운영하며 점심시간 12시 정각에 몰리는 초당 600건의 요청을 다뤄본 경험이 있습니다.

2. 본인이 주도적으로 해결한 가장 어려운 기술적 문제
식권 예약 오픈 직후 DB 커넥션 풀이 고갈되어 응답 시간이 4.2초까지 치솟고 중복 예약이 발생했습니다. 원인을 분석해 보니 재고 차감 쿼리가 비관적 락으로 직렬화되어 있었습니다. 이를 Redis Lua 스크립트 기반 원자적 차감과 Kafka 비동기 영속화 구조로 전환해 평균 응답 시간을 180ms로 단축하고 중복 예약을 0건으로 줄였습니다.

3. 협업 과정에서의 갈등 해결 경험
프론트엔드 팀원과 실시간 잔여 수량 표시 방식을 두고 폴링과 SSE 중 의견이 갈렸습니다. 각 방식의 서버 부하를 k6로 측정한 수치를 공유해 트래픽 대비 구현 복잡도가 낮은 3초 캐시 폴링으로 합의했습니다.`;

const SAMPLE_RESUME = `이름: 김지원
학력: 한국대학교 컴퓨터공학과 졸업예정 (학점 3.9/4.5)
기술스택: Kotlin, Java 21, Spring Boot, MySQL, Redis, Kafka, Docker, k6
프로젝트:
1) 캠퍼스 식권 예약 시스템 (백엔드 리드, 2025.03~2025.11)
   - 동시 접속 1,500명 환경에서 Redis Lua 스크립트로 재고 정합성 확보 (p95 4.2s -> 180ms)
   - HikariCP 커넥션 풀 및 슬로우 쿼리 인덱스 튜닝
2) 오픈소스 분산 스케줄러 컨트리뷰션 (2025.07~2025.09)
   - 타임아웃 재시도 시 지수 백오프 누락 버그 수정 PR 머지`;

const SAMPLE_GUIDE = `[네이버 채용팀] 1차 기술면접 안내
안녕하세요, 김지원 님. 서류 및 코딩테스트 합격을 축하드립니다.
- 전형: 1차 실무 기술면접 (다대일 면접, 면접관 3명 참석 예정)
- 소요시간: 약 40분
- 안내사항: 제출하신 이력서 및 자기소개서 기반의 깊이 있는 기술 검증과 CS 기초 질문이 진행됩니다.`;

const STEP_LABELS: Record<CreateStep, string> = {
  upload: "넣은 자료를 서버로 보내고 있습니다",
  parse: "공고와 자료에서 핵심 사실과 수치를 추출하고 있습니다",
  match: "기업·직무 면접 후기 데이터베이스에서 가장 가까운 면접장을 찾고 있습니다",
  setup: "면접관 역할 분담과 질문 설계도를 조립하고 있습니다",
};

type Step = "start" | "job" | "company" | "material" | "build";

/** 이동 방향(애니메이션)을 정하는 전체 순서 */
const ORDER: Step[] = ["start", "job", "company", "material", "build"];
/** 공고가 있으면 회사·직무를 공고에서 읽으므로 고르는 단계를 건너뛴다 */
const PATHS: Record<Route, Step[]> = { posting: ["start", "material"], pick: ["start", "job", "company", "material"] };

const STEPS: Record<Exclude<Step, "build">, { name: string; title: string; lead: string }> = {
  start: {
    name: "시작",
    title: "채용공고가 있나요?",
    lead: "공고가 있으면 회사와 직무, 자격요건을 공고에서 읽어 바로 면접장을 꾸립니다. 없으면 직무와 회사를 골라 주세요.",
  },
  job: { name: "직무", title: "어떤 직무로 면접을 볼까요?", lead: "직무마다 평가하는 역량이 다릅니다. 고른 직무의 핵심 역량으로 질문을 설계합니다." },
  company: { name: "기업", title: "어느 회사 면접을 준비하나요?", lead: "면접 후기가 쌓인 회사는 실제 질문 흐름에 맞춰 면접장을 꾸립니다." },
  material: {
    name: "자료",
    title: "나를 보여 줄 자료를 넣어 주세요",
    lead: "자소서, 이력서, 경력기술서, 포트폴리오, 면접 안내 메일, 면접 후기 무엇이든 괜찮습니다. 내용을 읽고 알아서 구분합니다.",
  },
};

const CREATE_STEPS: CreateStep[] = ["upload", "parse", "match", "setup"];

export default function NewSessionPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [route, setRoute] = useState<Route | null>(null);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");

  const [category, setCategory] = useState<JobCategoryId | null>(null);
  const [jobDetail, setJobDetail] = useState("");
  const [pick, setPick] = useState("");
  const [custom, setCustom] = useState<CustomCompany>({ name: "", industry: "", size: "" });
  const [posting, setPosting] = useState<DocInput>(blank("url"));
  const [files, setFiles] = useState<File[]>([]);
  const [materialText, setMaterialText] = useState("");

  const [progress, setProgress] = useState<CreateStep>("upload");
  const [matchDetail, setMatchDetail] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // 단계가 바뀌면 새 제목으로 포커스를 옮겨 화면 읽기 프로그램과 키보드 사용자가 위치를 잃지 않게 한다
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  function go(to: Step) {
    moved.current = true;
    setDir(ORDER.indexOf(to) > ORDER.indexOf(step) ? "fwd" : "back");
    setStep(to);
  }

  function chooseCategory(id: JobCategoryId) {
    // 다른 직무로 바꾸면 그 직무 목록에 없을 수 있는 회사 선택은 비운다
    if (id !== category && pick !== CUSTOM) setPick("");
    setCategory(id);
  }

  const path = PATHS[route ?? "pick"];
  const at = path.indexOf(step);
  const canNext =
    step === "start" ? route === "pick" || (route === "posting" && filled(posting)) : step === "job" ? Boolean(category) : pick !== "" && (pick !== CUSTOM || Boolean(custom.name.trim()));
  const hasMaterial = files.length > 0 || Boolean(materialText.trim());

  function fillSample() {
    setRoute("posting");
    setPosting({ ...blank("text"), text: SAMPLE_POSTING });
    setMaterialText([SAMPLE_COVER, SAMPLE_RESUME, SAMPLE_GUIDE].join("\n\n"));
    setError(null);
    go("material");
  }

  async function submit(withMaterial: boolean) {
    const byPosting = route === "posting";
    if ((!byPosting && !category) || step === "build") return;
    setError(null);
    setProgress("upload");
    setMatchDetail(undefined);
    go("build");
    const isCustom = pick === CUSTOM;
    const postingValue = posting.mode === "file" ? posting.file : posting.mode === "url" ? posting.url : posting.text;
    try {
      const id = await createSession(
        {
          ...(byPosting
            ? { posting: postingValue && filled(posting) ? { mode: posting.mode, value: postingValue } : undefined }
            : {
                jobCategory: category!,
                jobDetail,
                company: isCustom ? custom.name : pick,
                industry: isCustom ? custom.industry : undefined,
                companyType: isCustom ? custom.size : undefined,
              }),
          materialText: withMaterial ? materialText : undefined,
          materialFiles: withMaterial ? files : undefined,
        },
        (s, detail) => {
          setProgress(s);
          if (detail) setMatchDetail(detail);
        },
      );
      router.push(`/setup/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "면접장을 만드는 중 문제가 발생했습니다");
      go("material");
    }
  }

  const activeIdx = CREATE_STEPS.indexOf(progress);
  const meta = step === "build" ? null : STEPS[step];
  // 마지막 칸(면접장 확인)은 /setup 화면이다
  const total = path.length + 1;
  const shownAt = step === "build" ? path.length : at + 1;

  return (
    // 드롭 영역을 벗어나 놓아도 브라우저가 파일을 열어 입력을 날리지 않게 막는다
    <div className="min-h-dvh overflow-x-clip bg-canvas" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <TopBar
        center={
          <span className="tabular text-[14px] font-medium text-ink-2">
            {meta ? `${shownAt} / ${total} · ${meta.name}` : "면접장 구성 중"}
          </span>
        }
      >
        {step !== "build" && (
          <Button type="button" variant="secondary" onClick={fillSample}>
            <Sparkle size={16} weight="fill" className="text-accent" />
            예시로 채우기
          </Button>
        )}
      </TopBar>

      <main id="main" className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <div
          role="progressbar"
          aria-label="입력 단계"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={shownAt}
          className="flex items-center gap-3"
        >
          <div className="flex flex-1 gap-1.5">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className="step-bar h-1 flex-1 overflow-hidden rounded-full bg-fill" data-on={i < shownAt}>
                <i />
              </span>
            ))}
          </div>
          <span className="tabular text-[13px] font-medium text-ink-2 sm:hidden">
            {shownAt} / {total}
          </span>
        </div>

        <div key={step} data-dir={dir} className="step-in mt-8 sm:mt-10">
          <h1 ref={headingRef} tabIndex={-1} className="step-title text-[28px] sm:text-[34px]">
            {meta ? meta.title : "면접장을 만들고 있어요"}
          </h1>
          <p className="mt-2 max-w-2xl text-[16px] text-ink-2">
            {meta ? meta.lead : "넣은 내용과 면접 후기를 대조해 면접관과 질문을 고르는 중입니다. 30초 안팎 걸립니다."}
          </p>

          <div className="mt-8">
            {step === "start" && (
              <StartStep
                route={route}
                onRoute={setRoute}
                posting={posting}
                onPosting={(patch) => setPosting((prev) => ({ ...prev, ...patch }))}
              />
            )}
            {step === "job" && (
              <JobStep category={category} onCategory={chooseCategory} />
            )}
            {step === "company" && category && (
              <CompanyStep
                category={category}
                pick={pick}
                onPick={setPick}
                custom={custom}
                onCustom={(patch) => setCustom((prev) => ({ ...prev, ...patch }))}
                detail={jobDetail}
                onDetail={setJobDetail}
              />
            )}
            {step === "material" && (
              <div className="space-y-4">
                <MaterialStep files={files} onFiles={setFiles} text={materialText} onText={setMaterialText} />
                {error && <Notice tone="error">{error}</Notice>}
              </div>
            )}
            {step === "build" && (
              <Card className="space-y-4">
                <p aria-live="polite" className="text-[17px] font-semibold text-ink">{STEP_LABELS[progress]}</p>
                <ol className="space-y-1.5 text-[14px]">
                  {CREATE_STEPS.map((s, idx) => {
                    const done = idx < activeIdx;
                    const current = idx === activeIdx;
                    return (
                      <li
                        key={s}
                        className={`flex items-start gap-2 ${
                          done ? "text-positive" : current ? "font-medium text-ink" : "text-ink-2"
                        }`}
                      >
                        <span className="mt-[3px] inline-flex size-4 shrink-0 items-center justify-center">
                          {done ? (
                            <Check size={14} weight="bold" className="pop" />
                          ) : current ? (
                            <Spinner className="size-3 border-[1.5px] text-accent" />
                          ) : (
                            <span className="size-1.5 rounded-full bg-ink-3/50" />
                          )}
                        </span>
                        <span>{STEP_LABELS[s]}</span>
                      </li>
                    );
                  })}
                </ol>
                {matchDetail && <p className="fade text-[13px] text-ink-2">매칭 결과: {matchDetail}</p>}
                <LoadingTips />
              </Card>
            )}
          </div>

          {step !== "build" && (
            <div className="mt-10 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              {at > 0 ? (
                <Button type="button" variant="plain" size="lg" className="self-start" onClick={() => go(path[at - 1])}>
                  <ArrowLeft size={16} />
                  이전
                </Button>
              ) : (
                <span className="hidden sm:block" />
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                {step === "company" && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    onClick={() => {
                      setPick("");
                      go("material");
                    }}
                  >
                    기업 없이 직무 면접만
                  </Button>
                )}
                {step === "material" && (
                  <Button type="button" variant="secondary" size="lg" onClick={() => submit(false)}>
                    자료 없이 시작
                  </Button>
                )}
                {step !== "material" ? (
                  <Button type="button" size="lg" disabled={!canNext} onClick={() => go(path[at + 1])}>
                    다음
                    <ArrowRight size={16} />
                  </Button>
                ) : (
                  <Button type="button" size="lg" disabled={!hasMaterial} onClick={() => submit(true)}>
                    면접장 구성하기
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

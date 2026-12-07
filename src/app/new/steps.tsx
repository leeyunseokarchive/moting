"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Bank,
  Briefcase,
  Buildings,
  CaretDown,
  Check,
  Code,
  Compass,
  Factory,
  FileArrowUp,
  FileText,
  Flask,
  HandHeart,
  Handshake,
  Headset,
  LinkSimple,
  MagnifyingGlass,
  PenNib,
  PencilSimple,
  X,
  type Icon,
} from "@phosphor-icons/react";
import { Spinner } from "@/components/ui/button";
import { Segmented } from "@/components/ui/controls";
import { JOB_CATEGORIES, type JobCategoryId } from "@/lib/jobs";
import { searchCompanies, splitTop, type CompanyOption } from "@/lib/companies";

const JOB_ICON: Record<JobCategoryId, Icon> = {
  it: Code,
  rnd: Flask,
  production: Factory,
  finance: Bank,
  public: Buildings,
  office: Briefcase,
  sales: Handshake,
  service: Headset,
  care: HandHeart,
  creative: PenNib,
};

export type DocMode = "url" | "file" | "text";
export type DocInput = { mode: DocMode; url: string; text: string; file: File | null };

export const blank = (mode: DocMode): DocInput => ({ mode, url: "", text: "", file: null });
export const filled = (d: DocInput) => (d.mode === "file" ? Boolean(d.file) : Boolean((d.mode === "url" ? d.url : d.text).trim()));

/** 기업 카드 묶음에서 "직접 입력"을 뜻하는 값. 실제 회사명과 겹치지 않는다. */
export const CUSTOM = "__custom__";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_MATERIAL_FILES = 4;
const ACCEPTED_FILE = /\.(pdf|docx|hwp|hwpx|txt|md)$/i;

function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

/** 카드형 라디오 묶음. 선택이 포커스를 따라가고(방향키·Home·End), Tab은 묶음 안에서 한 번만 멈춘다. */
function RadioCards<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  render,
  after,
}: {
  label: string;
  value: T | "";
  options: readonly T[];
  onChange: (v: T) => void;
  className: string;
  render: (v: T, checked: boolean) => ReactNode;
  /** 같은 격자의 마지막 칸에 붙는 라디오가 아닌 요소(예: 더보기 카드) */
  after?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const current = options.indexOf(value as T);

  function onKeyDown(e: KeyboardEvent, i: number) {
    const n = options.length;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? (i + 1) % n
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? (i - 1 + n) % n
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next]);
    ref.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={className}>
      {options.map((v, i) => {
        const checked = i === current;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (current < 0 && i === 0) ? 0 : -1}
            onClick={() => onChange(v)}
            onKeyDown={(e) => onKeyDown(e, i)}
            data-checked={checked}
            className="choice"
            style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}
          >
            {render(v, checked)}
            <span aria-hidden className="choice-mark">
              <Check size={12} weight="bold" />
            </span>
          </button>
        );
      })}
      {after}
    </div>
  );
}

export function JobStep({
  category,
  onCategory,
}: {
  category: JobCategoryId | null;
  onCategory: (id: JobCategoryId) => void;
}) {
  return (
    <div className="space-y-6">
      <RadioCards
        label="직무 분류"
        value={category ?? ""}
        options={JOB_CATEGORIES.map((c) => c.id)}
        onChange={onCategory}
        // 선택은 테두리와 아이콘 타일 색으로 보인다(체크 표시는 .job-cards에서 숨김)
        className="job-cards grid gap-3 sm:grid-cols-2"
        render={(id, checked) => {
          const c = JOB_CATEGORIES.find((x) => x.id === id)!;
          const JobIcon = JOB_ICON[id];
          return (
            <span className="flex items-center gap-4">
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[17px] font-semibold text-ink">{c.label}</span>
                <span className="mt-2.5 flex flex-wrap gap-1.5">
                  {c.examples.map((k) => (
                    <span key={k} className="rounded-full bg-canvas px-2.5 py-1 text-[13px] text-ink-2">
                      {k}
                    </span>
                  ))}
                </span>
              </span>
              <span
                aria-hidden
                data-checked={checked}
                className="job-tile grid size-14 shrink-0 place-items-center rounded-[var(--radius-md)] bg-accent-soft text-accent"
              >
                <JobIcon size={30} weight="duotone" />
              </span>
            </span>
          );
        }}
      />

    </div>
  );
}

type Companies = { category: JobCategoryId; list: CompanyOption[] | null; error: boolean };

export function CompanyStep({
  category,
  pick,
  onPick,
  custom,
  onCustom,
  detail,
  onDetail,
}: {
  category: JobCategoryId;
  pick: string;
  onPick: (v: string) => void;
  custom: CustomCompany;
  onCustom: (patch: Partial<CustomCompany>) => void;
  detail: string;
  onDetail: (v: string) => void;
}) {
  const [query, setQuery] = useState("");
  // null: 아직 안 누름. 이때는 고른 회사가 더보기 안에 있으면 펼친 채로 둔다(이전 단계에서 돌아온 경우)
  const [more, setMore] = useState<boolean | null>(null);
  const [data, setData] = useState<Companies>({ category, list: null, error: false });
  useEffect(() => {
    let live = true;
    fetch(`/api/companies?category=${category}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { companies: CompanyOption[] }) => live && setData({ category, list: j.companies, error: false }))
      .catch(() => live && setData({ category, list: [], error: true }));
    return () => {
      live = false;
    };
  }, [category]);

  const loading = data.category !== category || data.list === null;
  const list = loading ? [] : (data.list ?? []);
  const byName = new Map(list.map((c) => [c.company, c]));
  const { top, rest } = splitTop(list);
  const q = query.trim();
  const hits = q ? searchCompanies(list, q) : [];
  const open = more ?? (pick === CUSTOM || rest.some((c) => c.company === pick));
  const shown = q ? hits : open ? [...top, ...rest] : top;
  const withCustom = Boolean(q) || open || rest.length === 0;

  function choose(v: string) {
    // 검색어로 못 찾은 회사는 그 이름을 직접 입력 칸에 채워 준다
    if (v === CUSTOM && q && !custom.name.trim()) onCustom({ name: q });
    onPick(v);
  }

  return (
    <div className="space-y-6">
      {loading ? (
        <div role="status" aria-busy className="space-y-3">
          <p className="fade flex items-center gap-2 text-[14px] text-ink-2">
            <Spinner className="size-3.5 border-[1.5px] text-accent" />
            면접 후기가 있는 회사를 찾고 있어요
          </p>
          <div aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div
                key={i}
                className="choice pointer-events-none min-h-[92px] gap-2.5"
                style={{ animationDelay: `${i * 35}ms` }}
              >
                <span className="skeleton-bar block h-4 w-[62%] rounded-full" />
                <span className="skeleton-bar block h-3 w-[44%] rounded-full" />
                <span className="skeleton-bar mt-1.5 block h-3 w-[30%] rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="relative flex items-center">
            <MagnifyingGlass size={18} className="pointer-events-none absolute left-4 text-ink-3" />
            <input
              type="search"
              aria-label="회사 이름으로 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="회사 이름으로 찾기"
              autoComplete="off"
              className="field h-12 rounded-[var(--radius-md)] pl-11 pr-12 text-[16px] [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => setQuery("")}
                className="pop absolute right-2 grid size-9 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-canvas hover:text-ink"
              >
                <X size={16} weight="bold" />
              </button>
            )}
          </div>
          {list.length === 0 && (
            <p className="fade rounded-[var(--radius-md)] bg-white/60 px-4 py-3 text-[15px] text-ink-2">
              {data.error
                ? "회사 목록을 불러오지 못했어요. 회사를 직접 입력하거나 건너뛰세요"
                : "아직 이 직무의 면접 정보가 없어요. 회사를 직접 입력하거나 건너뛰세요"}
            </p>
          )}
          {q && list.length > 0 && (
            <p aria-live="polite" className="fade text-[14px] text-ink-2">
              {hits.length ? `'${q}' 검색 결과 ${hits.length}곳` : `'${q}'에 맞는 회사가 없어요. 직접 입력으로 이어 갈 수 있어요`}
            </p>
          )}
          <RadioCards
            label="회사"
            value={pick}
            options={[...shown.map((c) => c.company), ...(withCustom ? [CUSTOM] : [])]}
            onChange={choose}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
            after={
              !q && rest.length > 0 ? (
                // 접힌 상태에선 상위 5개 다음 6번째 칸, 펼친 상태에선 맨 끝 칸에 놓여 격자를 채운다
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setMore(!open)}
                  className="choice"
                  style={{ animationDelay: `${Math.min(shown.length + (withCustom ? 1 : 0), 10) * 35}ms` }}
                >
                  {/* 회사 카드와 같은 3줄 구성(이름 · 보조 정보 · 파란 수치) */}
                  <span className="block min-w-0">
                    <span className="block text-[16px] font-semibold text-ink">{open ? "접기" : "더보기"}</span>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-2">{open ? "상위 5곳만 보기" : "혹은 직접 입력"}</span>
                    <span className="tabular mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent">
                      {open ? "목록 접기" : `${rest.length}곳 더`}
                      <CaretDown size={13} weight="bold" className={`transition-transform duration-[var(--dur-base)] ${open ? "rotate-180" : ""}`} />
                    </span>
                  </span>
                </button>
              ) : null
            }
            render={(name) => {
              const c = byName.get(name);
              if (!c)
                return (
                  <span className="flex h-full min-h-[60px] flex-col justify-between gap-2 pr-6">
                    <PencilSimple size={18} className="text-accent" />
                    <span className="block break-keep text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">
                      {q ? `'${q}' 직접 입력` : "다른 회사 직접 입력"}
                    </span>
                  </span>
                );
              return (
                <span className="block min-w-0 pr-6">
                  <span className="block break-keep text-[16px] font-semibold text-ink [overflow-wrap:anywhere]">
                    {c.company}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-ink-2">
                    {[c.industry, c.companyType].filter(Boolean).join(" · ") || " "}
                  </span>
                  {c.reviewCount > 0 ? (
                    <span className="tabular mt-3 block text-[13px] font-medium text-accent">후기 {c.reviewCount}개</span>
                  ) : (
                    <span className="mt-3 block text-[13px] font-medium text-ink-2">전형 정보만</span>
                  )}
                </span>
              );
            }}
          />
        </>
      )}

      {pick === CUSTOM && (
        <div className="rise space-y-6 rounded-[var(--radius-lg)] bg-white p-6 shadow-[var(--shadow-card)]">
          <label className="block space-y-1.5">
            <span className="block text-[14px] font-medium text-ink-2">회사명</span>
            <input
              value={custom.name}
              onChange={(e) => onCustom({ name: e.target.value })}
              placeholder="예) 네이버"
              autoComplete="organization"
              className="field h-12 rounded-[var(--radius-md)] px-4 text-[16px]"
            />
          </label>
          <Chips label="분야" options={INDUSTRIES} value={custom.industry} onChange={(industry) => onCustom({ industry })} />
          <Chips label="규모" options={SIZES} value={custom.size} onChange={(size) => onCustom({ size })} />
          <p className="text-[13px] text-ink-2">분야와 규모를 고르면 후기가 없는 회사도 비슷한 회사의 면접 후기로 면접장을 꾸립니다.</p>
        </div>
      )}

      <label className="block space-y-1.5">
        <span className="block text-[14px] font-medium text-ink-2">
          세부 직무 <span className="font-normal text-ink-2">(선택)</span>
        </span>
        <input
          value={detail}
          onChange={(e) => onDetail(e.target.value)}
          placeholder="예) 백엔드 개발자, 일반 행원"
          className="field h-12 rounded-[var(--radius-md)] px-4 text-[16px]"
        />
      </label>
    </div>
  );
}

export type CustomCompany = { name: string; industry: string; size: string };

/** 칩 값은 후기 데이터의 업종 표기(부분 일치로 묶임), 이름은 사용자가 아는 말 */
const INDUSTRIES = [
  { label: "전자·반도체", value: "전자·반도체" },
  { label: "IT·인터넷", value: "인터넷" },
  { label: "게임", value: "게임" },
  { label: "은행·금융", value: "은행" },
  { label: "자동차", value: "자동차" },
  { label: "화학·에너지", value: "화학" },
  { label: "철강·소재", value: "철강" },
  { label: "식품·유통", value: "식품" },
  { label: "화장품·생활용품", value: "화장품" },
  { label: "항공", value: "항공" },
  { label: "병원·의료", value: "병원" },
];

/** 앱 기업 유형에는 중소기업이 없어 기타로 보낸다 */
export const SIZES = [
  { label: "대기업", value: "대기업" },
  { label: "중견기업", value: "중견기업" },
  { label: "중소기업", value: "기타" },
  { label: "공기업", value: "공기업" },
  { label: "스타트업", value: "스타트업" },
  { label: "외국계", value: "외국계" },
];

/** 하나만 고르는 선택 칩(다시 누르면 해제). 고르지 않아도 된다. */
function Chips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { label: string; value: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-[14px] font-medium text-ink-2">
        {label} <span className="font-normal">(선택)</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? "" : o.value)}
              className={`chip min-h-11 cursor-pointer rounded-full px-4 text-[15px] font-medium ${
                on ? "bg-accent text-white" : "bg-canvas text-ink-2 hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export type Route = "posting" | "pick";

/** 첫 화면: 공고가 있으면 공고만 받고, 없으면 직무·기업을 고르는 길로 보낸다 */
export function StartStep({
  route,
  onRoute,
  posting,
  onPosting,
}: {
  route: Route | null;
  onRoute: (r: Route) => void;
  posting: DocInput;
  onPosting: (patch: Partial<DocInput>) => void;
}) {
  // 좁은 화면에서는 공고 칸이 카드 아래 화면 밖에 생긴다. 처음 고를 때 한 번만 보이게 끌어온다.
  const panelRef = useRef<HTMLDivElement>(null);
  const shown = useRef(route === "posting");
  useEffect(() => {
    if (route !== "posting" || shown.current) return;
    shown.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [route]);

  const ROUTES: Record<Route, { title: string; desc: string; icon: Icon }> = {
    posting: { title: "채용공고가 있어요", desc: "링크, 파일, 붙여넣기 중 편한 방법으로 넣어 주세요", icon: FileText },
    pick: { title: "공고 없이 시작할게요", desc: "직무와 회사를 직접 고릅니다", icon: Compass },
  };

  return (
    <div className="space-y-6">
      <RadioCards
        label="시작 방법"
        value={route ?? ""}
        options={["posting", "pick"] as const}
        onChange={onRoute}
        className="job-cards grid gap-3 sm:grid-cols-2"
        render={(r, checked) => {
          const { title, desc, icon: RouteIcon } = ROUTES[r];
          return (
            <span className="flex items-center gap-4">
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[17px] font-semibold text-ink">{title}</span>
                <span className="mt-1 block break-keep text-[14px] text-ink-2">{desc}</span>
              </span>
              <span
                aria-hidden
                data-checked={checked}
                className="job-tile grid size-14 shrink-0 place-items-center rounded-[var(--radius-md)] bg-accent-soft text-accent"
              >
                <RouteIcon size={30} weight="duotone" />
              </span>
            </span>
          );
        }}
      />

      {route === "posting" && (
        <div ref={panelRef} className="rise scroll-mb-6 space-y-3 rounded-[var(--radius-lg)] bg-white p-6 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-ink-2">채용공고</span>
            <Segmented
              label="채용공고 입력 방식"
              value={posting.mode}
              onChange={(mode) => onPosting({ mode })}
              options={[
                { value: "url", label: "링크" },
                { value: "file", label: "파일" },
                { value: "text", label: "붙여넣기" },
              ]}
            />
          </div>
          {posting.mode === "url" && (
            <div className="relative flex items-center">
              <LinkSimple size={18} className="pointer-events-none absolute left-4 text-ink-3" />
              <input
                type="url"
                aria-label="채용공고 링크"
                value={posting.url}
                onChange={(e) => onPosting({ url: e.target.value })}
                placeholder="https://www.wanted.co.kr/wd/..."
                className="field h-12 rounded-[var(--radius-md)] pl-11 pr-4 text-[16px]"
              />
            </div>
          )}
          {posting.mode === "file" && (
            <FileDrop files={posting.file ? [posting.file] : []} onFiles={(f) => onPosting({ file: f[0] ?? null })} max={1} />
          )}
          {posting.mode === "text" && (
            <textarea
              aria-label="채용공고 내용"
              value={posting.text}
              onChange={(e) => onPosting({ text: e.target.value })}
              placeholder="예) [네이버] 2026 신입 백엔드 개발자 공개채용..."
              className="field block h-36 rounded-[var(--radius-md)] p-4 text-[16px]"
            />
          )}
          <p className="text-[13px] text-ink-2">공고에서 회사, 직무, 자격요건, 전형을 읽어 면접장을 꾸립니다. 직무와 회사는 따로 고르지 않아도 됩니다.</p>
        </div>
      )}
    </div>
  );
}

export function MaterialStep({
  files,
  onFiles,
  text,
  onText,
}: {
  files: File[];
  onFiles: (f: File[]) => void;
  text: string;
  onText: (v: string) => void;
}) {
  return (
    <div className="space-y-4">
      <FileDrop files={files} onFiles={onFiles} max={MAX_MATERIAL_FILES} />
      <label className="block space-y-1.5">
        <span className="block text-[14px] font-medium text-ink-2">직접 붙여넣기</span>
        <textarea
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder="자소서 문항과 답, 프로젝트 경험, 받은 면접 안내 메일을 그대로 붙여넣어도 됩니다."
          className="field block h-44 rounded-[var(--radius-md)] p-4 text-[16px]"
        />
      </label>
    </div>
  );
}

/** 파일 끌어놓기. max개까지 받고, 넘치거나 형식·크기가 맞지 않으면 그 파일만 거른다. */
export function FileDrop({ files, onFiles, max }: { files: File[]; onFiles: (f: File[]) => void; max: number }) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function take(list: FileList | null | undefined) {
    if (!list?.length) return;
    const next = max === 1 ? [] : [...files];
    let err: string | null = null;
    for (const f of Array.from(list)) {
      if (!ACCEPTED_FILE.test(f.name)) err = "PDF, DOCX, HWP, TXT 파일만 올릴 수 있습니다.";
      else if (f.size > MAX_FILE_BYTES) err = `${f.name} 파일이 8MB를 넘습니다.`;
      else if (next.length >= max) err = `파일은 ${max}개까지 올릴 수 있습니다.`;
      else if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setError(err);
    // 받은 파일이 없으면(max 1에서 바꿔 넣으려던 파일이 걸러짐) 이미 고른 파일을 지우지 않는다
    if (next.length) onFiles(next);
  }

  const full = files.length >= max;

  return (
    <div className="space-y-2">
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${f.size}`}
              className="rise flex items-center gap-3 rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft px-4 py-3"
            >
              <FileText size={22} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink" title={f.name}>
                  {f.name}
                </p>
                <p className="tabular text-[13px] text-ink-2">{fileSize(f.size)}</p>
              </div>
              <button
                type="button"
                aria-label={`${f.name} 제거`}
                onClick={() => onFiles(files.filter((_, j) => j !== i))}
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-2 transition-transform hover:text-ink active:scale-90"
              >
                <X size={16} weight="bold" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            take(e.dataTransfer.files);
          }}
          data-over={over}
          className={`drop flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed px-4 text-center transition-colors focus-within:border-accent focus-within:bg-accent-soft hover:border-accent ${
            files.length ? "h-28" : "h-40"
          } ${over ? "border-accent bg-accent-soft" : "border-hairline bg-white/60"}`}
        >
          <FileArrowUp size={24} className={`drop-icon ${over ? "text-accent" : "text-ink-3"}`} />
          <span className="text-[16px] font-medium text-ink">
            {files.length ? "파일 더 넣기" : "파일을 끌어다 놓거나 눌러서 선택하세요"}
          </span>
          <span className="text-[13px] text-ink-2">
            PDF, DOCX, HWP, TXT · 각 8MB 이하{max > 1 ? ` · ${files.length}/${max}개` : ""}
          </span>
          <input
            type="file"
            multiple={max > 1}
            accept=".pdf,.docx,.hwp,.hwpx,.txt,.md"
            className="sr-only"
            onChange={(e) => {
              take(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

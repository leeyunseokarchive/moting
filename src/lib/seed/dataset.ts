import "server-only";
import fs from "node:fs";
import path from "node:path";
import { IT_RE, categoryOfFamily, classifyJob, isJobCategory, type JobCategoryId } from "../jobs";
import type { CompanyOption } from "../companies";
import type { Review } from "../types";
import { clamp, sameName } from "../util";
import { COMPANY_TALENT, type CompanyTalent } from "./company-talent";
import { SAMPLE_REVIEWS } from "./reviews";

/**
 * 팀이 수집한 면접 데이터(data/moting). 사용 조건은 data/moting/README.md 참고.
 * 잡코리아·velog 후기는 비공개 시연용이므로 저장소 공개·상업 전환 시 빼야 한다(Review.source로 구분).
 */
const ROOT = path.join(process.cwd(), "data", "moting");
const SYNTHETIC_SOURCE = "hf-nembi-llm-job-interview"; // 가상 지원자 맥락이 질문에 박혀 있어 쓰지 않는다

export type RawReview = {
  id: string;
  company: string;
  job: string;
  job_category?: string;
  /** 2차 데이터부터: 데이터 팀 직종, 기업 유형(앱 companyType enum과 같은 값), 업종 */
  job_family?: string;
  company_type?: string;
  industry?: string;
  stage: string | null;
  format: { interviewers: number | null; duration_min: number | null; mode: string | null; coding_test: boolean | null; notes: string };
  questions: string[];
  atmosphere: string | null;
  pressure: number | null;
  source_site: string;
  added_at: string;
};

export type CompanyProfile = {
  company: string;
  /** 후기가 없는 기관을 회사 카드에 넣을 때 쓰는 대분류 */
  jobCategory: JobCategoryId | null;
  companyType: string;
  industry: string;
  stages: { name: string; format: string | null; notes: string | null }[];
  evaluation_points: string[];
  facts: { text: string; source_url: string }[];
  talent: CompanyTalent | null;
};

export type BankQuestion = {
  id: string;
  source_id: string;
  source_url: string | null;
  license: string;
  lang: string;
  role: string;
  interview_type: string;
  question: string;
  question_origin: string;
  tags: string[];
};

const readLines = <T>(file: string): T[] =>
  fs
    .readFileSync(path.join(ROOT, file), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);

function once<T>(load: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= load());
}

type RawProfile = Omit<CompanyProfile, "talent" | "jobCategory" | "industry"> & {
  industry: string | null;
  job?: string;
  job_family?: string;
};

/** 1차 company_profiles.json이 먼저라 같은 회사가 2차 파일에도 있으면 1차 것을 쓴다. */
const PROFILE_FILES = ["company_profiles.json", "company_profiles_public.json", "company_profiles_civil.json", "company_profiles_private.json"];

const profiles = once<CompanyProfile[]>(() =>
  PROFILE_FILES.flatMap((file) => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8")) as { companies: RawProfile[]; alternates?: RawProfile[] };
    return [...raw.companies, ...(raw.alternates ?? [])];
  }).map(({ job, job_family, ...p }) => ({
    ...p,
    industry: p.industry ?? "",
    jobCategory: categoryOfFamily(job_family, `${job ?? ""} ${p.company}`),
    talent: COMPANY_TALENT.find((t) => sameName(t.company, p.company)) ?? null,
  })),
);

/** 후기 없이 전형 정보만 있는 기관도 회사 카드에 보이도록 대분류별 프로필 목록을 준다. */
export function profileCompanies(category: JobCategoryId): CompanyOption[] {
  // 1차 프로필에 가려진 2차 중복(KISA·한전KDN 등)과 같은 이름의 두 번째 공고는 뺀다. companyProfile()이 어차피 앞의 것을 돌려준다.
  return profiles()
    .filter((p) => p.jobCategory === category && companyProfile(p.company, category) === p)
    .map((p) => ({ company: p.company, reviewCount: 0, industry: p.industry, companyType: p.companyType }));
}

/** 같은 기관에 직종별 프로필이 여럿이면(병원의 사무·간호 등) 대분류가 맞는 것을, 대분류 없는 1차 프로필은 늘 먼저 고른다. */
export function companyProfile(company: string, category?: JobCategoryId | null): CompanyProfile | null {
  const found = profiles().filter((p) => sameName(p.company, company));
  return found.find((p) => !category || p.jobCategory === null || p.jobCategory === category) ?? found[0] ?? null;
}

function formatText({ interviewers, duration_min, mode, coding_test, notes }: RawReview["format"]): string {
  return [
    interviewers && `면접관 ${interviewers}명`,
    duration_min && `${duration_min}분`,
    mode,
    coding_test && "코딩테스트 포함",
    notes,
  ]
    .filter(Boolean)
    .join(", ");
}

export function reviewFromRaw(r: RawReview): Review {
    // 10개 대분류(2026-12): job_family 매핑을 먼저 쓴다. 저장된 job_category는 옛 7분류 값("office"에 금융·공공이 섞임)일 수 있다.
    const jobCategory =
      (categoryOfFamily(r.job_family, r.job) ?? (r.job_category && isJobCategory(r.job_category) ? r.job_category : classifyJob(r.job))) ??
      undefined;
    const profile = companyProfile(r.company, jobCategory);
    return {
      id: `dataset_${r.id}`,
      company: profile?.company ?? r.company,
      job: r.job,
      jobCategory,
      industry: r.industry ?? profile?.industry ?? "",
      companyType: r.company_type ?? profile?.companyType ?? "기타",
      stage: r.stage ?? "",
      format: formatText(r.format),
      interviewerCount: clamp(r.format.interviewers ?? 2, 1, 5),
      questions: r.questions,
      atmosphere: r.atmosphere ?? "",
      pressure: r.pressure ?? 3,
      tips: "",
      source: r.source_site,
      collectedAt: r.added_at.slice(0, 10),
      status: "approved",
      isSample: false,
    };
}

export const datasetReviews = once<Review[]>(() => readLines<RawReview>("interview_reviews.jsonl").map(reviewFromRaw));

export const seedReviews = once<Review[]>(() => [...SAMPLE_REVIEWS, ...datasetReviews()]);

const seedById = once(() => new Map(seedReviews().map((r) => [r.id, r])));

/**
 * 저장소에 먼저 들어간 시드 후기는 그때 코드로 계산한 분류·업종을 품고 있다(분류 체계가 바뀌어도 그대로).
 * 코드가 계산하는 칸만 지금 값으로 바꾸고, 검수 상태 등 저장된 나머지는 둔다.
 */
export function refreshSeedFields(r: Review): Review {
  const seed = seedById().get(r.id);
  return seed ? { ...r, jobCategory: seed.jobCategory, industry: seed.industry, companyType: seed.companyType } : r;
}

const bank = once<BankQuestion[]>(() =>
  fs
    .readdirSync(path.join(ROOT, "questions"))
    .flatMap((f) => readLines<BankQuestion>(path.join("questions", f)))
    .filter(
      (q) => q.lang === "ko" && (q.interview_type === "technical" || q.interview_type === "case") && q.source_id !== SYNTHETIC_SOURCE,
    ),
);

const ROLE_PATTERNS: [string, RegExp][] = [
  ["backend", /백엔드|서버|back-?end|server/i],
  ["frontend", /프론트|front-?end|웹/i],
  ["mobile", /모바일|안드로이드|android|ios|앱/i],
  ["ml", /머신러닝|딥러닝|인공지능|\b(?:ai|ml|llm)\b/i],
  ["data", /데이터|\bdata\b/i],
  ["devops", /devops|인프라|클라우드|\bsre\b/i],
  ["security", /보안|security/i],
];

/** 직무명 → 질문 은행 역할. 비개발 직무는 은행에 질문이 없어 빈 배열이다. */
export function bankRoles(job: string): string[] {
  const roles = ROLE_PATTERNS.filter(([, re]) => re.test(job)).map(([role]) => role);
  if (roles.length === 0 && IT_RE.test(job)) roles.push("backend");
  return roles.length ? [...roles, "cs"] : [];
}

/** 직무에 맞는 은행 질문. 지원자 서류의 키워드와 겹치고 원문이 질문인 것을 앞에 두되 세션마다 조금씩 섞는다. */
export function bankCandidates(job: string, keywords: string, limit = 12): BankQuestion[] {
  const roles = new Set(bankRoles(job));
  const words = new Set(keywords.toLowerCase().match(/[a-z][a-z0-9+#.]{2,}|[가-힣]{3,}/g) ?? []);
  const score = (q: BankQuestion) => {
    const text = q.question.toLowerCase();
    return [...words].filter((w) => text.includes(w)).length * 3 + (q.question_origin === "verbatim" ? 1 : 0) + Math.random();
  };
  return bank()
    .filter((q) => roles.has(q.role))
    .map((q) => ({ q, s: score(q) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.q);
}

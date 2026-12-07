import { classifyJob, type JobCategoryId } from "./jobs";
import type { Review } from "./types";
import { sameName } from "./util";

export type CompanyOption = { company: string; reviewCount: number; industry: string; companyType: string };

/**
 * 대분류에 후기가 있는 회사 목록(예시 후기 제외). 후기 수 내림차순, 동률은 이름순.
 * profileOnly는 후기 없이 전형 정보만 있는 회사로, 후기 있는 회사와 이름이 겹치지 않을 때만 뒤에 붙는다(reviewCount 0).
 */
export function companiesFor(reviews: Review[], category: JobCategoryId, profileOnly: CompanyOption[] = []): CompanyOption[] {
  const byName = new Map<string, CompanyOption>();
  for (const r of reviews) {
    if (r.isSample || (r.jobCategory ?? classifyJob(r.job)) !== category) continue;
    const cur = byName.get(r.company);
    if (cur) cur.reviewCount++;
    else byName.set(r.company, { company: r.company, reviewCount: 1, industry: r.industry, companyType: r.companyType });
  }
  const withReviews = [...byName.values()];
  const extra = profileOnly.filter((p) => !withReviews.some((c) => sameName(c.company, p.company)));
  return [...withReviews, ...extra].sort((a, b) => b.reviewCount - a.reviewCount || a.company.localeCompare(b.company, "ko"));
}

/** 규모 순서: 대기업, 공기업, 그 밖(스타트업·기타) */
const SIZE_RANK: Record<string, number> = { 대기업: 0, 공기업: 1 };

/**
 * 기업 선택 화면 배치. 위쪽 n개는 후기가 있는 회사만 규모 순(같으면 후기 수, 이름 순)으로 뽑고,
 * 나머지(남은 후기 회사 + 전형 정보만 있는 회사)는 같은 순서로 더보기에 둔다.
 */
export function splitTop(list: CompanyOption[], n = 5): { top: CompanyOption[]; rest: CompanyOption[] } {
  const rank = (c: CompanyOption) => SIZE_RANK[c.companyType] ?? 2;
  const sorted = [...list].sort(
    (a, b) =>
      Number(a.reviewCount === 0) - Number(b.reviewCount === 0) ||
      rank(a) - rank(b) ||
      b.reviewCount - a.reviewCount ||
      a.company.localeCompare(b.company, "ko"),
  );
  const top = sorted.filter((c) => c.reviewCount > 0).slice(0, n);
  return { top, rest: sorted.filter((c) => !top.includes(c)) };
}

/** 회사 이름 검색: 공백·대소문자를 무시하고 부분 일치 */
export function searchCompanies(list: CompanyOption[], query: string): CompanyOption[] {
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  const q = norm(query);
  return q ? list.filter((c) => norm(c.company).includes(q)) : list;
}

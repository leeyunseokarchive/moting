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

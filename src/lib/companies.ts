import { classifyJob, type JobCategoryId } from "./jobs";
import type { Review } from "./types";

export type CompanyOption = { company: string; reviewCount: number; industry: string; companyType: string };

/** 대분류에 후기가 있는 회사 목록(예시 후기 제외). 후기 수 내림차순, 동률은 이름순. */
export function companiesFor(reviews: Review[], category: JobCategoryId): CompanyOption[] {
  const byName = new Map<string, CompanyOption>();
  for (const r of reviews) {
    if (r.isSample || (r.jobCategory ?? classifyJob(r.job)) !== category) continue;
    const cur = byName.get(r.company);
    if (cur) cur.reviewCount++;
    else byName.set(r.company, { company: r.company, reviewCount: 1, industry: r.industry, companyType: r.companyType });
  }
  return [...byName.values()].sort((a, b) => b.reviewCount - a.reviewCount || a.company.localeCompare(b.company, "ko"));
}

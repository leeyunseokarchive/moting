import { describe, expect, it } from "vitest";
import { companiesFor } from "../src/lib/companies";
import { ReviewSchema, type Review } from "../src/lib/types";

const r = (id: string, company: string, job: string, extra: Partial<Review> = {}) =>
  ReviewSchema.parse({ id, company, job, industry: "IT", companyType: "대기업", ...extra });

const reviews = [
  r("1", "네이버", "백엔드"),
  r("2", "네이버", "프론트엔드"),
  r("3", "네이버", "개발"),
  r("4", "카카오", "서버", { jobCategory: "it" }),
  r("5", "가람은행", "일반 행원", { isSample: true }),
  r("6", "가람은행", "사무 행정", { isSample: true }),
];

describe("companiesFor", () => {
  it("대분류별 회사를 후기 수 순으로, 예시는 뺀다", () => {
    expect(companiesFor(reviews, "it").map((c) => [c.company, c.reviewCount])).toEqual([
      ["네이버", 3],
      ["카카오", 1],
    ]);
    expect(companiesFor(reviews, "office")).toEqual([]);
  });
  it("동률은 이름순", () => {
    const list = [r("a", "토스", "개발"), r("b", "라인", "개발")];
    expect(companiesFor(list, "it").map((c) => c.company)).toEqual(["라인", "토스"]);
  });
  it("전형 정보만 있는 회사는 후기 있는 회사 뒤에, 이름이 겹치면 빼고 붙인다", () => {
    const only = (company: string) => ({ company, reviewCount: 0, industry: "", companyType: "공기업" });
    expect(companiesFor(reviews, "it", [only("경찰청"), only("NAVER 네이버")]).map((c) => [c.company, c.reviewCount])).toEqual([
      ["네이버", 3],
      ["카카오", 1],
      ["경찰청", 0],
    ]);
  });
});

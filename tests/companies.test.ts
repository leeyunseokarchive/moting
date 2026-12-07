import { describe, expect, it } from "vitest";
import { companiesFor, searchCompanies, splitTop } from "../src/lib/companies";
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

describe("splitTop / searchCompanies", () => {
  const c = (company: string, companyType: string, reviewCount: number) => ({ company, companyType, reviewCount, industry: "" });
  const list = [
    c("작은회사", "기타", 50),
    c("공단A", "공기업", 30),
    c("대기업B", "대기업", 3),
    c("대기업A", "대기업", 10),
    c("전형만", "공기업", 0),
    c("스타트업", "스타트업", 40),
    c("공단B", "공기업", 12),
  ];
  it("위쪽은 후기 있는 회사만 대기업→공기업→그 밖, 같은 규모는 후기 수 순", () => {
    const { top, rest } = splitTop(list, 5);
    expect(top.map((x) => x.company)).toEqual(["대기업A", "대기업B", "공단A", "공단B", "작은회사"]);
    expect(rest.map((x) => x.company)).toEqual(["스타트업", "전형만"]);
  });
  it("후기 있는 회사가 n개보다 적으면 그만큼만 위에 둔다", () => {
    const { top, rest } = splitTop([c("전형만", "공기업", 0), c("A", "기타", 1)], 5);
    expect(top.map((x) => x.company)).toEqual(["A"]);
    expect(rest.map((x) => x.company)).toEqual(["전형만"]);
  });
  it("검색은 공백·대소문자 무시 부분 일치", () => {
    expect(searchCompanies([c("LG 전자", "대기업", 1), c("삼성전자", "대기업", 1)], "lg전").map((x) => x.company)).toEqual(["LG 전자"]);
    expect(searchCompanies(list, "  ")).toHaveLength(list.length);
  });
});

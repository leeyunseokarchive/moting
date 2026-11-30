import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { JOB_CATEGORIES, classifyJob, jobCategory } from "../src/lib/jobs";

describe("직무 대분류", () => {
  it("7개, 정해진 순서", () => {
    expect(JOB_CATEGORIES.map((c) => c.id)).toEqual(["office", "sales", "it", "rnd", "production", "creative", "care"]);
    for (const c of JOB_CATEGORIES) expect(c.competencies).toHaveLength(4);
    expect(jobCategory("care")?.label).toBe("보건·복지·교육");
    expect(jobCategory("nope")).toBeUndefined();
  });

  it("데이터셋의 모든 후기 직무는 it", () => {
    const rows = fs
      .readFileSync("data/moting/interview_reviews.jsonl", "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { job: string });
    const bad = rows.filter((r) => classifyJob(r.job) !== "it").map((r) => r.job);
    expect(bad).toEqual([]);
  });

  it.each([
    ["일반 행원", "office"],
    ["마케팅", "sales"],
    ["기계 설계", "rnd"],
    ["생산관리", "production"],
    ["영상 편집 PD", "creative"],
    ["간호사", "care"],
    ["아무말", null],
    ["연구개발", "rnd"],
    ["신약 개발", "rnd"],
    ["품질 엔지니어", "rnd"],
    ["기계 설계 엔지니어", "rnd"],
    ["생산 설비 엔지니어", "production"],
    ["웹툰 작가", "creative"],
    ["웹 디자이너", "creative"],
    ["사업개발", "office"],
    ["상품개발 MD", "sales"],
    ["데이터 분석 마케터", "sales"],
    ["백엔드 개발자", "it"],
    ["SW R&D", "it"],
    ["데이터 분석", "it"],
  ])("%s -> %s", (job, id) => {
    expect(classifyJob(job)).toBe(id);
  });
});

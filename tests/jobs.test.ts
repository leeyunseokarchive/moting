import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { JOB_CATEGORIES, categoryOfFamily, classifyJob, jobCategory } from "../src/lib/jobs";

describe("직무 대분류", () => {
  it("10개, 정해진 순서", () => {
    expect(JOB_CATEGORIES.map((c) => c.id)).toEqual(["it", "rnd", "production", "office", "public", "finance", "sales", "service", "care", "creative"]);
    for (const c of JOB_CATEGORIES) {
      expect(c.competencies).toHaveLength(4);
      expect(c.examples).toHaveLength(2);
    }
    expect(jobCategory("care")?.label).toBe("보건·복지·교육");
    expect(jobCategory("office")?.label).toBe("경영·사무·법무");
    expect(jobCategory("public")?.label).toBe("공공·행정");
    expect(jobCategory("nope")).toBeUndefined();
  });

  it("1차 개발 후기 직무는 직무명만으로도 it", () => {
    const rows = fs
      .readFileSync("data/moting/interview_reviews.jsonl", "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { job: string; job_family: string })
      .filter((r) => r.job_family === "sw_dev");
    expect(rows.length).toBeGreaterThanOrEqual(186);
    expect(rows.filter((r) => classifyJob(r.job) !== "it").map((r) => r.job)).toEqual([]);
  });

  it.each([
    ["sw_dev", "웹개발자", "it"],
    ["service_crew", "객실승무원", "service"],
    ["finance", "청년인턴", "finance"],
    ["hw_eng", "생산·공정관리자", "rnd"],
    ["hr_admin", "구매", "office"],
    ["public_admin", "사무담당자", "public"],
    ["mfg_eng", "생산직종사자", "production"],
    ["mfg_eng", "품질관리자", "production"],
    ["mfg_eng", "기계설계", "rnd"],
    ["civil_service", "공무원 경찰청", "public"],
    ["civil_service", "공무원 인사혁신처", "public"],
    ["nursing", "간호", "care"],
    [undefined, "간호사", null],
  ] as const)("직종 %s / %s → %s", (family, job, expected) => {
    expect(categoryOfFamily(family, job)).toBe(expected);
  });

  it.each([
    ["일반 행원", "finance"],
    ["마케팅", "sales"],
    ["기계 설계", "rnd"],
    ["생산관리", "production"],
    ["영상 편집 PD", "creative"],
    ["간호사", "care"],
    ["아무말", null],
    ["연구개발", "rnd"],
    ["신약 개발", "rnd"],
    ["품질 엔지니어", "production"],
    ["기계 설계 엔지니어", "rnd"],
    ["생산 설비 엔지니어", "production"],
    ["웹툰 작가", "creative"],
    ["웹 디자이너", "creative"],
    ["사업개발", "office"],
    ["상품개발 MD", "sales"],
    ["객실승무원(인턴)", "service"],
    ["자재구매", "office"],
    ["홍보", "sales"],
    ["세무회계", "office"],
    ["법무팀", "office"],
    ["9급 일반행정", "public"],
    ["소방공무원", "public"],
    ["호텔리어", "service"],
    ["데이터 분석 마케터", "sales"],
    ["백엔드 개발자", "it"],
    ["SW R&D", "it"],
    ["데이터 분석", "it"],
  ])("%s -> %s", (job, id) => {
    expect(classifyJob(job)).toBe(id);
  });
});

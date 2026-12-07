import { beforeAll, describe, expect, it, vi } from "vitest";
import { dropCoverLetterQuestions } from "../src/lib/pipeline/setup";
import type { QuestionPlanItem, Session } from "../src/lib/types";

// env.ts는 import 시점에 환경 변수를 읽으므로 어떤 모듈보다 먼저 데모·파일 저장소로 고정한다
vi.hoisted(() => {
  process.env.MOTING_FORCE_DEMO = "1";
  for (const k of ["GEMINI_API_KEY", "DEEPGRAM_API_KEY", "SIMLI_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
    delete process.env[k];
  process.env.MOTING_DATA_DIR = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "moting-sessions-"));
});

// 서류가 없으면 LLM 파싱(parseInputs)을 부르지 않는지 보려고 감싼다
const parseSpy = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/lib/pipeline/parse", async (orig) => {
  const mod = await orig<typeof import("../src/lib/pipeline/parse")>();
  return { ...mod, parseInputs: (...a: Parameters<typeof mod.parseInputs>) => (parseSpy.calls++, mod.parseInputs(...a)) };
});

const item = (id: string, source: QuestionPlanItem["source"]): QuestionPlanItem => ({
  id,
  interviewerId: "iv1",
  question: id,
  intent: "",
  source,
});

describe("dropCoverLetterQuestions", () => {
  const plan = [item("a", "coverLetter"), item("b", "bank"), item("c", "coverLetter")];
  it("자소서가 없으면 자소서 질문을 뺀다", () => {
    expect(dropCoverLetterQuestions(plan, false).map((q) => q.id)).toEqual(["b"]);
    expect(dropCoverLetterQuestions(plan, true)).toHaveLength(3);
  });
});

let POST: (req: Request) => Promise<Response>;

beforeAll(async () => {
  ({ POST } = await import("../src/app/api/sessions/route"));
});

const call = (fields: Record<string, string | File | File[]>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) form.append(k, x);
  return POST(new Request("http://x/api/sessions", { method: "POST", body: form }));
};

/** NDJSON 마지막 줄까지 읽어 세션을 돌려준다 */
async function create(fields: Record<string, string | File | File[]>): Promise<Session> {
  const res = await call(fields);
  expect(res.status).toBe(200);
  const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
  const done = lines.find((l) => l.done);
  expect(done, JSON.stringify(lines)).toBeTruthy();
  const { FileStore } = await import("../src/lib/store/file");
  const s = await new FileStore().getSession(done.id);
  return s!;
}

const file = (name: string) => new File(["내용"], name, { type: "text/plain" });

describe("POST /api/sessions", () => {
  it("직무 대분류만으로 만들어지고 자소서 질문이 없다", async () => {
    const s = await create({ jobCategory: "care" });
    expect(s.parsed.job).toBe("보건·복지·교육");
    expect(s.parsed.jobCategory).toBe("care");
    expect(s.parsed.hasCoverLetter).toBe(false);
    expect(s.plan.length).toBeGreaterThanOrEqual(3);
    expect(s.plan.some((q) => q.source === "coverLetter")).toBe(false);
    expect(s.plan.some((q) => q.source === "review")).toBe(true); // 간호 후기(2026-12-01 데이터)로 질문을 만든다
  });

  it("직무 대분류만이면(서류 없음) LLM 파싱을 부르지 않는다", async () => {
    parseSpy.calls = 0;
    const s = await create({ jobCategory: "it" });
    expect(parseSpy.calls).toBe(0);
    expect(s.parsed.job).toBe("IT·소프트웨어·데이터");
    expect(s.parsed.jobCategory).toBe("it");
    await create({ jobCategory: "it", material: "백엔드 개발 3년" });
    expect(parseSpy.calls).toBe(1);
  });

  it("회사·세부 직무는 100자까지만 받는다", async () => {
    const s = await create({ jobCategory: "it", company: "가".repeat(300), jobDetail: "나".repeat(300) });
    expect(s.parsed.company.length).toBeLessThanOrEqual(100);
    expect(s.parsed.job.length).toBeLessThanOrEqual(100);
  });

  it("회사·세부 직무를 그대로 쓴다", async () => {
    const s = await create({ jobCategory: "it", company: "네이버", jobDetail: "백엔드" });
    expect(s.parsed.company).toBe("네이버");
    expect(s.parsed.job).toBe("백엔드");
  });

  it("자소서가 든 자료 상자는 hasCoverLetter와 원문을 남긴다", async () => {
    const s = await create({ jobCategory: "sales", material: "자기소개서\n저는 매출을 30% 올렸습니다. 영업 목표를 달성했습니다." });
    expect(s.parsed.hasCoverLetter).toBe(true);
    expect(s.inputsText.coverLetter).toContain("매출");
  });

  it("직무 분류도 공고도 없으면 400", async () => {
    expect((await call({ material: "x" })).status).toBe(400);
  });

  it("알 수 없는 분류는 400", async () => {
    expect((await call({ jobCategory: "zzz" })).status).toBe(400);
  });

  it("자료 파일은 4개까지", async () => {
    const files = ["a", "b", "c", "d", "e"].map((n) => file(`${n}.txt`));
    expect((await call({ jobCategory: "it", materialFile: files })).status).toBe(400);
  });

  it("구 형식(공고+자소서+이력서)도 받고 직무로 대분류를 채운다", async () => {
    const s = await create({
      posting: "회사명: 한빛전자\n직무: 소프트웨어 개발",
      coverLetter: "저는 처리량을 3배 늘렸습니다. 성과는 분명했습니다.",
      resume: "백엔드 개발 3년 경력 보유자입니다",
    });
    expect(s.parsed.jobCategory).toBe("it");
    expect(s.parsed.hasCoverLetter).toBe(true);
  });

  it("직접 입력한 회사의 분야·규모를 쓰고 모르는 규모는 무시한다", async () => {
    const s = await create({ jobCategory: "office", company: "한빛은행", industry: "은행", companyType: "공기업" });
    expect(s.parsed.industry).toBe("은행");
    expect(s.parsed.companyType).toBe("공기업");
    const t = await create({ jobCategory: "office", company: "한빛은행", companyType: "재벌" });
    expect(t.parsed.companyType).toBe("기타");
  });
});

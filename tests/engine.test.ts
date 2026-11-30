import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicSession } from "../src/client/api";
import {
  InterviewEngine,
  REASK_LINE,
  answerDeadlineMs,
  freshWords,
  isBargeIn,
  isRepeatRequest,
  isUnclearAnswer,
  looksUnfinished,
  type EngineView,
} from "../src/client/interview/engine";
import type { AnswerRecord } from "../src/lib/types";

const mic = (now: () => number) => ({ now, levels: [], setMuted() {}, startRecording() {}, close() {} });

/** fetch 모킹. /turn은 action을 돌려주고(없으면 500), /answers로 POST된 기록을 모은다 */
function api(turn: () => Promise<Response> | Response = () => new Response(null, { status: 500 })) {
  const answers: AnswerRecord[] = [];
  const turns: { phase: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/answers")) answers.push(JSON.parse(String(init?.body)));
      if (url.endsWith("/turn")) {
        turns.push(JSON.parse(String(init?.body)));
        return turn();
      }
      return new Response(null, { status: 200 });
    }),
  );
  return { answers, turns };
}

const question = (say: string, kind = "question") => ({ speakerId: "iv1", say, kind, planId: null, waitMotion: "still", backchannel: false, end: false });
const sayOf = (e: InterviewEngine) => (e as unknown as { say: (a: unknown, phase: string) => Promise<void> }).say.bind(e);

function engine(over: Record<string, unknown> = {}, maxAnswerSec = 90) {
  const views: EngineView[] = [];
  const session = {
    id: "s1",
    plan: [],
    profile: {
      durationMin: 20,
      maxAnswerSec,
      silenceToleranceSec: 5,
      interviewers: [{ id: "iv1", name: "면접관", voice: "Charon", pressure: 3, isLead: true }],
    },
  } as unknown as PublicSession;
  const deps = {
    session,
    mic: { now: () => 0, levels: [], setMuted() {}, startRecording() {}, close() {} },
    stt: { kind: "deepgram", start: async () => {}, stop() {} },
    voice: { speak: async () => true, stop() {}, preload: async () => {}, close() {} },
    avatars: null,
    face: null,
    onView: (v: EngineView) => views.push(v),
    onFinished() {},
    ...over,
  } as unknown as ConstructorParameters<typeof InterviewEngine>[0];
  const e = new InterviewEngine(deps);
  (e as unknown as { view: EngineView }).view.phase = "listening";
  return { e, views, ended: () => views.some((v) => v.phase === "thinking") };
}

/**
 * 면접관이 mic 시각 10초에 말하기 시작한 상태. finish()를 부르면 발화가 끝난다.
 * lateStart면 소리가 아직 나지 않은 상태로 두고 start()로 소리를 낸다
 */
async function speaking({ kind = "question", lateStart = false, end = false } = {}) {
  const clock = { sec: 10 };
  const stop = vi.fn();
  const levels: [number, number][] = [];
  let finish = () => {};
  let start = () => {};
  const ctx = engine({
    mic: { now: () => clock.sec, levels, setMuted() {}, startRecording() {}, close() {} },
    voice: {
      speak: (o: { onStart?: () => void }) =>
        new Promise<boolean>((resolve) => {
          start = () => o.onStart?.();
          if (!lateStart) start();
          finish = () => resolve(true);
        }),
      stop,
      preload: async () => {},
      close() {},
    },
  });
  const done = sayOf(ctx.e)({ ...question("다음 질문", kind), end }, "next");
  await vi.advanceTimersByTimeAsync(1000); // 조기 답변 판정(800ms)을 넘긴다
  clock.sec = 11;
  return { ...ctx, stop, clock, levels, start: () => start(), finish: () => (finish(), done) };
}

const segment = { text: "답변입니다", start: 0, end: 1, words: [] };

describe("답변 종료 대기", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("마감은 마지막 단어 끝부터 silenceToleranceSec(최소 4.5초) 뒤", () => {
    expect(answerDeadlineMs(10, 11, 5)).toBe(4000);
    expect(answerDeadlineMs(10, 11, 3)).toBe(3500);
    expect(answerDeadlineMs(10, 20, 5)).toBe(0);
  });

  it("UtteranceEnd는 마감을 당기지 않는다", async () => {
    const { e, ended } = engine({ mic: mic(() => 1) });
    e.onFinal(segment);
    e.onUtteranceEnd();
    await vi.advanceTimersByTimeAsync(4400);
    expect(ended()).toBe(false);
    await vi.advanceTimersByTimeAsync(1600);
    expect(ended()).toBe(true);
    e.dispose();
  });

  it("speech_final 뒤에 온 UtteranceEnd와 빈 결과가 마감을 뒤로 밀지 않는다", async () => {
    const t0 = performance.now();
    const { e, ended } = engine({ mic: mic(() => (performance.now() - t0) / 1000) });
    e.onInterim("답변입니다");
    await vi.advanceTimersByTimeAsync(1500);
    e.onFinal(segment); // 마지막 단어는 1초에 끝났다 → 마감 1 + 5 = 6초
    e.onUtteranceEnd(); // speech_final
    await vi.advanceTimersByTimeAsync(1000);
    e.onUtteranceEnd(); // UtteranceEnd
    await vi.advanceTimersByTimeAsync(1000);
    e.onUtteranceEnd(); // 침묵 중 빈 is_final
    await vi.advanceTimersByTimeAsync(2499);
    expect(ended()).toBe(false);
    await vi.advanceTimersByTimeAsync(1); // 6초
    expect(ended()).toBe(true);
    e.dispose();
  });

  it("면접관 음성이 나기 전에 한 말이 늦게 도착해도 말을 끊거나 답변으로 받지 않는다", async () => {
    const { e, views, stop } = await speaking();
    e.onInterim("이전 답변의 꼬리", 9.2);
    e.onFinal({ text: "이전 답변의 꼬리", start: 9.2, end: 10.3, words: [] }); // 허용 오차(0.5초) 안에서 끝난 말
    expect(stop).not.toHaveBeenCalled();
    expect(views.at(-1)).toMatchObject({ phase: "speaking", answer: "", interim: "" });
    e.dispose();
  });

  it("질문 도중에 실제로 시작한 답변은 면접관을 멈추고 받아 적는다", async () => {
    const { e, views, stop } = await speaking();
    e.onInterim("네 저는", 10.8);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(views.at(-1)).toMatchObject({ phase: "listening", interim: "네 저는" });
    e.onFinal({ text: "네 저는 그렇게 생각합니다", start: 10.8, end: 12, words: [] });
    expect(views.at(-1)?.answer).toBe("네 저는 그렇게 생각합니다");
    e.dispose();
  });

  it("시각이 없는 중간 결과(WebSpeech)는 예전처럼 조기 답변으로 본다", async () => {
    const { e, views, stop } = await speaking();
    e.onInterim("네 저는");
    expect(stop).toHaveBeenCalledTimes(1);
    expect(views.at(-1)?.phase).toBe("listening");
    e.dispose();
  });

  it("듣는 중에 도착한 이전 발화의 확정 결과는 답변에 붙이지 않는다", async () => {
    const { e, views, finish, clock } = await speaking();
    clock.sec = 14;
    await finish();
    expect(views.at(-1)?.phase).toBe("listening");
    e.onFinal({ text: "이전 답변의 꼬리", start: 8, end: 9.6, words: [] });
    expect(views.at(-1)).toMatchObject({ answer: "", answering: false, endAt: null });
    e.onFinal({ text: "새 답변입니다", start: 14.5, end: 15.5, words: [] });
    expect(views.at(-1)?.answer).toBe("새 답변입니다");
    e.dispose();
  });

  it("문장이 끝나지 않은 채 멈추면 최대 두 번까지 더 기다린다", async () => {
    const { e, views, ended } = engine({ mic: mic(() => 1) });
    e.onFinal({ ...segment, text: "프로젝트를 진행했고" });
    // 처음부터 연장분까지 더한 실제 마감 시각을 알리고, 연장이 시작돼도 그 시각이 바뀌지 않는다
    const announced = performance.now() + 5000 + 2800 * 2;
    expect(views.at(-1)?.endAt).toBe(announced);
    await vi.advanceTimersByTimeAsync(5000 + 2800);
    expect(ended()).toBe(false);
    expect(views.at(-1)?.endAt).toBe(announced);
    await vi.advanceTimersByTimeAsync(2799);
    expect(ended()).toBe(false);
    await vi.advanceTimersByTimeAsync(1); // 여전히 미완성이어도 세 번은 미루지 않는다
    expect(ended()).toBe(true);
    e.dispose();
  });

  it("미룬 뒤 다시 말하면 다음 침묵에서 다시 두 번까지 미룰 수 있다", async () => {
    const { e, ended } = engine({ mic: mic(() => 1) });
    e.onFinal({ ...segment, text: "프로젝트를 진행했는데" });
    await vi.advanceTimersByTimeAsync(5000 + 1000);
    e.onFinal({ ...segment, text: "그래서" });
    await vi.advanceTimersByTimeAsync(5000 + 2800 * 2 - 1);
    expect(ended()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(ended()).toBe(true);
    e.dispose();
  });

  it("답변 마침 버튼과 최대 답변 시간은 미완성 문장이어도 미뤄지지 않는다", async () => {
    const a = engine();
    a.e.onFinal({ ...segment, text: "제가 맡은 역할은" });
    a.e.finishAnswer();
    expect(a.ended()).toBe(true);
    a.e.dispose();

    const b = engine({}, 3);
    b.e.onFinal({ ...segment, text: "제가 맡은 역할은" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(b.ended()).toBe(true);
    b.e.dispose();
  });

  it("endAt은 마감 타이머의 예정 시각을 따르고, 타이머가 없으면 null이다", async () => {
    const { e, views } = engine({ mic: mic(() => 1) });
    const t0 = performance.now();
    e.onInterim("답변");
    expect(views.at(-1)?.endAt).toBe(t0 + 5000);
    await vi.advanceTimersByTimeAsync(500);
    e.onFinal(segment);
    expect(views.at(-1)?.endAt).toBe(t0 + 500 + 5000);
    await vi.advanceTimersByTimeAsync(400);
    e.onUtteranceEnd(); // 마감을 당기지 않는다
    expect(views.at(-1)?.endAt).toBe(t0 + 500 + 5000);
    e.pause();
    expect(views.at(-1)).toMatchObject({ phase: "paused", endAt: null });
    e.resume();
    e.onFinal(segment);
    expect(views.at(-1)?.endAt).toBe(performance.now() + 5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(views.at(-1)).toMatchObject({ phase: "thinking", endAt: null });
    e.dispose();
  });

  it("재촉 대사 뒤에도 무응답이면 다음으로 넘어간다", async () => {
    const speak = vi.fn(async () => true);
    const { e, ended } = engine({ voice: { speak, stop() {}, preload: async () => {}, close() {} } });
    (e as unknown as { armNoAnswer: () => void }).armNoAnswer();
    await vi.advanceTimersByTimeAsync(14000);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(ended()).toBe(false);
    await vi.advanceTimersByTimeAsync(14000);
    expect(ended()).toBe(true);
    expect(speak).toHaveBeenCalledTimes(1);
    e.dispose();
  });

  it("재촉 대사는 lastQuestionEntry를 바꾸지 않는다", async () => {
    const { answers } = api(() => Response.json({ action: question("Q2") }));
    const { e } = engine({ mic: mic(() => 1) });
    await sayOf(e)(question("Q1"), "next");
    await vi.advanceTimersByTimeAsync(14000); // 재촉
    e.onFinal({ ...segment, start: 2, end: 3 });
    await vi.advanceTimersByTimeAsync(10000);
    expect(answers).toHaveLength(1);
    expect(answers[0].question).toBe("Q1");
    e.dispose();
  });

  it("자막은 새 질문의 소리가 날 때까지 이전 질문과 답변을 유지한다", async () => {
    const views: EngineView[] = [];
    let release = () => {};
    const e = new InterviewEngine({
      session: { id: "s1", plan: [], profile: { durationMin: 20, maxAnswerSec: 90, silenceToleranceSec: 5, interviewers: [{ id: "iv1", name: "면접관", voice: "Charon", pressure: 3, isLead: true }] } },
      mic: { now: () => 0, levels: [], setMuted() {}, startRecording() {}, close() {} },
      stt: { start: async () => {}, stop() {} },
      voice: {
        speak: (o: { onStart?: () => void }) =>
          new Promise<boolean>((resolve) => {
            release = () => {
              o.onStart?.();
              resolve(true);
            };
          }),
        stop() {},
        preload: async () => {},
        close() {},
      },
      avatars: null,
      face: null,
      onView: (v: EngineView) => views.push(v),
      onFinished() {},
    } as unknown as ConstructorParameters<typeof InterviewEngine>[0]);
    (e as unknown as { view: EngineView }).view.phase = "listening";
    e.onFinal(segment);
    expect(views.at(-1)?.answer).toBe("답변입니다");

    const say = (e as unknown as { say: (a: unknown, phase: string) => Promise<void> }).say.bind(e);
    const done = say({ speakerId: "iv1", say: "다음 질문", kind: "question", planId: null, waitMotion: "still", backchannel: false, end: false }, "next");
    await vi.advanceTimersByTimeAsync(0);
    expect(views.at(-1)).toMatchObject({ phase: "speaking", lastQuestion: "", answer: "답변입니다" });
    release();
    await done;
    expect(views.at(-1)).toMatchObject({ lastQuestion: "다음 질문", answer: "" });
    e.dispose();
  });

  it("voicedAt은 소리가 나기 전 null, 소리가 나면 시각, 다음 발화가 시작되면 다시 null", async () => {
    const s = await speaking({ lateStart: true });
    expect(s.views.at(-1)?.phase).toBe("speaking");
    expect(s.views.at(-1)?.voicedAt).toBeNull();
    s.start();
    expect(s.views.at(-1)?.voicedAt).toBe(11);
    await s.finish();
    void sayOf(s.e)(question("Q2"), "next");
    await vi.advanceTimersByTimeAsync(0);
    expect(s.views.at(-1)?.phase).toBe("speaking");
    expect(s.views.at(-1)?.voicedAt).toBeNull();
    s.e.dispose();
  });

  it("면접관 발화가 끝나면 다음 차례 면접관의 아바타를 연결해 둔다", async () => {
    const retain = vi.fn(async () => {});
    const session = {
      id: "s1",
      plan: [],
      profile: {
        durationMin: 20,
        maxAnswerSec: 90,
        silenceToleranceSec: 5,
        interviewers: [
          { id: "iv1", name: "주", voice: "Charon", pressure: 3, isLead: true },
          { id: "iv2", name: "부", voice: "Kore", pressure: 3, isLead: false },
        ],
      },
    };
    const e = new InterviewEngine({
      session,
      mic: { now: () => 0, levels: [], setMuted() {}, startRecording() {}, close() {} },
      stt: { start: async () => {}, stop() {} },
      voice: { speak: async () => true, stop() {}, preload: async () => {}, close() {} },
      avatars: { retain, ensure: async () => true, closeAll: async () => {} },
      face: null,
      onView() {},
      onFinished() {},
    } as unknown as ConstructorParameters<typeof InterviewEngine>[0]);
    const say = (e as unknown as { say: (a: unknown, phase: string) => Promise<void> }).say.bind(e);
    await say({ speakerId: "iv1", say: "질문", kind: "question", planId: null, waitMotion: "nod", backchannel: false, end: false }, "next");
    expect((retain.mock.calls.at(-1) as unknown as [string[]])[0][0]).toBe("iv2");
    e.dispose();
  });
});

describe("looksUnfinished", () => {
  it.each([
    "프로젝트를 진행했는데.",
    "성능을 개선하고",
    "데이터를 수집해서,",
    "일정이 밀렸지만",
    "문제가 생기면",
    "그 이유는",
    "서버 구조를",
    "배포했습니다. 그리고",
    "그렇게 한 이유는 음...",
    "그 일정 때문에",
  ])("끝나지 않은 말: %s", (text) => expect(looksUnfinished(text)).toBe(true));

  it.each(["프로젝트를 진행했습니다.", "그렇게 생각해요", "맞죠?", "네", "잘 모르겠습니다", "이상입니다.", ""])(
    "끝난 말: %s",
    (text) => expect(looksUnfinished(text)).toBe(false),
  );
});

const words = (text: string, start: number, end: number) => ({ text, start, end, words: [{ word: text, start, end }] });

/** 질문 "Q1"을 이미 한 상태로 둔다 */
const asking = (e: InterviewEngine) => {
  (e as unknown as { lastQuestionEntry: unknown }).lastQuestionEntry = { speaker: "iv1", text: "Q1", at: 0, kind: "question" };
};

describe("생각 중 이어 말하기", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** 첫 답변 "첫 부분"(1~2초)이 끝나 director 응답을 기다리는 상태. resolve로 응답을 돌려준다 */
  async function thinking() {
    let resolve = (_r: Response) => {};
    const { answers, turns } = api(() => new Promise<Response>((r) => (resolve = r)));
    const starts: (() => void)[] = [];
    const speak = vi.fn((o: { text: string; onStart?: () => void }) => {
      if (o.onStart) starts.push(o.onStart);
      return new Promise<boolean>(() => {});
    });
    const t0 = performance.now();
    const ctx = engine({ mic: mic(() => (performance.now() - t0) / 1000), voice: { speak, stop() {}, preload: async () => {}, close() {} } });
    asking(ctx.e);
    await vi.advanceTimersByTimeAsync(2000);
    ctx.e.onFinal(words("첫 부분", 1, 2));
    await vi.advanceTimersByTimeAsync(5000); // 2 + 5 = 7초에 마감
    expect(ctx.views.at(-1)?.phase).toBe("thinking");
    return { ...ctx, speak, starts, answers, turns, resolve: (a: unknown) => resolve(Response.json({ action: a })) };
  }

  it("thinking 중 질문 이후의 확정 단어가 오면 listening으로 돌아가 답변을 이어 붙인다", async () => {
    const { e, views } = await thinking();
    e.onFinal(words("이어서", 8, 9));
    expect(views.at(-1)).toMatchObject({ phase: "listening", answer: "첫 부분 이어서" });
    e.dispose();
  });

  it("첫 인사를 기다리는 중의 말은 답변으로 이어 받지 않는다", async () => {
    api(() => new Promise<Response>(() => {}));
    const { e, views } = engine({ mic: mic(() => 3) });
    void e.start();
    await vi.advanceTimersByTimeAsync(0);
    e.onFinal(words("안녕하세요 반갑습니다", 1, 2.5));
    expect(views.at(-1)?.phase).toBe("thinking");
    e.dispose();
  });

  it("다음 질문 소리가 나기 전에 이어 말하면 그 발화를 멈추고 답변을 이어 받는다", async () => {
    const { answers } = api(() => Response.json({ action: question("Q2") }));
    let lateStart = () => {};
    const stop = vi.fn();
    const t0 = performance.now();
    const { e, views } = engine({
      mic: mic(() => (performance.now() - t0) / 1000),
      voice: {
        speak: (o: { onStart?: () => void }) => ((lateStart = () => o.onStart?.()), new Promise<boolean>(() => {})), // TTS 준비 중
        stop,
        preload: async () => {},
        close() {},
      },
    });
    asking(e);
    await vi.advanceTimersByTimeAsync(2000);
    e.onFinal(words("첫 부분", 1, 2));
    await vi.advanceTimersByTimeAsync(5100); // 7초 마감 → Q2를 말하려는 중(소리 전)
    expect(views.at(-1)?.phase).toBe("speaking");
    // 첫 단어는 Q2 발화를 시작하기 전(생각 중)에 시작했다
    e.onFinal({ text: "그리고 덧붙이면", start: 6.5, end: 7.8, words: [{ word: "그리고", start: 6.5, end: 6.9 }, { word: "덧붙이면", start: 7.2, end: 7.8 }] });
    expect(stop).toHaveBeenCalled();
    expect(views.at(-1)).toMatchObject({ phase: "listening", answer: "첫 부분 그리고 덧붙이면" });
    lateStart(); // 멈춘 뒤 늦게 온 onStart는 무시한다
    await vi.advanceTimersByTimeAsync(0);
    expect(answers).toHaveLength(0);
    expect(views.at(-1)?.phase).toBe("listening");
    const internals = e as unknown as { transcript: { text: string }[]; lastQuestionEntry: { text: string } };
    expect(internals.transcript.some((t) => t.text === "Q2")).toBe(false);
    expect(internals.lastQuestionEntry.text).toBe("Q1");
    e.dispose();
  });

  it("다음 질문 소리 전에 중간 결과가 먼저 와서 이어 받아도 뒤따른 확정 결과의 단어를 버리지 않는다", async () => {
    const { answers } = api(() => Response.json({ action: question("Q2") }));
    const t0 = performance.now();
    const { e, views } = engine({
      mic: mic(() => (performance.now() - t0) / 1000),
      voice: { speak: () => new Promise<boolean>(() => {}), stop() {}, preload: async () => {}, close() {} },
    });
    asking(e);
    await vi.advanceTimersByTimeAsync(2000);
    e.onFinal(words("첫 부분", 1, 2));
    await vi.advanceTimersByTimeAsync(5100); // Q2를 말하려는 중(소리 전, 7초쯤)
    expect(views.at(-1)?.phase).toBe("speaking");
    e.onInterim("그리고 덧붙이면", 6.5); // Deepgram은 중간 결과가 먼저 온다
    expect(views.at(-1)?.phase).toBe("listening");
    e.onFinal({ text: "그리고 덧붙이면", start: 6.5, end: 7.8, words: [{ word: "그리고", start: 6.5, end: 6.9 }, { word: "덧붙이면", start: 7.2, end: 7.8 }] });
    expect(views.at(-1)?.answer).toBe("첫 부분 그리고 덧붙이면");
    expect(answers).toHaveLength(0);
    e.dispose();
  });

  it("thinking 중 '네' 한마디는 답변을 다시 열지 않는다", async () => {
    const { e, views } = await thinking();
    e.onFinal(words("네", 8, 8.3));
    expect(views.at(-1)?.phase).toBe("thinking");
    e.dispose();
  });

  it("이어 말하면 대기 중이던 director 응답은 버린다", async () => {
    const { e, speak, resolve } = await thinking();
    e.onFinal(words("이어서", 8, 9));
    speak.mockClear(); // 답변 직후 맞장구는 뺀다
    resolve(question("Q2"));
    await vi.advanceTimersByTimeAsync(100);
    expect(speak).toHaveBeenCalledTimes(0);
    e.dispose();
  });

  it("답변은 다음 면접관 음성이 시작될 때 기록된다", async () => {
    const { e, answers, starts, resolve } = await thinking();
    expect(answers).toHaveLength(0);
    resolve(question("Q2"));
    await vi.advanceTimersByTimeAsync(100);
    expect(answers).toHaveLength(0);
    starts.at(-1)?.();
    expect(answers).toHaveLength(1);
    expect(answers[0].answer).toBe("첫 부분");
    e.dispose();
  });

  it("director에는 기록 전 답변도 함께 보낸다", async () => {
    const { e, turns } = await thinking();
    expect((turns[0] as unknown as { transcript: { text: string }[] }).transcript.at(-1)?.text).toBe("첫 부분");
    e.dispose();
  });

  it("이어 말한 뒤 최대 답변 시간은 처음 시작 기준", async () => {
    const t0 = performance.now();
    const { turns } = api(() => new Promise<Response>(() => {}));
    const { e, views } = engine({ mic: mic(() => (performance.now() - t0) / 1000) }, 10);
    asking(e);
    await vi.advanceTimersByTimeAsync(1000);
    e.onFinal(words("첫 부분", 0.8, 1)); // 시작 0초(0.8 - 여유 0.8)
    await vi.advanceTimersByTimeAsync(5000); // 6초에 마감
    expect(views.at(-1)?.phase).toBe("thinking");
    await vi.advanceTimersByTimeAsync(500);
    e.onFinal(words("이어서", 5.5, 6.5));
    expect(views.at(-1)?.phase).toBe("listening");
    await vi.advanceTimersByTimeAsync(3499);
    expect(views.at(-1)?.phase).toBe("listening");
    await vi.advanceTimersByTimeAsync(1); // 10초
    expect(turns.at(-1)?.phase).toBe("timeout");
    e.dispose();
  });
});

describe("끼어들기 판정", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const w = (word: string, start: number, end = start + 0.3) => ({ word, start, end });
  const seg = (ws: { word: string; start: number; end: number }[]) => ({ text: ws.map((x) => x.word).join(" "), start: ws[0].start, end: ws.at(-1)!.end, words: ws });

  it("freshWords는 질문 시작 + 0.5초 이후에 시작한 단어만 남긴다", () => {
    expect(freshWords([w("a", 9.8), w("b", 10.6), w("c", 11)], 10).map((x) => x.word)).toEqual(["b", "c"]);
  });

  it("isBargeIn: 맞장구·습관어 한마디는 아니고, 2어절 이상이나 1초 이상 이어진 말은 끼어들기", () => {
    expect(isBargeIn([w("네", 0)], "네")).toBe(false);
    expect(isBargeIn([w("음", 0)], "음")).toBe(false);
    expect(isBargeIn([w("제가", 0), w("생각하기로는", 0.4)], "제가 생각하기로는")).toBe(true);
    expect(isBargeIn([w("프로젝트", 0, 1.2)], "프로젝트")).toBe(true);
    expect(isBargeIn([], "제가 생각하기로는")).toBe(true);
    expect(isBargeIn([], "프로젝트")).toBe(false);
  });

  it("질문 음성 중 '네' 한마디는 질문을 끊지 않는다", async () => {
    const { e, views, stop } = await speaking();
    e.onInterim("네", 10.8);
    e.onFinal({ text: "네", start: 10.8, end: 11, words: [w("네", 10.8, 11)] });
    expect(stop).not.toHaveBeenCalled();
    expect(views.at(-1)?.phase).toBe("speaking");
    e.dispose();
  });

  it("소리 시작 전에는 끼어들기를 받지 않는다", async () => {
    const { e, stop } = await speaking({ lateStart: true });
    e.onFinal(seg([w("제가", 10.8), w("생각하기로는", 11.1)]));
    expect(stop).not.toHaveBeenCalled();
    e.dispose();
  });

  it("시작 시각이 질문 전인 확정 결과는 앞쪽 단어만 버린다", async () => {
    const { e, views, stop } = await speaking();
    e.onFinal(seg([w("꼬리", 9.5), w("제가", 10.7), w("맡았습니다", 11)]));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(views.at(-1)?.answer).toBe("제가 맡았습니다");
    e.dispose();
  });

  it("onSpeechStart가 질문 전 시각이면 무시한다", async () => {
    const { e, stop, levels } = await speaking();
    levels.push([11, -20]);
    e.onSpeechStart(9.9);
    await vi.advanceTimersByTimeAsync(1500);
    expect(stop).not.toHaveBeenCalled();
    e.dispose();
  });

  it("onSpeechStart는 1초 뒤에도 말소리가 이어질 때만 면접관을 멈춘다", async () => {
    const short = await speaking();
    short.levels.push([11, -20]);
    short.e.onSpeechStart(10.8);
    short.levels.push([12, -70]); // "네" 한마디 뒤 조용해졌다
    await vi.advanceTimersByTimeAsync(1000);
    expect(short.stop).not.toHaveBeenCalled();
    short.e.dispose();

    const long = await speaking();
    long.levels.push([11, -20]);
    long.e.onSpeechStart(10.8);
    long.levels.push([12, -25]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(long.stop).toHaveBeenCalledTimes(1);
    expect(long.views.at(-1)?.phase).toBe("listening");
    long.e.dispose();
  });

  it("마무리 질문과 마지막 인사는 끊지 않는다", async () => {
    const { e, stop } = await speaking({ kind: "closing" });
    e.onFinal(seg([w("제가", 10.8), w("궁금한", 11.1)]));
    expect(stop).not.toHaveBeenCalled();
    e.dispose();
  });

  it("마지막 질문 답변이 최대 시간을 넘겨 farewell로 가면 끊긴 답변으로 기록하지 않는다", async () => {
    const { answers, turns } = api(() => Response.json({ action: question("감사합니다") }));
    const { e } = engine({ mic: mic(() => 1) }, 2);
    (e as unknown as { closingAsked: boolean }).closingAsked = true;
    e.onFinal({ text: "궁금한 점이 있습니다", start: 1, end: 2, words: [] });
    await vi.advanceTimersByTimeAsync(2500);
    expect(turns[0].phase).toBe("farewell");
    expect(answers).toHaveLength(1);
    expect(answers[0].interrupted).toBe(false);
    e.dispose();
  });

  it("마지막 질문 답변은 길어도 timeout 대신 farewell", async () => {
    const { turns } = api();
    const { e } = engine();
    (e as unknown as { closingAsked: boolean }).closingAsked = true;
    e.onFinal({ text: "궁금한 점이 있습니다", start: 1, end: 2, words: [] });
    await (e as unknown as { onAnswerDone: (r: string) => Promise<void> }).onAnswerDone("timeout");
    expect(turns[0].phase).toBe("farewell");
    e.dispose();
  });

  it("WebSpeech의 지어낸 단어 시각으로는 앞 단어를 버리지 않는다", async () => {
    const { e, views } = engine({ mic: mic(() => 10), stt: { kind: "webspeech", start: async () => {}, stop() {} } });
    await sayOf(e)(question("Q1"), "next"); // 소리 없이 끝남 → 질문 시각 10초
    // webspeech.ts처럼 segStart(질문 전)부터 끝까지 균등 분할한 단어 시각
    e.onFinal({ text: "저는 백엔드를 맡았습니다", start: 9, end: 12, words: [w("저는", 9, 10), w("백엔드를", 10, 11), w("맡았습니다", 11, 12)] });
    expect(views.at(-1)?.answer).toBe("저는 백엔드를 맡았습니다");
    e.dispose();
  });

  it("마지막 인사(end)는 끊지 않는다", async () => {
    const { e, stop } = await speaking({ end: true });
    e.onFinal(seg([w("제가", 10.8), w("궁금한", 11.1)]));
    expect(stop).not.toHaveBeenCalled();
    e.dispose();
  });
});

describe("재질문과 질문 다시 듣기", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const c = (word: string, confidence: number) => ({ word, start: 0, end: 0.3, confidence });

  it("isUnclearAnswer", () => {
    expect(isUnclearAnswer("음", [])).toBe(true);
    expect(isUnclearAnswer("어 그", [])).toBe(true);
    expect(isUnclearAnswer("네 맞습니다", [])).toBe(false);
    expect(isUnclearAnswer("백엔드 개발을 했습니다", [c("백엔드", 0.3), c("개발을", 0.4)])).toBe(true);
    expect(isUnclearAnswer("백엔드 개발을 했습니다", [{ word: "백엔드", start: 0, end: 0.3 }])).toBe(false);
  });

  it("isUnclearAnswer: 영문·숫자도 길이에 센다", () => {
    expect(isUnclearAnswer("SQL", [])).toBe(false);
    expect(isUnclearAnswer("3년", [])).toBe(false);
    expect(isUnclearAnswer("Redis요", [])).toBe(false);
    expect(isUnclearAnswer("음", [])).toBe(true);
    expect(isUnclearAnswer("어 그", [])).toBe(true);
  });

  it("isRepeatRequest", () => {
    expect(isRepeatRequest("죄송한데 다시 한번 말씀해 주시겠어요?")).toBe(true);
    expect(isRepeatRequest("질문을 다시 해주실 수 있나요")).toBe(true);
    expect(isRepeatRequest("잘 못 들었습니다")).toBe(true);
    expect(isRepeatRequest("다시 말하면 저는 백엔드를 맡았고 캐시를 설계했습니다")).toBe(false);
  });

  /** "Q1"을 묻고 듣는 중. say()로 나간 대사와 API 호출을 모은다. 한 답변의 마감은 길어야 13초 안(미완성 연장 포함) */
  async function asked() {
    const net = api(() => Response.json({ action: question("Q2") }));
    const speak = vi.fn(async (_o: { text: string }) => true);
    const ctx = engine({ mic: mic(() => 1), voice: { speak, stop() {}, preload: async () => {}, close() {} } });
    await sayOf(ctx.e)(question("Q1"), "next");
    speak.mockClear();
    const said = () => speak.mock.calls.map((call) => call[0].text);
    return { ...ctx, ...net, said };
  }

  it("알아듣기 어려운 답변이면 기록하지 않고 같은 면접관이 다시 묻는다", async () => {
    const { e, said, answers, turns } = await asked();
    e.onFinal({ text: "음", start: 2, end: 2.3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(said()).toEqual([REASK_LINE]);
    expect(answers).toHaveLength(0);
    expect(turns).toHaveLength(0);
    e.onFinal({ text: "백엔드 개발을 맡았습니다", start: 3, end: 4, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(answers).toHaveLength(1);
    expect(answers[0].question).toBe("Q1");
    e.dispose();
  });

  it("재질문은 질문당 한 번만", async () => {
    const { e, said, turns } = await asked();
    e.onFinal({ text: "음", start: 2, end: 2.3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    e.onFinal({ text: "음", start: 3, end: 3.3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(said().filter((t) => t === REASK_LINE)).toHaveLength(1);
    expect(turns).toHaveLength(1);
    e.dispose();
  });

  it("첫 인사(자기소개)에 대한 알아듣기 어려운 답변도 다시 묻는다", async () => {
    const net = api(() => Response.json({ action: question("Q2") }));
    const speak = vi.fn(async (_o: { text: string }) => true);
    const { e } = engine({ mic: mic(() => 1), voice: { speak, stop() {}, preload: async () => {}, close() {} } });
    await sayOf(e)(question("안녕하세요, 자기소개 부탁드립니다", "greeting"), "opening");
    speak.mockClear();
    e.onFinal({ text: "음", start: 2, end: 2.3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(speak.mock.calls.map((call) => call[0].text)).toEqual([REASK_LINE]);
    expect(net.answers).toHaveLength(0);
    e.dispose();
  });

  it("view.reaction은 재질문이면 reask, 다시 듣기면 repeat, 다음 질문에서 null", async () => {
    const { e, views } = await asked();
    e.onFinal({ text: "음", start: 2, end: 2.3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(views.findLast((v) => v.phase === "speaking")?.reaction).toBe("reask");
    e.onFinal({ text: "다시 말씀해 주시겠어요", start: 3, end: 4, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(views.findLast((v) => v.phase === "speaking")?.reaction).toBe("repeat");
    e.onFinal({ text: "백엔드 개발을 맡았습니다", start: 5, end: 6, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    const last = views.findLast((v) => v.phase === "speaking");
    expect(last?.lastQuestion).toBe("Q2");
    expect(last?.reaction).toBeNull();
    e.dispose();
  });

  it("질문 다시 듣기 요청이면 같은 질문을 다시 말한다", async () => {
    const { e, said, answers, turns } = await asked();
    e.onFinal({ text: "다시 말씀해 주시겠어요", start: 2, end: 3, words: [] });
    await vi.advanceTimersByTimeAsync(13000);
    expect(said()).toEqual(["네, 다시 말씀드리면 Q1"]);
    expect(turns).toHaveLength(0);
    expect(answers).toHaveLength(0);
    e.dispose();
  });
});

describe("즉시 맞장구", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("압박 4 이상 면접관도 '네.' 한마디는 한다", async () => {
    const speak = vi.fn(async (_o: { text: string }) => true);
    const { e } = engine({ mic: mic(() => 1), voice: { speak, stop() {}, preload: async () => {}, close() {} } });
    (e as unknown as { d: { session: PublicSession } }).d.session.profile.interviewers[0].pressure = 5;
    e.onFinal({ text: "백엔드 개발을 맡았습니다", start: 0, end: 1, words: [] });
    await vi.advanceTimersByTimeAsync(5000);
    expect(speak.mock.calls.map((c) => c[0].text)).toEqual(["네."]);
    e.dispose();
  });
});

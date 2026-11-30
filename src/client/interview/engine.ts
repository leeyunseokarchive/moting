"use client";

import { BACKCHANNELS, nextSpeaker } from "@/lib/interviewers";
import type {
  AnswerRecord,
  DirectorAction,
  Interviewer,
  TranscriptEntry,
  WaitMotion,
  WordTiming,
} from "@/lib/types";
import type { PublicSession } from "@/client/api";
import type { AvatarManager } from "../avatar/simli";
import type { MicCapture } from "../audio/mic";
import { paperFlip, penScratch } from "../audio/sfx";
import type { InterviewerVoice } from "../audio/voice";
import { faceMetrics, voiceMetrics } from "../metrics";
import type { FinalSegment, Stt } from "../stt";
import type { FaceTracker } from "../vision/face";

export type EnginePhase =
  | "ready"
  | "speaking"
  | "listening"
  | "thinking"
  | "paused"
  | "finishing"
  | "ended"
  | "error";

export type EngineView = {
  phase: EnginePhase;
  speakerId: string | null;
  questionKind?: TranscriptEntry["kind"];
  motions: Record<string, WaitMotion>;
  elapsedSec: number;
  answering: boolean;
  /** 화면에 보여줄 마지막 질문(자막 켰을 때만 사용) */
  lastQuestion: string;
  /** 이번 질문에 대해 확정된 답변 */
  answer: string;
  interim: string;
  /** 침묵이 이어지면 답변을 끝으로 볼 시각(performance.now() 기준). 예정이 없으면 null */
  endAt: number | null;
  notice: string | null;
  /** 지금 발화가 재질문·질문 다시 듣기인지. 발화마다 새로 정한다 */
  reaction: "reask" | "repeat" | null;
  /** 지금 발화의 소리가 실제로 나기 시작한 mic 시각(초). 새 발화가 시작되면 null */
  voicedAt: number | null;
};

type Deps = {
  session: PublicSession;
  mic: MicCapture;
  stt: Stt;
  voice: InterviewerVoice;
  avatars: AvatarManager | null;
  face: FaceTracker | null;
  onView: (v: EngineView) => void;
  onFinished: (id: string) => void;
};

const MIN_SILENCE_SEC = 4.5; // 마지막 단어 뒤 최소 이만큼 침묵해야 답변 끝으로 본다
const NO_ANSWER_MS = 14000; // 질문 후 이만큼 말이 없으면 재촉
const PREROLL_SEC = 0.8; // 질문 끝나기 직전 성급하게 시작한 첫 음절이 잘리지 않도록 여유분 확보
const UNFINISHED_EXTRA_MS = 2800; // 말이 문장 중간에서 멈췄을 때 더 기다리는 시간
const MAX_UNFINISHED_EXTENSIONS = 2; // 새 단어 없이 미룰 수 있는 횟수
// 면접관 음성이 나기 시작한 뒤 이만큼까지 끝난 말도 이전 답변의 꼬리로 본다.
// STT 단어 시각·시계 맞춤 오차(0.1~0.3초)를 덮고, 질문이 나온 지 0.5초 안에 그 질문에 답할 수는 없기 때문
const STALE_TOL_SEC = 0.5;

const FILLERS = new Set(["음", "어", "그", "저", "아", "뭐", "이제", "약간"]);
const ACKS = new Set(["네", "예", "넵", "응", "아", "음"]); // 질문을 듣는 중 나오는 맞장구
const BARGE_IN_MS = 800; // 면접관 소리가 난 뒤 이만큼은 끼어들기를 받지 않는다(에코·반사적 맞장구)
const CONNECTIVES = new Set(["그리고", "그래서", "그런데", "근데", "하지만", "그러나", "그러면", "그래도", "그러니까", "왜냐하면", "또", "또는", "및"]);
// 연결 어미(~고, ~며, ~서, ~는데, ~지만, ~면, ~니까 …)와 조사(은/는/이/가/을/를/에/의/와/과/도/로/만 …)
const OPEN_ENDING = /(고|며|서|데|지만|면|니까|거나|려고|도록|다가|위해|대해|통해|은|는|이|가|을|를|에|의|와|과|도|로|만|랑|에게|한테|부터|까지|보다|처럼)$/;

/**
 * 답변이 문장 중간에서 멈춘 것처럼 보이는지. 마지막 어절의 끝 글자만 본다.
 * 한계: 형태소 분석이 아니라서 "결과", "정도"처럼 조사·어미와 같은 글자로 끝나는 명사는 미완성으로 잘못 보고(대기만 길어진다),
 * 명사로 뚝 끊긴 문장("제가 맡은 역할")은 잡지 못한다.
 */
export function looksUnfinished(text: string): boolean {
  // punctuate가 문장 중간에도 마침표를 붙일 수 있어 끝 문장부호는 떼고 본다
  const last = text.replace(/[\s.,!?…~]+$/, "").split(/\s+/).at(-1) ?? "";
  if (!last) return false;
  if (FILLERS.has(last) || CONNECTIVES.has(last)) return true;
  return last.length >= 2 && OPEN_ENDING.test(last);
}

/** 지금부터 답변 마감까지 남은 ms. 마감 = 마지막 단어 끝 + max(침묵 허용, 4.5초) */
export function answerDeadlineMs(lastWordEndSec: number, nowSec: number, silenceToleranceSec: number): number {
  return Math.max(0, (lastWordEndSec + Math.max(silenceToleranceSec, MIN_SILENCE_SEC) - nowSec) * 1000);
}

/** 질문 음성이 나기 시작한 뒤(+오차)에 시작한 단어만. 그 전 단어는 이전 답변의 꼬리다 */
export function freshWords(words: WordTiming[], spokeAtSec: number): WordTiming[] {
  return words.filter((w) => w.start >= spokeAtSec + STALE_TOL_SEC);
}

/**
 * 면접관 말을 끊을 만한 발화인지. 맞장구·습관어만 있으면 아니고, 2어절 이상이거나 1초 이상 이어지면 끼어들기.
 * 단어 시각이 없으면 어절 수만 본다
 */
export function isBargeIn(words: WordTiming[], text: string): boolean {
  const tokens = text.replace(/[.,!?…~]/g, " ").split(/\s+/).filter(Boolean);
  if (tokens.every((t) => ACKS.has(t) || FILLERS.has(t))) return false;
  if (tokens.length >= 2) return true;
  return words.length > 0 && words.at(-1)!.end - words[0].start >= 1.0;
}

export const REASK_LINE = "죄송합니다, 잘 못 들었는데 다시 한번 말씀해 주시겠어요?";

/** 알아듣기 어려운 답변인지: 습관어·문장부호를 뺀 한글·영문·숫자가 2자 미만이거나, 단어 confidence 평균이 0.45 미만 */
export function isUnclearAnswer(text: string, words: WordTiming[]): boolean {
  const syllables = text
    .split(/\s+/)
    .map((t) => t.replace(/[^가-힣a-zA-Z0-9]/g, ""))
    .filter((t) => !FILLERS.has(t))
    .join("").length;
  if (syllables < 2) return true;
  const scored = words.filter((w) => w.confidence !== undefined);
  return scored.length > 0 && scored.reduce((sum, w) => sum + w.confidence!, 0) / scored.length < 0.45;
}

/** 질문을 다시 해 달라는 짧은 요청인지 */
export function isRepeatRequest(text: string): boolean {
  return text.replace(/\s/g, "").length <= 20 && /다시.*(말씀|한\s?번)|질문.*다시|못\s?들었|잘\s?안\s?들|뭐라고\s?하셨/.test(text);
}

export class InterviewEngine {
  private d: Deps;
  private view: EngineView;
  private transcript: TranscriptEntry[] = [];
  private answers: AnswerRecord[] = [];
  private segments: FinalSegment[] = [];
  private lastQuestionEntry: TranscriptEntry | null = null;
  private questionEndSec = 0;
  private answerStartSec: number | null = null;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private endDeadline = 0;
  private extensions = 0; // 이번 침묵에서 마감을 미룬 횟수
  private noAnswerTimer: ReturnType<typeof setTimeout> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private elapsedBase = 0;
  private resumedAt = 0;
  private closingAsked = false;
  private farewellDone = false;
  private nudged = false;
  private reasked = false; // 이번 질문에 이미 다시 말해 달라고 했는지
  private interruptedThisAnswer = false;
  private stopped = false;
  private pendingPosts: Promise<unknown>[] = [];
  private turnSeq = 0;
  private speakingStartedAt = 0;
  private spokeAtSec = 0; // 지금 면접관 음성이 나기 시작한 시각(mic.now() 기준, 초)
  private audioStarted = false; // 지금 발화의 소리가 실제로 나기 시작했는지
  private uninterruptible = false; // 마무리 질문·마지막 인사는 끊지 않는다
  // 끝난 답변. 다음 면접관 음성이 실제로 나기 시작할 때 기록한다(그 전에 이어 말하면 버린다)
  private pendingAnswer: { entry: TranscriptEntry; record: AnswerRecord } | null = null;

  constructor(deps: Deps) {
    this.d = deps;
    this.view = {
      phase: "ready",
      speakerId: null,
      motions: Object.fromEntries(deps.session.profile.interviewers.map((i) => [i.id, "still" as WaitMotion])),
      elapsedSec: 0,
      answering: false,
      lastQuestion: "",
      answer: "",
      interim: "",
      endAt: null,
      notice: null,
      reaction: null,
      voicedAt: null,
    };
  }

  /* ───────── 공개 API ───────── */

  async start() {
    this.d.mic.startRecording();
    this.resumedAt = performance.now();
    this.clock = setInterval(() => this.emit({ elapsedSec: this.elapsed() }), 500);
    await this.d.stt.start();
    if (this.d.face) {
      const video = document.getElementById("self-video") as HTMLVideoElement | null;
      if (video) this.d.face.start(video, () => this.d.mic.now());
    }
    // 맞장구를 미리 받아 둔다(지연 없이 재생하기 위해)
    for (const iv of this.panel) for (const b of BACKCHANNELS.slice(0, 2)) void this.d.voice.preload(iv.voice, b);
    this.retainAvatars(this.lead.id);
    await this.turn("opening");
  }

  pause() {
    if (this.view.phase !== "listening") return;
    this.clearTimers();
    this.elapsedBase = this.elapsed();
    this.resumedAt = 0;
    this.d.mic.setMuted(true);
    this.emit({ phase: "paused" });
  }

  resume() {
    if (this.view.phase !== "paused") return;
    this.resumedAt = performance.now();
    this.d.mic.setMuted(false);
    this.emit({ phase: "listening" });
    this.armNoAnswer();
  }

  /** 지원자가 나가기를 눌렀을 때 */
  async leave() {
    if (this.stopped) return;
    this.d.voice.stop(this.view.speakerId ?? undefined);
    await this.finish();
  }

  setMicMuted(muted: boolean) {
    this.d.mic.setMuted(muted);
  }

  /** 지원자가 직접 답변 완료 버튼을 눌렀을 때 즉시 다음 차례로 넘긴다 */
  finishAnswer() {
    if (this.stopped || this.view.phase !== "listening") return;
    this.flushInterim();
    if (this.segments.length === 0) return;
    void this.onAnswerDone("normal");
  }

  private flushInterim() {
    const trailing = this.view.interim.trim();
    if (!trailing) return;
    const now = this.d.mic.now();
    const tokens = trailing.split(/\s+/);
    const start = this.segments.at(-1)?.end ?? this.answerStartSec ?? Math.max(0, now - tokens.length * 0.3);
    const step = Math.max(0.15, (now - start) / Math.max(1, tokens.length));
    this.segments.push({
      text: trailing,
      start,
      end: now,
      words: tokens.map((w, i) => ({ word: w, start: start + i * step, end: start + (i + 1) * step })),
    });
    this.emit({ answer: this.answerText, interim: "" });
  }

  private get answerText(): string {
    return this.segments.map((s) => s.text).join(" ").trim();
  }

  /* ───────── STT 이벤트 ───────── */

  onSpeechStart = (atSec?: number) => {
    if (this.stale(atSec) || !this.canBargeIn()) return;
    // 면접관이 말하는 중 지원자가 말을 시작하고 1초 뒤에도 이어 말하고 있으면 멈춘다("네" 한마디로는 끊지 않는다).
    // 그 전에 중간 결과가 끼어들기로 판정되면 그쪽이 먼저 멈춘다
    setTimeout(() => {
      const loud = this.d.mic.levels.at(-1)?.[1] ?? -100;
      if (loud > -44 && this.canBargeIn()) this.bargeIn();
    }, 1000);
  };

  /** 면접관 음성이 나기 전에 한 말(이전 답변의 꼬리)이 뒤늦게 도착한 것인지. 시각이 없으면 판단하지 않는다 */
  private stale(sec?: number): boolean {
    return sec !== undefined && sec < this.freshFromSec();
  }

  /** 다음 질문 음성을 준비 중(소리 나기 전)이고 기록 전 답변이 있어 이어 말하기로 되돌릴 수 있는지 */
  private get beforeNextAudio(): boolean {
    return this.view.phase === "speaking" && !this.audioStarted && this.pendingAnswer !== null;
  }

  /** 이 시각 이후의 말만 새 말로 본다. 다음 질문 소리가 나기 전이면 앞 답변 끝 이후가 이어 말한 부분이다 */
  private freshFromSec(): number {
    return this.beforeNextAudio ? (this.segments.at(-1)?.end ?? 0) : this.spokeAtSec + STALE_TOL_SEC;
  }

  /**
   * 다음 질문을 기다리는 중(또는 그 음성이 나기 전)에 지원자가 말을 이으면 대기 중인 응답·발화를 버리고 같은 답변으로 이어 받는다.
   * 맞장구("네"), 시각을 모르는 결과(WebSpeech 중간 결과), 이미 받은 말의 늦은 결과(답변 마침 버튼 뒤 등)는 이어 받지 않는다
   */
  private reopenAnswer(startSec: number | undefined, real: boolean): boolean {
    const waiting = this.view.phase === "thinking" || this.beforeNextAudio;
    // 질문이 아직 없으면(첫 인사 대기 중) 이어 받을 답변도 없다
    if (!waiting || this.stopped || !this.lastQuestionEntry || this.interruptedThisAnswer || startSec === undefined || !real) return false;
    if (startSec < (this.segments.at(-1)?.end ?? -Infinity)) return false;
    if (this.view.phase === "speaking" && this.view.speakerId) this.d.voice.stop(this.view.speakerId);
    this.turnSeq++;
    this.pendingAnswer = null;
    this.emit({ phase: "listening", speakerId: null, answering: true });
    if (this.answerStartSec !== null) this.armMaxAnswer();
    return true;
  }

  /** 면접관 음성을 지금 끊어도 되는지: 소리가 난 지 800ms가 지났고 마무리 질문·마지막 인사가 아닐 때 */
  private canBargeIn(): boolean {
    return (
      !this.stopped &&
      this.view.phase === "speaking" &&
      Boolean(this.view.speakerId) &&
      this.audioStarted &&
      !this.uninterruptible &&
      performance.now() - this.speakingStartedAt > BARGE_IN_MS
    );
  }

  private bargeIn() {
    if (this.view.speakerId) this.d.voice.stop(this.view.speakerId);
    this.toListening(false);
  }

  private ensureListeningFromEarlySpeech(real: boolean): boolean {
    if (this.view.phase === "listening") return true;
    if (real && this.canBargeIn()) {
      this.bargeIn();
      return true;
    }
    return false;
  }

  onInterim = (text: string, startSec?: number) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (this.stale(startSec)) return;
    const real = isBargeIn([], trimmed);
    if (!this.reopenAnswer(startSec, real) && !this.ensureListeningFromEarlySpeech(real)) return;
    if (this.noAnswerTimer) clearTimeout(this.noAnswerTimer);
    if (this.answerStartSec === null) {
      this.answerStartSec = Math.max(0, this.d.mic.now() - PREROLL_SEC);
      this.armMaxAnswer();
    }
    const changed = trimmed !== this.view.interim.trim();
    if (changed || !this.endTimer) this.armEnd(this.d.mic.now());
    this.emit({ interim: trimmed, answering: true });
  };

  onFinal = (seg: FinalSegment) => {
    // 질문 전에 시작한 단어(이전 답변의 꼬리)는 단어 단위로 떼어 낸다.
    // 단어 시각을 믿을 수 있는 Deepgram만. WebSpeech 단어 시각은 균등 분할로 지어낸 값이라 앞 단어를 잘못 버린다
    if (seg.words.length && this.d.stt.kind === "deepgram") {
      // freshWords는 질문 시각 + 허용 오차부터 남긴다. 기준을 freshFromSec에 맞추려고 오차를 미리 뺀다
      const words = freshWords(seg.words, this.freshFromSec() - STALE_TOL_SEC);
      if (!words.length) return;
      if (words.length < seg.words.length) {
        seg = { text: words.map((w) => w.word).join(" "), words, start: words[0].start, end: words.at(-1)!.end };
      }
    } else if (this.stale(seg.end)) return;
    const real = isBargeIn(seg.words, seg.text);
    if (!this.reopenAnswer(seg.start, real) && !this.ensureListeningFromEarlySpeech(real)) return;
    if (this.noAnswerTimer) clearTimeout(this.noAnswerTimer);
    this.segments.push(seg);
    if (this.answerStartSec === null) {
      this.answerStartSec = Math.max(0, seg.start - PREROLL_SEC);
      this.armMaxAnswer();
    }
    this.armEnd(seg.end);
    this.emit({ answer: this.answerText, interim: "", answering: true });
  };

  onUtteranceEnd = () => {
    if (this.view.phase !== "listening") return;
    if (this.segments.length === 0 && !this.view.interim.trim()) return;
    // "지금 침묵 중"이라는 신호일 뿐 마감을 당기거나 미루지 않는다. 마감이 없을 때(일시정지 뒤 등)만 건다
    if (!this.endTimer) {
      this.armEnd(this.segments.at(-1)?.end ?? this.d.mic.now());
      this.emit({});
    }
  };

  /* ───────── 진행 ───────── */

  private get panel(): Interviewer[] {
    return this.d.session.profile.interviewers;
  }

  private get lead(): Interviewer {
    return this.panel.find((i) => i.isLead) ?? this.panel[0];
  }

  private interviewer(id: string): Interviewer {
    return this.panel.find((i) => i.id === id) ?? this.lead;
  }

  private elapsed(): number {
    return this.elapsedBase + (this.resumedAt ? (performance.now() - this.resumedAt) / 1000 : 0);
  }

  private emit(patch: Partial<EngineView>) {
    this.view = { ...this.view, ...patch };
    // 마감 예정 시각은 타이머 상태에서 그대로 따온다(듣는 중이 아니면 없다).
    // 문장이 덜 끝나 한 번 더 기다릴 참이면 그 시간까지 더해, 예고가 끝났다가 다시 시작하지 않게 한다
    this.view.endAt =
      this.endTimer && this.view.phase === "listening"
        ? this.endDeadline +
          (looksUnfinished(`${this.view.answer} ${this.view.interim}`) ? (MAX_UNFINISHED_EXTENSIONS - this.extensions) * UNFINISHED_EXTRA_MS : 0)
        : null;
    this.d.onView(this.view);
  }

  private setMotion(id: string | null, m: WaitMotion) {
    const motions = Object.fromEntries(this.panel.map((i) => [i.id, i.id === id ? m : this.view.motions[i.id] === "nod" ? "still" : this.view.motions[i.id]])) as Record<string, WaitMotion>;
    this.emit({ motions });
    if (m === "flipPages") paperFlip();
    if (m === "takeNotes") penScratch();
  }

  private retainAvatars(currentId: string) {
    if (!this.d.avatars) return;
    // 현재 화자 + 다음 계획 질문의 면접관을 연결해 둔다
    const used = new Set(this.transcript.filter((t) => t.planId).map((t) => t.planId));
    const next = this.d.session.plan.find((p) => !used.has(p.id));
    void this.d.avatars.retain([
      currentId,
      next?.interviewerId ?? this.lead.id,
      this.lead.id,
      ...this.panel.map((i) => i.id),
    ]);
  }

  private async turn(phase: "opening" | "next" | "timeout" | "closing" | "farewell") {
    if (this.stopped) return;
    const seq = ++this.turnSeq;
    this.emit({ phase: "thinking", answering: false, interim: "" });
    const lastAnswerSec =
      this.answerStartSec !== null ? Math.max(0, this.d.mic.now() - this.answerStartSec) : undefined;

    let action: DirectorAction | null = null;
    try {
      const res = await fetch(`/api/sessions/${this.d.session.id}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase,
          elapsedSec: Math.round(this.elapsed()),
          lastAnswerSec,
          transcript: this.pendingAnswer ? [...this.transcript, this.pendingAnswer.entry] : this.transcript,
        }),
      });
      if (res.ok) action = ((await res.json()) as { action: DirectorAction }).action;
    } catch {
      /* 아래에서 처리 */
    }
    if (this.stopped || seq !== this.turnSeq) return;
    if (!action) {
      this.emit({ notice: "네트워크가 불안정합니다. 잠시 후 다시 이어갑니다." });
      setTimeout(() => seq === this.turnSeq && void this.turn(phase), 2500);
      return;
    }
    this.emit({ notice: null });
    await this.say(action, phase);
  }

  private async say(action: DirectorAction, phase: string, reaction: EngineView["reaction"] = null) {
    const seq = this.turnSeq;
    const iv = this.interviewer(action.speakerId);
    this.retainAvatars(iv.id);
    if (this.d.avatars) await this.d.avatars.ensure(iv.id, 3500);
    if (this.stopped || seq !== this.turnSeq) return; // 아바타를 기다리는 사이 지원자가 말을 이었다

    const kind: TranscriptEntry["kind"] =
      phase === "opening" ? "greeting" : action.kind === "reaction" ? "reaction" : action.kind;
    const entry: TranscriptEntry = {
      speaker: iv.id,
      text: action.say,
      at: Math.round(this.d.mic.now() * 1000),
      kind,
      planId: action.planId ?? undefined,
    };
    this.speakingStartedAt = performance.now();
    // 질문 시각(spokeAtSec)은 소리가 날 때(소리 없이 끝나면 지금 시각으로) begin에서 바꾼다.
    // 미리 바꾸면 소리 전에 이어 말해 되돌린 답변의 단어가 "질문 전 말"로 버려진다
    const calledAt = this.d.mic.now();
    this.audioStarted = false;
    this.uninterruptible = kind === "closing" || phase === "closing" || phase === "farewell" || action.end;
    // 소리가 실제로 나기 시작할 때(소리 없이 끝나면 그때) 앞 답변을 확정하고 새 답변 버퍼로 바꾼다.
    // 그 전에 지원자가 이어 말하면 reopenAnswer가 이 발화를 버리고 앞 답변으로 되돌린다
    let begun = false;
    const begin = (atSec: number) => {
      if (begun) return;
      begun = true;
      this.spokeAtSec = atSec;
      // 재촉·재질문 같은 리액션은 같은 질문에 대한 대기라서 재촉·재질문 여부를 지우지 않는다
      this.resetAnswerBuffer(kind === "reaction");
      this.commitPendingAnswer();
    };
    this.setMotion(null, "still");
    this.emit({ phase: "speaking", speakerId: iv.id, questionKind: kind, reaction, voicedAt: null });
    // 자막은 소리와 함께 시작한다. 소리가 나지 않고 끝난 경우에도 질문은 보여 준다
    const showCaption = (patch: Partial<EngineView> = {}) => this.emit({ lastQuestion: action.say, answer: this.answerText, ...patch });
    const completed = await this.d.voice.speak({
      speakerId: iv.id,
      voice: iv.voice,
      text: action.say,
      onStart: () => {
        if (seq !== this.turnSeq) return; // 멈춘 뒤 늦게 시작된 소리
        this.audioStarted = true;
        this.speakingStartedAt = performance.now();
        entry.at = Math.round(this.d.mic.now() * 1000);
        begin(this.d.mic.now());
        showCaption({ voicedAt: this.d.mic.now() });
      },
    });
    if (seq !== this.turnSeq) return; // 소리가 나기 전에 지원자가 이어 말해 이 발화는 버렸다
    begin(calledAt); // 소리가 나지 않고 끝난 경우
    showCaption();
    entry.endAt = Math.round(this.d.mic.now() * 1000);
    this.transcript.push(entry);
    if (this.stopped) return;

    if (action.end) {
      this.farewellDone = true;
      this.emit({ speakerId: null });
      await new Promise((r) => setTimeout(r, 900));
      await this.finish();
      return;
    }
    if (phase === "closing" || action.kind === "closing") this.closingAsked = true;
    if (kind !== "reaction") this.lastQuestionEntry = entry;
    if (completed || this.view.phase === "speaking") this.toListening(false);
    // 아바타는 1명만 연결하므로 듣는 동안 다음 화자로 바꿔 둔다
    this.retainAvatars(nextSpeaker(this.panel, this.transcript).id);
    this.pendingMotion = action.waitMotion;
    this.pendingBackchannel = action.backchannel;
  }

  private pendingMotion: WaitMotion = "nod";
  private pendingBackchannel = true;

  private resetAnswerBuffer(sameQuestion = false) {
    this.segments = [];
    this.answerStartSec = null;
    this.interruptedThisAnswer = false;
    if (!sameQuestion) {
      this.nudged = false;
      this.reasked = false;
    }
    this.questionEndSec = Math.max(0, this.d.mic.now() - PREROLL_SEC);
  }

  private toListening(reset = true) {
    const alreadySpeaking = this.segments.length > 0 || Boolean(this.view.interim.trim());
    if (reset && !alreadySpeaking) {
      this.resetAnswerBuffer();
    } else if (!alreadySpeaking) {
      this.questionEndSec = Math.max(0, this.d.mic.now() - PREROLL_SEC);
    }
    this.emit({
      phase: "listening",
      speakerId: null,
      answering: alreadySpeaking,
      interim: alreadySpeaking ? this.view.interim : "",
    });
    if (!alreadySpeaking) this.armNoAnswer();
  }

  /** 새 말소리가 들어왔을 때 마감을 마지막 단어 시각 기준으로 다시 건다(연장 횟수도 초기화) */
  private armEnd(lastWordEndSec: number) {
    this.extensions = 0;
    this.setEndTimer(performance.now() + answerDeadlineMs(lastWordEndSec, this.d.mic.now(), this.d.session.profile.silenceToleranceSec));
  }

  private setEndTimer(deadline: number) {
    this.clearEndTimer();
    this.endDeadline = deadline;
    this.endTimer = setTimeout(() => this.onSilence(), Math.max(0, deadline - performance.now()));
  }

  /** 침묵 타이머가 끝났을 때. 문장이 끝나지 않은 채 멈췄으면 최대 두 번까지 더 기다린다 */
  private onSilence() {
    if (this.view.phase === "listening" && this.extensions < MAX_UNFINISHED_EXTENSIONS && looksUnfinished(`${this.answerText} ${this.view.interim}`)) {
      this.extensions++;
      // 연장은 앞서 알린 마감 시각에 그대로 이어 붙인다(타이머 오차로 예고가 깜빡이지 않게)
      this.setEndTimer(this.endDeadline + UNFINISHED_EXTRA_MS);
      this.emit({});
      return;
    }
    void this.onAnswerDone();
  }

  private clearEndTimer() {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
  }

  private armNoAnswer() {
    if (this.noAnswerTimer) clearTimeout(this.noAnswerTimer);
    const ms = Math.max(NO_ANSWER_MS, this.d.session.profile.silenceToleranceSec * 1000 * 2);
    this.noAnswerTimer = setTimeout(async () => {
      if (this.view.phase !== "listening" || this.segments.length > 0 || this.view.interim.trim()) return;
      if (!this.nudged) {
        this.nudged = true;
        const asker = this.lastQuestionEntry ? this.interviewer(this.lastQuestionEntry.speaker) : this.lead;
        const line = asker.pressure >= 4 ? "답변하기 어려우신가요? 아는 범위에서 말씀해 주세요." : "천천히 생각하시고 편하게 말씀해 주세요.";
        await this.say({ speakerId: asker.id, say: line, kind: "reaction", planId: null, waitMotion: "still", backchannel: false, end: false }, "next");
        return;
      }
      void this.onAnswerDone();
    }, ms);
  }

  /** 답변 시작 시각 기준으로 남은 시간만큼 건다(이어 말하기로 다시 걸어도 처음 시작 기준) */
  private armMaxAnswer() {
    if (this.maxTimer) clearTimeout(this.maxTimer);
    const left = (this.answerStartSec ?? this.d.mic.now()) + this.d.session.profile.maxAnswerSec - this.d.mic.now();
    this.maxTimer = setTimeout(() => {
      if (this.view.phase !== "listening") return;
      // 마지막 질문의 답은 끊지 않고 마지막 인사로 넘어가므로 끊긴 답변이 아니다
      if (!this.closingAsked || this.farewellDone) this.interruptedThisAnswer = true;
      void this.onAnswerDone("timeout");
    }, Math.max(0, left * 1000));
  }

  private clearTimers() {
    this.clearEndTimer();
    if (this.noAnswerTimer) clearTimeout(this.noAnswerTimer);
    if (this.maxTimer) clearTimeout(this.maxTimer);
    this.noAnswerTimer = null;
    this.maxTimer = null;
  }

  private async onAnswerDone(reason: "normal" | "timeout" = "normal") {
    if (this.view.phase !== "listening") return;
    this.clearTimers();
    this.flushInterim();
    const asker = this.lastQuestionEntry ? this.interviewer(this.lastQuestionEntry.speaker) : this.lead;

    // 0) 질문을 다시 해 달라거나 알아듣기 어려우면 기록하지 않고 같은 면접관이 바로 다시 묻는다
    const q = this.lastQuestionEntry;
    const heard = this.answerText;
    const reaction = !q || !heard
      ? null
      : isRepeatRequest(heard)
        ? "repeat"
        : !this.reasked && isUnclearAnswer(heard, this.segments.flatMap((s) => s.words))
          ? "reask"
          : null;
    if (q && reaction) {
      if (reaction === "reask") this.reasked = true;
      const line = reaction === "reask" ? REASK_LINE : `네, 다시 말씀드리면 ${q.text}`;
      this.emit({ phase: "thinking", answering: false, interim: "" });
      await this.say({ speakerId: asker.id, say: line, kind: "reaction", planId: null, waitMotion: "still", backchannel: false, end: false }, "next", reaction);
      return;
    }

    // 1) 즉시 대기 연출 + 맞장구(지연을 가린다)
    this.emit({ phase: "thinking", answering: false, interim: "" });
    if (reason === "normal") {
      this.setMotion(asker.id, this.pendingMotion);
      if (this.pendingBackchannel && this.segments.length > 0) {
        // 압박이 큰 면접관은 "네." 한마디만
        const line = asker.pressure >= 4 ? "네." : BACKCHANNELS[Math.floor(Math.random() * 2)];
        void this.d.voice.speak({ speakerId: asker.id, voice: asker.voice, text: line });
      }
    }

    // 2) 답변 정리. 기록은 다음 면접관 음성이 시작될 때(commitPendingAnswer)
    const text = this.answerText;
    this.pendingAnswer = text
      ? {
          entry: {
            speaker: "candidate",
            text,
            at: Math.round((this.segments[0]?.start ?? this.questionEndSec) * 1000),
            endAt: Math.round((this.segments.at(-1)?.end ?? this.d.mic.now()) * 1000),
            kind: "answer",
          },
          record: this.buildAnswer(text, asker.id),
        }
      : null;

    // 3) 다음 발화
    const left = this.d.session.profile.durationMin * 60 - this.elapsed();
    // 마지막 질문의 답은 길어도 끊지 않고 마지막 인사로 넘어간다
    if (this.closingAsked && !this.farewellDone) return this.turn("farewell");
    if (reason === "timeout") return this.turn("timeout");
    if (left < 75 && !this.closingAsked) return this.turn("closing");
    return this.turn("next");
  }

  private commitPendingAnswer() {
    if (!this.pendingAnswer) return;
    this.transcript.push(this.pendingAnswer.entry);
    this.postAnswer(this.pendingAnswer.record);
    this.pendingAnswer = null;
  }

  private buildAnswer(text: string, interviewerId: string): AnswerRecord {
    const words: WordTiming[] = this.segments.flatMap((s) => s.words);
    const rawStart = words[0]?.start ?? this.segments[0]?.start ?? this.questionEndSec;
    const start = Math.max(0, rawStart - PREROLL_SEC);
    const end = words.at(-1)?.end ?? this.segments.at(-1)?.end ?? this.d.mic.now();
    const q = this.lastQuestionEntry;
    const record: AnswerRecord = {
      id: crypto.randomUUID(),
      questionEntryIndex: q ? this.transcript.indexOf(q) : -1,
      interviewerId,
      question: q?.text ?? "",
      answer: text,
      startSec: start,
      endSec: end,
      words,
      voice: voiceMetrics(words, this.d.mic.levels, this.questionEndSec, this.d.mic.pitches),
      face: this.d.face ? faceMetrics(this.d.face.samples, start, end) : undefined,
      interrupted: this.interruptedThisAnswer,
    };
    return record;
  }

  private postAnswer(record: AnswerRecord) {
    this.answers.push(record);
    const p = fetch(`/api/sessions/${this.d.session.id}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
    }).catch(() => null);
    this.pendingPosts.push(p);
  }

  private async finish() {
    if (this.stopped) return;
    this.stopped = true;
    this.clearTimers();
    if (this.clock) clearInterval(this.clock);
    this.flushInterim();
    this.emit({ phase: "finishing", speakerId: null });
    this.commitPendingAnswer();
    // 듣던 중 나갔다면 그때까지의 답변도 남긴다
    if (this.segments.length && this.view.phase !== "ended") {
      const text = this.answerText;
      if (text && !this.answers.some((a) => a.answer === text)) this.postAnswer(this.buildAnswer(text, this.lastQuestionEntry?.speaker ?? this.lead.id));
    }
    this.d.stt.stop();
    this.d.face?.stop();
    const blob = await this.d.mic.stopRecording();
    await this.d.avatars?.closeAll();
    const upload = blob
      ? fetch(`/api/sessions/${this.d.session.id}/recording`, {
          method: "PUT",
          headers: { "Content-Type": blob.type || "audio/webm" },
          body: blob,
        }).catch(() => null)
      : Promise.resolve(null);
    await Promise.allSettled([upload, ...this.pendingPosts]);
    try {
      const res = await fetch(`/api/sessions/${this.d.session.id}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: this.transcript, answers: this.answers }),
      });
      if (!res.ok) throw new Error(String(res.status));
      this.emit({ phase: "ended" });
      this.d.onFinished(this.d.session.id);
    } catch {
      this.emit({ phase: "error", notice: "보고서를 만들지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요." });
    }
  }

  /** 보고서 생성 재시도 */
  async retryFinish() {
    this.stopped = false;
    await this.finish();
  }

  dispose() {
    this.stopped = true;
    this.clearTimers();
    if (this.clock) clearInterval(this.clock);
    this.d.stt.stop();
    this.d.voice.close();
    this.d.face?.close();
    void this.d.avatars?.closeAll();
    this.d.mic.close();
  }
}

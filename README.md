<div align="center">

<img src="public/logo.png" alt="Moting Logo" width="100" height="100" />

# Moting (모팅)

### AI 다대일 실시간 모의면접 플랫폼
**Real-Time AI Multi-Interviewer Mock Interview Platform**

[![Next.js](https://img.shields.io/badge/Next.js-16.4-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Google Gemini](https://img.shields.io/badge/Google_Gemini-3.8_Flash-8E75B2?style=flat-square&logo=googlebard&logoColor=white)](https://ai.google.dev/)
[![Deepgram](https://img.shields.io/badge/Deepgram-Nova--3-13EF93?style=flat-square&logo=deepgram&logoColor=black)](https://deepgram.com/)
[![Simli](https://img.shields.io/badge/Simli-Trinity--2_WebRTC-FF4081?style=flat-square)](https://simli.com/)
[![Version](https://img.shields.io/badge/version-0.3.0-0071e3?style=flat-square)](#버전-기록)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

<br/>

실제 면접 후기 데이터셋(1,642건 · 9개 직종)을 바탕으로 지원 기업·직무의 면접 환경을 재현하고,  
WebRTC 립싱크 아바타 3인 패널과 실시간 꼬리질문으로 실전 압박을 체감한 뒤,  
단어 단위 동기화 오디오 첨삭 리포트로 답변을 복기하는 오픈소스 모의면접 솔루션입니다.

[시연 영상 (YouTube)](https://youtu.be/zXO4oxpz4e8) •
[상세 기능 및 화면 가이드 (docs/FEATURES.md)](docs/FEATURES.md) •
[빠른 시작](#빠른-시작-quick-start) •
[시스템 아키텍처](#시스템-아키텍처) •
[채점 기준](#채점-기준) •
[데이터셋 안내](#면접-후기-데이터셋)

</div>

---

## 시연 영상 (Demo Video)

<div align="center">
  <a href="https://youtu.be/zXO4oxpz4e8" target="_blank" rel="noopener noreferrer">
    <img src="https://img.youtube.com/vi/zXO4oxpz4e8/maxresdefault.jpg" alt="Moting 실시간 모의면접 시연 영상" width="90%" />
  </a>
  <p><em>Moting 실시간 모의면접 전체 진행 시연 영상 (클릭 시 YouTube로 이동)</em></p>
</div>

---

## 미리보기 (Preview)

<div align="center">
  <img src="docs/images/3-2_면접관발화.png" alt="Moting 실시간 화상 면접실" width="90%" />
  <p><em>실시간 WebRTC 립싱크 아바타 3인 패널, 실시간 VAD 발화 감지 및 질문 자막 스트리밍</em></p>
</div>

<div align="center">

| 직무 선택부터 시작하는 단계형 입력 | 문항별 복기 · 전달 안정감 · 모범 답안 |
| :---: | :---: |
| <img src="docs/images/1-1_직무선택.png" width="100%" /> | <img src="docs/images/4-2_문항별복기.png" width="100%" /> |
| *직무 7개 대분류 → 기업 → 나를 표현하는 자료 3단계* | *단어 클릭 재생, 답변 다듬기와 모범 답안 나란히 비교* |

</div>

---

## 개요 및 비교

기존 AI 모의면접 솔루션의 구조적 한계를 실제 면접 데이터와 웹 표준 실시간 미디어 기술로 개선했습니다.

| 구분 | 기존 AI 모의면접 솔루션 | Moting (모팅) |
| :--- | :--- | :--- |
| **면접 환경** | 모든 기업에 동일한 획일적 기본 질문 반복 | **후기 1,642건 기반 기업·직무 분위기 및 기출 매칭** |
| **면접관 구성** | 1인 챗봇 또는 1인 음성 대화 | **최대 3인 다대일 패널 (직함·음성·성향·압박도 분리)** |
| **인터랙션** | 정적 일러스트 또는 텍스트 자막 UI | **WebRTC 실시간 립싱크 비디오 아바타 + 대기 제스처 연출** |
| **답변 복기** | 전체 긴 녹음 파일 처음부터 재생 | **단어 클릭 시 해당 순간 즉시 재생 + 형광펜/빨간펜 첨삭** |
| **모순 검증** | 단순 단어 어휘/문법 체크 | **제출 서류(자소서/이력서)와 실제 구두 답변 간 모순 검출** |
| **개인정보** | 영상 데이터를 클라우드 서버로 전송/저장 | **브라우저 온디바이스 MediaPipe 분석 (영상 외부 미전송)** |

---

## 핵심 기능 (Key Features)

### 1. 단계형 면접장 입력 (`/new`)
- **시작**: 채용공고가 있으면 링크·파일·붙여넣기로 넣고 바로 자료 단계로. 회사·직무·자격요건·전형을 공고에서 읽음. 없으면 직무→기업 순서로 선택
- **직무 선택**: NCS 기반 7개 직무 대분류 카드와 세부 직무(선택). 후기 데이터가 없는 직무도 대분류의 핵심 평가 역량으로 질문을 설계
- **기업 선택**: 해당 직무 후기가 있는 기업 카드(후기 없이 전형 정보만 있는 공공기관·공무원 기관 포함), 다른 회사 직접 입력(업종·기업 규모 선택), 기업 없이 직무 면접만
- **나를 표현하는 자료**: 자소서·이력서·포트폴리오·안내 메일·면접 후기를 한 칸에 (PDF, DOCX, HWP, HWPX 최대 4개). 자료가 없으면 건너뛰고, 자소서가 없으면 자소서 검증 질문을 만들지 않음

### 2. 면접장 요약 & 세부 설정 (`/setup/[id]`)
- 면접관 3인, 예상 시간, 압박 강도, 질문 수, 매칭 근거를 한 장으로 요약한 뒤 바로 시작. 세부 설정은 펼쳐서 조정
- `gemini-embedding-001` 기반 256차원 벡터 유사도 + 키워드 하이브리드 검색으로 유사 면접 후기 매칭
- 면접관 수(1-3인), 답변 제한시간(60-120초), 압박 강도(1-5단계), 말 끊기 빈도 제어
- `[실제 출제]`, `[자소서 검증]`, `[이력서 기반]`, `[공고 역량]` 근거 배지 부여
- 실전 감각 유지를 위한 질문 블라인드 모드 기본 적용

### 3. 실시간 다대일 화상 면접실 (`/interview/[id]`)
- **WebRTC 립싱크 아바타 (Simli Trinity-2)**: 면접관별 외형과 목소리가 동기화된 얼굴 모션 송출
- **초저지연 음성 인터랙션**: 마이크 입력 -> Deepgram Nova-3 전사 -> Gemini 3.5 Flash-Lite 꼬리질문 판단까지 평균 1.2초 내 응답
- **자연스러운 차례 주고받기**: 생각하며 멈춰도 답변이 끊기지 않고(마지막 단어 기준 대기), 면접관이 다음 질문을 준비하는 동안 이어 말하면 답변을 다시 이어 받음. "네" 같은 맞장구로는 질문이 끊기지 않음
- **재질문 · 다시 듣기 · 맞장구**: 못 알아들으면 한 번 되묻고, 질문을 다시 요청하면 다시 말해 줌. 질문 전 짧은 받음말과 면접관 간 넘겨받기
- **실전 몰입**: 자막은 기본 꺼짐(필요 시 켜기)
- **온디바이스 비전 분석**: MediaPipe Face Landmarker를 브라우저 내부에서만 구동하여 시선 이탈률과 눈 깜빡임 측정

### 4. 다시 듣기 첨삭 평가표 (`/report/[id]`)
- **인터랙티브 오디오 타임라인**: 침묵 구간, 초과 구간을 시각화하고 클릭 즉시 해당 위치 재생
- **단어 단위 하이라이트 동기화**: 전사된 문장의 단어를 누르면 그 단어를 말한 순간부터 오디오 재생
- **서류 불일치 경고**: 서류에 기재한 수치나 프로젝트 경험과 어긋나는 구두 답변 실시간 적발
- **구어체 친화 채점**: 말로 한 답변의 반복·어순 등은 감점하지 않고 핵심·구조·태도 중심으로 평가
- **전달 안정감 (참고 지표)**: 브라우저에서 계산한 음높이 흔들림, 말 속도 균일성, 습관어 빈도, 음량 편차를 0-100점으로 종합
- **답변 다듬기 & 모범 답안**: 내 답변을 다듬은 예시와 STAR 구조의 모범 답안(평가 포인트 태그)을 문항마다 나란히 제공
- **정량 지표 리포트**: 발화 속도, 음량 데시벨 편차, 출발 지연 시간, 추임새 통계 제공

### 5. 후기 수집 및 데이터 환류 루프 (`/reviews`, `/admin`)
- 면접 후 실제 기출 질문 및 후기를 등록하는 환류 구조
- 관리자 검수 승인 즉시 차기 면접장 생성 데이터셋에 자동 편입

---

## 채점 기준

채점은 세 층으로 이루어집니다. 답변마다 LLM이 매기는 **내용 점수(1~5)**, 브라우저가 녹음에서 계산하는 **전달 안정감(0~100)**, 마지막에 LLM이 전체를 종합하는 **최종 평가지(1~100)** 입니다. 구현은 `src/lib/pipeline/evaluate.ts`와 `src/client/metrics.ts`에 있습니다.

**① 답변별 내용 점수 (LLM, 1~5점)**

| 점수 | 기준 |
| :---: | :--- |
| 1 | 무응답이거나 질문과 무관 |
| 2 | 핵심 누락. 감점 사유가 분명할 때만 줌 |
| 3 | 무난히 답함 |
| 4 | 핵심·구조·근거를 갖춤 |
| 5 | 실제 면접에서 인상적일 수준. 완벽한 지식만으로는 주지 않음 |

| 구분 | 내용 |
| :--- | :--- |
| 먼저 보는 것 | 질문 의도에 맞는 핵심·구조·근거·태도. 핵심이 먼저 나왔는지, 따라가기 쉬운지 |
| 너그럽게 보는 것 | 지식이 일부 부족하거나 틀려도 구조와 태도가 좋으면 3~4점 |
| 감점 안 함 | 반복, 말 바꿈, 어순 도치, 끝맺지 않은 문장, 구어 표현("~거든요"), 음성 인식 오류, 생각하느라 멈춘 시간 |
| 참고만 함 | 말 속도, 습관어, 전달 안정감. 내용 점수를 크게 바꾸지 않음 |
| 함께 넘기는 정보 | 회사·직무·전형, 평가 포인트, 자소서 주장, 서류의 전문용어, 질문, 받아쓴 답변, 말하기 지표, 면접관이 중간에 끊었는지 |

**② 답변마다 함께 나오는 결과**

| 항목 | 규칙 |
| :--- | :--- |
| 빨간 펜 표시 | 2~4개. 답변 원문에 그대로 있는 4~25자 구절만(원문에 없으면 서버가 걸러 냄). good(잘한 부분)·bad(문제)·question(근거 필요) + 15자 이내 메모 |
| 강점·약점 | 지원자가 실제로 한 말을 짚음. 어디에나 붙는 일반론 금지 |
| 내 답변 다듬기 | 3~4문장, 1인칭. 지원자가 말한 사실만 쓰고, 말하지 않은 수치는 "(구체적 수치)" 빈칸으로 남김 |
| 모범 답안 | STAR 구조 4~6문장, 회사·직무 맥락 반영. 수치는 "(예: 30%)"처럼 예시임을 표시 |
| 평가 포인트 | 이 질문이 짚는 포인트 2~3개 |
| 자소서 불일치 | 자소서 주장과 다르면 한 문장 |

**③ LLM 실패 시 규칙 기반 채점**

| 조건 | 점수 변화 |
| :--- | :--- |
| 시작 | 3점 |
| 숫자 포함 | +1 |
| 60자 미만 | -1 |
| 350자 초과 또는 면접관이 중간에 끊음 | -1 |
| 범위 | 1~5점으로 맞춤 |
| 펜 표시 | 숫자 든 문장은 "수치 근거 좋음", "열심히·최선·노력·많이"가 든 문장은 "구체적으로?" |

**④ 전달 안정감 (0~100, 브라우저에서 계산, 답변 5초 이상일 때만)**

| 항목 | 측정 방법 | 좋음(만점) | 나쁨(0점) | 가중치 |
| :--- | :--- | :---: | :---: | :---: |
| 음높이 안정 | 이어지는 유성 프레임 사이 F0 변화(반음)의 중앙값 | 0.6 | 2.0 | 35% |
| 말 속도 일정함 | 3초 구간별 음절 속도의 변동계수. 말 없는 구간 제외 | 0.15 | 0.5 | 25% |
| 습관어 적음 | 분당 습관어 수. 단독 어절인 "음, 어, 그, 저, 뭐, 약간, 이제, 그러니까, 막, 아" 등 | 2회 | 10회 | 25% |
| 음량 일정함 | 말하는 구간 음량(dB) 표준편차 | 4dB | 10dB | 15% |

| 등급 | 점수 |
| :--- | :---: |
| 안정 | 75 이상 |
| 보통 | 50~74 |
| 흔들림 | 50 미만 |

좋음과 나쁨 사이 값은 비례해서 점수를 주고, 측정이 안 된 항목은 빼고 남은 가중치를 다시 나눕니다. 침묵과 첫 답변까지 걸린 시간은 넣지 않습니다. 녹음은 서버로 보내 분석하지 않습니다. 임계값과 가중치는 경험칙이며 실제 사용 데이터로 보정할 예정인 **참고 지표**입니다.

**⑤ 보고서에만 보여 주는 지표 (점수에 직접 반영 안 함)**

| 지표 | 기준 |
| :--- | :--- |
| 말 빠르기(분당 음절) | 230 미만 느림 · 230~380 적당 · 380 초과 빠름. 0.3초 넘게 쉰 시간은 빼고 계산 |
| 긴 멈춤 | 2초 이상 멈춘 횟수 |
| 첫 답변까지 걸린 시간 | 질문이 끝나고 답을 시작하기까지 걸린 시간 |
| 습관어 목록 | 나온 습관어와 횟수 |
| 시선 이탈 비율 | 카메라를 켰을 때만. MediaPipe로 브라우저에서 측정 |

**⑥ 최종 평가지 (LLM)**

| 항목 | 규칙 |
| :--- | :--- |
| 총점 | 1~100점. 공식이 아니라 LLM이 종합해서 매김. 기준은 답변별 채점과 같고, 반올림해 표시 |
| 실전 준비도 | 높음 / 보통 / 보완 후 재도전 + 짧은 이유. 합격·불합격 단정 금지. 모델이 다른 표현을 쓰면 총점으로 다시 정함(70 이상 높음, 50 이상 보통, 미만 재도전) |
| 회사 적합도 | 평가 포인트마다 1~5점과 한 줄 코멘트 |
| 면접관별 메모 | 면접관 각자의 시점에서 한두 문장 |
| 개선점·다음 연습 3개 | 어느 답변인지 번호와 주제를 먼저 밝히고 구체적 행동 제시 |
| 말투 | 솔직하되 몰아세우지 않는 코치 말투 |
| LLM 실패 시 | 답변 점수 평균 × 20을 총점으로, 점수 낮은 답변부터 다시 연습하도록 안내 |

---

## 시스템 아키텍처

```
┌────────────────────────────────────────────────────────────────────────┐
│                       Client (Desktop Browser)                         │
│  ┌───────────────────────┐  ┌──────────────────┐  ┌─────────────────┐  │
│  │ AudioWorklet (16kHz)  │  │ MediaPipe Vision │  │ Simli WebRTC    │  │
│  │ VAD & Buffer          │  │ On-device Gaze   │  │ Video Player    │  │
│  └───────────┬───────────┘  └─────────┬────────┘  └────────▲────────┘  │
└──────────────┼────────────────────────┼────────────────────┼───────────┘
               │ Audio Stream           │ Metrics            │ Video Stream
               ▼                        │                    │
┌───────────────────────────┐           │           ┌────────┴───────────┐
│ Deepgram Nova-3           │           │           │ Simli Trinity-2    │
│ Streaming STT (WebSocket) │           │           │ Real-time LipSync  │
└──────────────┬────────────┘           │           └────────▲───────────┘
               │ Transcripts            │                    │ PCM Audio
               ▼                        ▼                    │
┌────────────────────────────────────────────────────────────┼───────────┐
│ Next.js 16 Server API                                      │           │
│  ┌───────────────────────┐       ┌───────────────────────┐ │           │
│  │ Director Agent        │──────▶│ Gemini TTS            │─┘           │
│  │ (Gemini 3.5 Flash-Lite)│       │ (Voice Synthesis)     │             │
│  └───────────────────────┘       └───────────────────────┘             │
│              ▲                                                         │
│              │ Context & Question Blueprint                            │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │ Ingestion & Evaluation Engine (Gemini 3.8 Flash)                 │  │
│  │ Embedding Matcher (gemini-embedding-001)                         │  │
│  │ Hybrid Store (Local .data/ or Supabase)                          │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### AI 모델 및 엔진 매트릭스

| 기술 / 모델 | 역할 | 특징 |
| :--- | :--- | :--- |
| **Gemini 3.8 Flash** | 서류 구조화, HWP/PDF 분석, 질문 설계, 종합 채점 | 멀티모달 고속 인텔리전스 |
| **Gemini 3.5 Flash-Lite** | 실시간 턴 지휘 및 문맥형 꼬리질문 생성 | 극초저지연 추론 (< 400ms) |
| **Gemini 3.8 Flash-Lite TTS** | 면접관 페르소나별 자연스러운 음성 합성 | 한국어 억양 및 남/여 보이스 |
| **gemini-embedding-001** | 면접 후기 256차원 벡터 매칭 | 고정밀 코사인 유사도 검색 |
| **Deepgram Nova-3** | 실시간 스트리밍 한국어 STT, 단어 타임스탬프, VAD | 단어별 초 단위 오디오 타임스탬프 |
| **MediaPipe Face Landmarker** | 브라우저 온디바이스 시선/눈 깜빡임 추출 | 외부 서버 전송 없는 프라이버시 보호 |
| **Simli Trinity-2** | WebRTC 실시간 오디오-립싱크 비디오 스트리밍 | 음성에 동기화된 얼굴 영상 실시간 재생 |

---

## 면접 후기 데이터셋

모팅은 실제 취업 준비생 및 이직자들의 검증된 후기 데이터를 내장하고 있습니다.

- **전체 후기 건수**: **1,642건** (기업·기관 298곳, 9개 직종)
- **직종 분포**: 공공기관 사무행정 386 · 생산·품질·기계 241 · SW개발 217 · 금융 176 · 전자·반도체 172 · 영업·마케팅 160 · 인사·총무·구매·재무 113 · 승무원 100 · 간호 75
- **실제 기출 질문**: **3,563개** (별도 직무별 공통 기본 질문 2,435개 탑재)
- **기업 전형 프로필**: 198건 (공공기관 168곳, 공무원 6기관 포함)
- **데이터 위치**: `data/moting/` (필드 정의와 분포는 `data/moting/docs/`)
- **이용 조건**: 후기는 공개 후기를 사실 위주로 요약한 것으로 원문·작성자 정보는 없습니다. 비영리 학습·연구 목적으로만 사용해 주세요.

---

## 버전 기록

| 버전 | 시점 | 주요 내용 |
| :--- | :--- | :--- |
| **0.3.0** | 2026-12 | 공고 우선 시작·단계형 입력(직무 7대분류·기업 카드·자료 한 칸), 자연스러운 말 차례·맞장구·재질문, 구어체 공정 채점·전달 안정감·모범 답안 2종, 전 화면 모션, 데이터셋 1,642건(9개 직종) |
| **0.2.0** | 2026-11 | 1차 피드백 반영(듣기·평가·면접장 개선), 라이브 미니 면접장 랜딩, GA4 |
| **0.1.0** | 2026-11 | 1차 프로토타입: 3인 아바타 패널 실시간 면접, 후기 기반 면접장 구성, 오디오 첨삭 리포트 |

---

## 빠른 시작 (Quick Start)

### 1. 사전 요구사항 (Prerequisites)
- **Node.js**: v20.0.0 이상
- **npm** (또는 pnpm / yarn)
- 최신 버전의 **Google Chrome** 브라우저 권장 (WebRTC 및 Web Audio API 지원)

### 2. 저장소 클론 및 패키지 설치
```bash
# 1) 저장소 클론
git clone https://github.com/leeyunseokarchive/moting.git
cd moting

# 2) 의존성 패키지 설치
npm install
```

### 3. 환경변수 설정
`.env.example` 파일을 복사하여 `.env.local`을 생성합니다.

```bash
cp .env.example .env.local
```

`.env.local` 파일을 열고 사용할 API 키를 입력합니다:

```env
# Google AI Studio API 키 (Gemini 3.8 Flash, TTS, Embedding)
GEMINI_API_KEY=your_gemini_api_key_here

# Deepgram Console API 키 (실시간 한국어 STT)
DEEPGRAM_API_KEY=your_deepgram_api_key_here

# Simli API 키 (실시간 WebRTC 립싱크 아바타)
SIMLI_API_KEY=your_simli_api_key_here

# 관리자 대시보드 비밀번호
ADMIN_PASSWORD=admin
```

> **참고 (Zero-Config 데모 모드)**:  
> 외부 API 키가 설정되지 않은 경우에도 Moting은 자체 내장된 **Mock/Demo Fallback 엔진**을 통해 핵심 기능(서류 분석, 사전 구성 질문 면접, 채점 리포트)을 중단 없이 시연해 볼 수 있도록 설계되었습니다.

### 4. 로컬 개발 서버 실행
```bash
npm run dev
```

브라우저에서 **[http://localhost:3000](http://localhost:3000)** 으로 접속하면 바로 모팅을 이용하실 수 있습니다.

---

## 주요 스크립트 (CLI Commands)

```bash
npm run dev      # Next.js 로컬 개발 서버 실행 (포트 3000)
npm run build    # 프로덕션 빌드 생성
npm run start    # 프로덕션 서버 실행
npm test         # Vitest 단위 테스트 실행
npm run lint     # ESLint 정적 코드 분석
npx tsc --noEmit # TypeScript 정적 타입 검사
```

---

## 디렉토리 구조 (Directory Structure)

```text
moting/
├── data/                         # 내장 면접 후기 및 기출 질문 데이터셋
│   └── moting/
│       ├── company_profiles*.json # 기업·공공기관·공무원 전형 프로필
│       ├── interview_reviews.jsonl # 1,642건 면접 후기 데이터셋
│       └── questions/            # 직무별 공통 기출 질문 풀
├── docs/                         # 상세 개발 문서 및 캡처 에셋
│   ├── FEATURES.md               # 캡처본 기반 기능 및 화면 상세 가이드
│   └── images/                   # 보고서 및 문서용 고해상도 캡처 이미지
├── public/                       # 정적 에셋 (로고, 면접관 프로필 등)
│   ├── logo.png
│   └── portraits/                # 면접관 4인 초상화 이미지
├── src/
│   ├── app/                      # Next.js App Router (페이지 및 API 엔드포인트)
│   │   ├── page.tsx              # 서비스 랜딩 페이지
│   │   ├── new/page.tsx          # 1단계: 직무·기업·자료 단계형 입력
│   │   ├── setup/[id]/page.tsx   # 2단계: 면접장 요약 및 세부 설정
│   │   ├── interview/[id]/page.tsx # 3단계: 실시간 다대일 화상 면접실
│   │   ├── report/[id]/page.tsx  # 4단계: 단어 단위 오디오 첨삭 채점표
│   │   ├── reviews/page.tsx      # 면접 후기 등록 페이지
│   │   ├── admin/page.tsx        # 관리자 후기 검수 대시보드
│   │   └── api/                  # 서버리스 API 라우트
│   ├── client/                   # 브라우저 전용 실시간 오디오/비디오 엔진
│   │   ├── interview/engine.ts   # 턴 관리 및 상태 머신
│   │   ├── audio/                # Web AudioWorklet, PCM 리샘플러, 레벨 미터
│   │   ├── avatar/simli.ts       # Simli WebRTC 연결 관리자
│   │   ├── stt/deepgram.ts       # Deepgram 스트리밍 WebSocket 클라이언트
│   │   └── vision/face.ts        # MediaPipe 온디바이스 얼굴/시선 추적
│   ├── components/               # 재사용 UI 컴포넌트
│   └── lib/                      # 핵심 비즈니스 로직 및 파이프라인
│       ├── pipeline/
│       │   ├── ingest.ts         # 서류 추출 및 구조화 엔진
│       │   ├── matcher.ts        # 면접 후기 벡터 임베딩 매칭
│       │   ├── setup.ts          # 면접관 페르소나 및 질문 설계도 생성
│       │   ├── director.ts       # 실시간 발화 지휘 및 꼬리질문 생성기
│       │   └── evaluator.ts      # 답변 채점 및 서류 모순 검증 엔진
│       ├── env.ts                # 환경변수 로더 및 프로바이더 판별
│       └── types.ts              # Zod 스키마 및 TypeScript 타입 정의
├── supabase/                     # (선택) Supabase 연동 시 DDL 스키마
│   └── schema.sql
├── tests/                        # Vitest 단위 테스트
└── vitest.config.mts
```

---

## 추가 문서 (Documentation)

- [**기능 및 화면 상세 가이드 (docs/FEATURES.md)**](docs/FEATURES.md): 최종 보고서 세부내용 기반 13개 고해상도 캡처 및 화면별 상세 인터랙션 설명서

---

## 기여하기 (Contributing)

기여는 언제나 환영합니다. 버그 제보, 기능 제안, PR(Pull Request) 모두 열려 있습니다.

1. 저장소를 Fork 합니다.
2. 기능 브랜치를 생성합니다 (`git checkout -b feat/amazing-feature`).
3. 변경 사항을 커밋합니다 (`git commit -m 'feat: add amazing feature'`).
4. 브랜치에 푸시합니다 (`git push origin feat/amazing-feature`).
5. Pull Request를 생성합니다.

---

## 라이선스 (License)

이 프로젝트는 [MIT License](LICENSE)에 따라 자유롭게 사용, 수정, 배포할 수 있습니다.

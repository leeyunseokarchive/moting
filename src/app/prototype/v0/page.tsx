"use client";

import { useState, type CSSProperties } from "react";

const DOMAINS = ["IT", "금융", "공기업", "제조"];
const QUESTIONS = ["1분 자기소개 부탁드립니다.", "지원 동기는 무엇인가요?", "가장 어려웠던 경험과 극복 방법은?"];

// 와이어프레임: 앱 디자인 시스템·토큰을 쓰지 않고 인라인 스타일만 사용한다.
const box: CSSProperties = { border: "1px solid #999", background: "#eee", padding: 16, marginBottom: 16 };
const btn: CSSProperties = { border: "1px solid #999", background: "#eee", padding: "8px 16px", font: "inherit" };

export default function V0() {
  const [step, setStep] = useState(1);
  const [domain, setDomain] = useState("");
  const [pressure, setPressure] = useState(3);
  const [q, setQ] = useState(0);
  const [answers, setAnswers] = useState(["", "", ""]);

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 480, margin: "0 auto", padding: 24 }}>
      <h1 style={{ fontSize: 18, margin: "0 0 16px" }}>Moting v0 · {step}/3</h1>

      {step === 1 && (
        <div style={box}>
          <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
            <legend>도메인을 선택하세요</legend>
            {DOMAINS.map((d) => (
              <label key={d} style={{ display: "block", margin: "8px 0" }}>
                <input type="radio" name="domain" checked={domain === d} onChange={() => setDomain(d)} /> {d}
              </label>
            ))}
          </fieldset>
          <button style={btn} disabled={!domain} onClick={() => setStep(2)}>
            다음
          </button>
        </div>
      )}

      {step === 2 && (
        <div style={box}>
          <label>
            압박 강도: {pressure}
            <input type="range" min={1} max={5} value={pressure} onChange={(e) => setPressure(Number(e.target.value))} style={{ display: "block", width: "100%", margin: "12px 0" }} />
          </label>
          <button style={btn} onClick={() => setStep(3)}>
            면접 시작
          </button>
        </div>
      )}

      {step === 3 && q < QUESTIONS.length && (
        <div style={box}>
          <p>
            {q + 1}. {QUESTIONS[q]}
          </p>
          <textarea
            rows={5}
            aria-label="답변"
            value={answers[q]}
            onChange={(e) => setAnswers(answers.map((a, i) => (i === q ? e.target.value : a)))}
            style={{ display: "block", width: "100%", boxSizing: "border-box", border: "1px solid #999", font: "inherit", marginBottom: 12 }}
          />
          <button style={btn} onClick={() => setQ(q + 1)}>
            {q === QUESTIONS.length - 1 ? "완료" : "다음 질문"}
          </button>
        </div>
      )}

      {step === 3 && q >= QUESTIONS.length && <div style={box}>면접이 끝났습니다</div>}
    </main>
  );
}

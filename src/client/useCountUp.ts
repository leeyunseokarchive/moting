"use client";

import { useEffect, useState } from "react";

/** easeOutCubic. 범위를 벗어난 진행도는 0~1로 자른다 */
export function easeProgress(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 0에서 target까지 정수로 세어 올라간다. 움직임을 줄이면 처음부터 target이다 */
export function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(() => (reduced() ? target : 0));

  useEffect(() => {
    if (reduced() || ms <= 0) {
      setValue(target);
      return;
    }
    const start = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const p = easeProgress((now - start) / ms);
      setValue(Math.round(target * p));
      if (p < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return value;
}

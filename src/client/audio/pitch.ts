import { rmsDb } from "./pcm";

/**
 * 한 프레임의 기본주파수(Hz). 정규화 자기상관, 탐색 75~400Hz.
 * 상관 최댓값 < 0.5 이거나 RMS < -45dB면 무성음으로 보고 null.
 */
export function estimateF0(frame: Float32Array, sampleRate: number): number | null {
  if (rmsDb(frame) < -45) return null;
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.min(Math.ceil(sampleRate / 75), frame.length - 2);
  const r = new Float64Array(maxLag + 2);
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i + lag < frame.length; i++) {
      xy += frame[i] * frame[i + lag];
      xx += frame[i] * frame[i];
      yy += frame[i + lag] * frame[i + lag];
    }
    r[lag] = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
    if (r[lag] > best) best = r[lag];
  }
  if (best < 0.5) return null;
  // 배음 lag(주기의 배수)를 피하려고, 최댓값에 가까운 첫 지역 최댓값을 쓴다
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
      const d = r[lag - 1] - 2 * r[lag] + r[lag + 1];
      const shift = d < 0 ? (0.5 * (r[lag - 1] - r[lag + 1])) / d : 0;
      return sampleRate / (lag + shift);
    }
  }
  return null;
}

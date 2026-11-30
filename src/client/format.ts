/** 리포트 숫자 표시 전용: 점수·횟수는 정수, 그 밖은 소수 1자리 */
export const fmt1 = (n: number): string => (Number.isFinite(n) ? n.toFixed(1) : "–");
export const fmt0 = (n: number): string => (Number.isFinite(n) ? String(Math.round(n)) : "–");

// 🐢 배틀 연출 속도 (12/14 Jin "1만원 내면 게임 시간을 줄이기 전처럼 늘려준 버전으로")
// 12/12 송도 현장에서 연출을 약 15% 줄였다(BATTLE_PACE 2 → 1.6, 고정 대기 ×0.85, 효과 글씨 CSS ×0.8, 수액 준비 1.4 → 1.2초).
// 🏠 집에서 게임(참가권 `slow`) 아이는 줄이기 전 값으로 되돌린다. 표시는 <html data-pace="slow"> 하나 —
// CSS(globals.css 끝 `[data-pace='slow']`)와 JS(아래 함수)가 같은 표시를 본다. 미니게임 판정 시간은 그대로.

export const PACE_FAST = 1.6;
export const PACE_SLOW = 2;

export function setSlowPace(on: boolean) {
  if (typeof document === 'undefined') return;
  if (on) document.documentElement.dataset.pace = 'slow';
  else delete document.documentElement.dataset.pace;
}

export function isSlowPace(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.pace === 'slow';
}

/** 연출 멈춤 배수 (BATTLE_PACE) */
export function battlePace(): number {
  return isSlowPace() ? PACE_SLOW : PACE_FAST;
}

/** 결과 뒤 고정 대기(업적 정리·퀴즈·보스 등장) — 줄이기 전엔 ×1/0.85 */
export function waitMs(fastMs: number): number {
  return isSlowPace() ? Math.round(fastMs / 0.85) : fastMs;
}

// 🐢 배틀 연출 속도 (12/14 Jin "1만원 내면 게임 시간을 줄이기 전처럼 늘려준 버전으로")
// 12/12 송도 현장에서 연출을 약 15% 줄였다(BATTLE_PACE 2 → 1.6, 고정 대기 ×0.85, 효과 글씨 CSS ×0.8, 수액 준비 1.4 → 1.2초).
// 🏠 집에서 게임(참가권 `slow`) 아이는 줄이기 전 값으로 되돌린다. 표시는 <html data-pace="slow"> 하나 —
// CSS(globals.css 끝 `[data-pace='slow']`)와 JS(아래 함수)가 같은 표시를 본다. 미니게임 판정 시간은 그대로.

export const PACE_FAST = 1.6;
export const PACE_SLOW = 2;

// 🐌 12/27 Jin "무제한 이용권은 게임 속도를 지금보다 20% 느리게 — 다회를 최대한 못 하게": <html data-pace="up"> = 지금 속도 × 1.2
export const PACE_UP_RATE = 1.2;

export type PaceMode = 'slow' | 'up' | null;

export function setPace(mode: PaceMode) {
  if (typeof document === 'undefined') return;
  if (mode) document.documentElement.dataset.pace = mode;
  else delete document.documentElement.dataset.pace;
}

export function setSlowPace(on: boolean) {
  setPace(on ? 'slow' : null);
}

function paceMode(): PaceMode {
  if (typeof document === 'undefined') return null;
  const p = document.documentElement.dataset.pace;
  return p === 'slow' || p === 'up' ? p : null;
}

export function isSlowPace(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.pace === 'slow';
}

/** 연출 멈춤 배수 (BATTLE_PACE) */
export function battlePace(): number {
  const m = paceMode();
  return m === 'slow' ? PACE_SLOW : m === 'up' ? PACE_FAST * PACE_UP_RATE : PACE_FAST;
}

/** 결과 뒤 고정 대기(업적 정리·퀴즈·보스 등장) — 줄이기 전엔 ×1/0.85 */
export function waitMs(fastMs: number): number {
  const m = paceMode();
  return m === 'slow' ? Math.round(fastMs / 0.85) : m === 'up' ? Math.round(fastMs * PACE_UP_RATE) : fastMs;
}

/** 수액·알 연타 준비(읽는) 시간 — 누르는 4초는 그대로 */
export function sapReadyMs(fastMs: number): number {
  const m = paceMode();
  return m === 'slow' ? 1400 : m === 'up' ? Math.round(fastMs * PACE_UP_RATE) : fastMs;
}

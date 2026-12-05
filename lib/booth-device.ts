/**
 * 📟 부스 태블릿 표시 (12/5 Jin: "우리 태블릿으로 찍으면 게임을 더 할 수 있게, 다른 핸드폰으로 연결하면 순위를 보게")
 * 직원 메뉴(/admin) 맨 위 "📟 이 기기 = 부스 태블릿" 을 누르면 그 기기 localStorage 에 표시.
 * 표시가 있는 기기는 종이·카드 QR(/start?t=…)을 찍어도 랭킹 화면(/final)으로 안 보내고 평소처럼 게임으로 간다 (app/start/page.tsx StartGate).
 * ⚔️ 배틀 태블릿(/arena)도 부스 기기로 본다.
 */
import { isArenaDevice } from '@/lib/arena';

const KEY = 'g7bb-booth-device';

export function isBoothDevice(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(KEY) === '1' || isArenaDevice();
  } catch {
    return false;
  }
}

export function setBoothDevice(on: boolean) {
  try {
    if (on) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // 저장 못 해도 무시
  }
}

import { useEffect, useState } from 'react';
import { ClassRange, inClassRange, loadRoomSettings, saveClassRange, saveRoomMode } from './tournament';
import { getCurrentPlayer } from './session';

/**
 * 🧪 체험 모드 스위치 (2026-11-25 Jin: "아이들에게 행사용 내용을 볼 수 없게")
 *
 * 직원 메뉴에서 켜면 **같은 주소(g7bb.vercel.app)가 체험용 앱처럼** 바뀐다 — 종이 QR 이 이 주소로 찍혀 있어서 따로 버전을 만들 수 없었다.
 *   - 첫 화면: QR 찍기 · 내 카드 · 대결장만 (랭킹·배틀·뱃지·참가권 없음)
 *   - 다시 온 아이: 내 카드 / 새로 만들기만 (레벨업 접속 없음)
 *   - 카드 화면: 배틀 버튼 대신 "선생님이 배틀을 시작하면…" + 대결장
 *   - 행사용 화면(배틀·랭킹·갤러리·뱃지·팁·내 순위·다음 게임)은 주소로 들어와도 첫 화면으로 돌려보낸다 (app/experience-guard.tsx)
 * 직원 화면은 모드와 상관없이 그대로. 끄면 행사용으로 원래대로.
 *
 * 저장: T-ROOM 줄 survey.mode = 'class' (lib/tournament.ts). 기기마다 마지막 값을 기억해 두고(깜빡임 줄이기) 열 때마다 다시 확인한다.
 */

const LS_KEY = 'g7bb-exp-mode';
const LS_RANGE = 'g7bb-class-range';

export function rememberedMode(): boolean | null {
  try {
    const v = window.localStorage.getItem(LS_KEY);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return null;
  }
}
function rememberedRange(): ClassRange | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(LS_RANGE) || 'null');
    return v && Number.isFinite(v.from) && Number.isFinite(v.to) ? v : null;
  } catch {
    return null;
  }
}
function remember(on: boolean, range: ClassRange | null) {
  try {
    window.localStorage.setItem(LS_KEY, on ? '1' : '0');
    window.localStorage.setItem(LS_RANGE, JSON.stringify(range));
  } catch {
    // 기억 못 해도 괜찮다
  }
}

/** 사이트 전체 스위치(체험용) + 📚 도서관 반 번호 범위 */
export async function fetchRoomSettings(): Promise<{ on: boolean; range: ClassRange | null }> {
  try {
    const s = await loadRoomSettings();
    remember(s.on, s.range);
    return s;
  } catch {
    return { on: rememberedMode() ?? false, range: rememberedRange() };
  }
}

/**
 * 이 아이(번호)에게 체험용 화면을 보여줄까.
 * - 직원 메뉴에서 사이트 전체를 🏫 체험용으로 했으면 누구나
 * - 아니면 📚 도서관 반 번호 범위 안의 종이로 들어온 아이만 (12/11 — 같은 날 행사 부스는 행사용 그대로)
 * ticket 을 안 주면 지금 로그인한 아이의 번호, null 이면 번호 없음(= 사이트 전체 스위치만).
 * anyClass: 직원 큰 화면(/qr)처럼 아이와 상관없는 곳 — 범위가 정해져 있기만 해도 체험용.
 */
export async function fetchExperienceMode(ticket?: string | null, anyClass = false): Promise<boolean> {
  const s = await fetchRoomSettings();
  if (s.on) return true;
  if (!s.range) return false;
  if (anyClass) return true;
  let code = ticket;
  if (code === undefined) code = (await getCurrentPlayer().catch(() => null))?.ticket_code ?? null;
  return inClassRange(code, s.range);
}

export async function setExperienceMode(on: boolean): Promise<void> {
  await saveRoomMode(on);
  try {
    window.localStorage.setItem(LS_KEY, on ? '1' : '0');
  } catch {
    // 기억 못 해도 괜찮다
  }
}

export async function setClassRange(range: ClassRange | null): Promise<void> {
  await saveClassRange(range);
  try {
    window.localStorage.setItem(LS_RANGE, JSON.stringify(range));
  } catch {
    // 기억 못 해도 괜찮다
  }
}

/**
 * 화면에서 쓰는 값. 처음엔 기기에 기억된 값(없으면 null = 아직 모름), 곧 서버 값으로 바뀐다.
 * ticket: 아직 로그인 전인 화면(/start)에서 주소의 번호를 넘길 때. 안 주면 로그인한 아이 번호.
 */
export function useExperienceMode(ticket?: string | null, anyClass = false): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    // 처음 그림: 사이트 전체가 체험용이면 바로 true, 아니면 아직 모름(범위 확인 전)
    const remembered = rememberedMode();
    setOn(remembered === true ? true : rememberedRange() ? null : remembered);
    let alive = true;
    void fetchExperienceMode(ticket, anyClass).then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, [ticket, anyClass]);
  return on;
}

/** 체험 모드일 때 아이가 못 들어가는 행사용 화면 */
export const EVENT_ONLY_PATHS = ['/battle', '/ranking', '/gallery', '/badges', '/tips', '/my-rank', '/next-game', '/guide'];

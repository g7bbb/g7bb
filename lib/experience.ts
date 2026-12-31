import { useEffect, useState } from 'react';
import { ClassRange, RoomKey, RoomSettings, currentRoom, loadRoomSettings, roomForTicket, saveClassRange, saveCreateTheme, saveRoomMode, themeForRoom } from './tournament';
import { getCurrentPlayer } from './session';
import { CREATURE, CREATURE_EMOJI, creatureEmojiOf, creatureOf } from './theme';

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
type Ranges = Record<RoomKey, ClassRange | null>;
const NO_RANGES: Ranges = { '': null, '1': null, '2': null };
function rememberedRanges(): Ranges | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(LS_RANGE) || 'null');
    return v && typeof v === 'object' && '1' in v ? { ...NO_RANGES, ...v } : null;
  } catch {
    return null;
  }
}
function anyRange(r: Ranges | null): boolean {
  return !!r && Object.values(r).some(Boolean);
}
function remember(on: boolean, ranges: Ranges) {
  try {
    window.localStorage.setItem(LS_KEY, on ? '1' : '0');
    window.localStorage.setItem(LS_RANGE, JSON.stringify(ranges));
  } catch {
    // 기억 못 해도 괜찮다
  }
}

/** 사이트 전체 스위치(체험용) + 📚 도서관 반 번호 범위(방마다) */
export async function fetchRoomSettings(room: RoomKey = currentRoom()): Promise<RoomSettings> {
  try {
    const s = await loadRoomSettings(room);
    remember(s.on, s.ranges);
    return s;
  } catch {
    const ranges = rememberedRanges() ?? NO_RANGES;
    return { on: rememberedMode() ?? false, range: ranges[room], ranges, themes: { '': null, '1': null, '2': null } };
  }
}

/**
 * 이 아이(번호)에게 체험용 화면을 보여줄까.
 * - 직원 메뉴에서 사이트 전체를 🏫 체험용으로 했으면 누구나
 * - 아니면 📚 도서관 반 번호(도서관 1·2) 안의 종이로 들어온 아이만 (12/11 — 같은 날 행사 부스는 행사용 그대로)
 * ticket 을 안 주면 지금 로그인한 아이의 번호, null 이면 번호 없음(= 사이트 전체 스위치만).
 * anyClass: 직원 큰 화면(/qr)처럼 아이와 상관없는 곳 — 범위가 하나라도 있으면 체험용.
 */
export async function fetchExperienceMode(ticket?: string | null, anyClass = false): Promise<boolean> {
  const s = await fetchRoomSettings();
  if (s.on) return true;
  if (!anyRange(s.ranges)) return false;
  if (anyClass) return true;
  let code = ticket;
  if (code === undefined) code = (await getCurrentPlayer().catch(() => null))?.ticket_code ?? null;
  return roomForTicket(code, s.ranges) !== null;
}

/**
 * 🐞 이 아이의 만들기 주제 (12/13 Jin "그 행사장에서는 그걸로 통일") — 아이 번호가 든 도서관, 아니면 🎪 행사장('')의 값.
 * 못 읽으면 null (만들기 화면은 예전처럼 아이가 🦖/🐞 고름).
 */
export async function fetchCreateTheme(ticket?: string | null): Promise<'insect' | 'dino' | null> {
  return (await fetchCreateSetting(ticket))?.theme ?? null;
}
/**
 * 만들기 화면용: 주제 + 고정 여부 (12/13 Jin "행사장은 원래처럼 아이가 공룡/곤충을 고르게").
 * 📚 도서관 반 번호 아이 = 그 도서관 주제로 **고정**(버튼 숨김) · 🎪 행사장 아이 = 직원이 고른 주제로 **시작만**, 🦖/🐞 버튼은 그대로.
 */
export async function fetchCreateSetting(ticket?: string | null): Promise<{ theme: 'insect' | 'dino'; locked: boolean } | null> {
  try {
    const s = await loadRoomSettings();
    const room = roomForTicket(ticket, s.ranges);
    return { theme: themeForRoom(room ?? '', s.themes), locked: room !== null };
  } catch {
    return null;
  }
}
/** 큰 화면(다같이 보기·QR): 이 기기 장소의 주제 */
export async function fetchRoomTheme(room: RoomKey = currentRoom()): Promise<'insect' | 'dino' | null> {
  try {
    return themeForRoom(room, (await loadRoomSettings()).themes);
  } catch {
    return null;
  }
}
export async function setCreateTheme(theme: 'insect' | 'dino' | null, room: RoomKey = ''): Promise<void> {
  await saveCreateTheme(theme, room);
}

export async function setExperienceMode(on: boolean): Promise<void> {
  await saveRoomMode(on);
  try {
    window.localStorage.setItem(LS_KEY, on ? '1' : '0');
  } catch {
    // 기억 못 해도 괜찮다
  }
}

export async function setClassRange(range: ClassRange | null, room: RoomKey): Promise<void> {
  await saveClassRange(range, room);
  try {
    const r = rememberedRanges() ?? { ...NO_RANGES };
    r[room] = range;
    window.localStorage.setItem(LS_RANGE, JSON.stringify(r));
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
    setOn(remembered === true ? true : anyRange(rememberedRanges()) ? null : remembered);
    let alive = true;
    void fetchExperienceMode(ticket, anyClass).then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, [ticket, anyClass]);
  return on;
}

/** 체험 모드일 때 아이가 못 들어가는 행사용 화면 */
export const EVENT_ONLY_PATHS = ['/battle', '/ranking', '/gallery', '/badges', '/tips', '/my-rank', '/next-game', '/guide', '/quiz-play', '/deco'];

/** 큰 화면 글자용: 이 기기 장소(📍 직원 메뉴)의 주제 이름 — 처음엔 사이트 기본, 곧 그 장소 값 (12/13 Jin "그 행사장은 그걸로 통일") */
export function useRoomCreature(): { creature: string; emoji: string } {
  const [v, setV] = useState({ creature: CREATURE, emoji: CREATURE_EMOJI });
  useEffect(() => {
    let alive = true;
    void fetchRoomTheme().then((t) => {
      if (alive && t) setV({ creature: creatureOf(t), emoji: creatureEmojiOf(t) });
    });
    return () => {
      alive = false;
    };
  }, []);
  return v;
}

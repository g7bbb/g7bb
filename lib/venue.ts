// 🛝 상설 장소 — 로라바운스 천호점 (12/24 Jin: "키즈카페에서는 카드뽑기만 해서 내일부터 매일 · 랭킹판 새로 · 게임 시간은 원래대로")
//
// 일산 행사(부스)와 **같은 날 같은 사이트**에서 돌아서, 종이 번호 범위로 나눈다 (도서관 반 번호와 같은 방식).
//   - 그 범위 번호 종이로 들어온 아이 = 로라바운스 세계: 랭킹·순위판·배틀 상대·갤러리가 로라바운스 아이들끼리만 (테스트 세계처럼, lib/test-world.ts)
//   - 일산 순위·/final·대회 결과에는 안 나오고, 일산 아이도 로라바운스 순위에 안 나온다
//   - 배틀 연출은 12/12 줄이기 전 속도(lib/pace.ts slow) — Jin "원래 게임시간대로 혹은 조금 늘릴"
//   - 셀피 카드 왼쪽 위·엽서 행사 이름 = 로라바운스 천호점
//   - 랭킹 기간 = 시작(12/25 0시)부터 끝없이 (매일 하는 상설 장소라서). 일산 행사가 끝나도 안 바뀐다.
// 번호 범위는 직원 메뉴에서 저장 → 기본 T-ROOM 줄 survey.venueRanges.lora (마이그레이션 없음). 비어 있으면 로라바운스 아이 없음.
import { supabase } from './supabaseClient';
import { normalizeTicket } from './ticket';

export type VenueKey = 'lora';
export interface VenueInfo {
  key: VenueKey;
  name: string;
  short: string;
  emoji: string;
  /** 랭킹을 세기 시작하는 시각 (UTC) */
  from: string;
}
export const LORA: VenueInfo = {
  key: 'lora',
  name: '로라바운스 천호점',
  short: '로라바운스',
  emoji: '🛝',
  from: '2026-12-24T15:00:00Z', // 12/25 0시 (한국)
};
export const VENUES: VenueInfo[] = [LORA];
/**
 * 🎁 로라바운스 순위 선물 (12/30 Jin "1월 24일(일)까지 순위에 있는 친구에게 선물을 줍니다 · 선물은 아직 안 정했거든").
 * TV 영상(/lora-promo) 선물 장면 날짜 + 로라바운스 카드 QR 을 찍은 화면(/start 다시 온 화면)의 선물 칸이 여기를 따른다.
 * 선물이 정해지면 LORA_PRIZES 에 한 줄씩 넣으면 "곧 공개" 대신 목록이 나온다.
 */
export const LORA_PRIZE_UNTIL = '1월 24일(일)';
export const LORA_PRIZE_LINE = `${LORA_PRIZE_UNTIL}까지 순위에 있는 친구에게 선물을 줍니다`;
export const LORA_PRIZES: { rank: string; text: string }[] = [];

export function venueInfo(key: VenueKey): VenueInfo {
  return VENUES.find((v) => v.key === key) ?? LORA;
}

export interface TicketRange {
  from: number;
  to: number;
}
export type VenueRanges = Record<VenueKey, TicketRange | null>;
export const NO_VENUE_RANGES: VenueRanges = { lora: null };

function asRange(v: any): TicketRange | null {
  const from = Number(v?.from);
  const to = Number(v?.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to < from) return null;
  return { from: Math.floor(from), to: Math.floor(to) };
}
export function asVenueRanges(v: any): VenueRanges {
  return { lora: asRange(v?.lora) };
}

// 마지막으로 읽은 값 — 기기에 기억해서 카드처럼 바로 그려야 하는 곳(셀피 카드)이 기다리지 않게
const LS = 'g7bb-venue-ranges';
let cached: VenueRanges | null = null;
export function cachedVenueRanges(): VenueRanges {
  if (cached) return cached;
  try {
    if (typeof window !== 'undefined') cached = asVenueRanges(JSON.parse(window.localStorage.getItem(LS) || 'null'));
  } catch {
    // 못 읽으면 없음
  }
  return cached ?? NO_VENUE_RANGES;
}
function remember(r: VenueRanges) {
  cached = r;
  try {
    window.localStorage.setItem(LS, JSON.stringify(r));
  } catch {
    // 기억 못 해도 괜찮다
  }
}

/** 기본 T-ROOM 줄에서 장소 번호 범위를 읽는다 (실패하면 기기에 기억한 값) */
export async function loadVenueRanges(): Promise<VenueRanges> {
  try {
    const { data, error } = await supabase.from('players').select('survey').eq('ticket_code', 'T-ROOM').order('created_at', { ascending: true }).limit(1);
    if (error) throw error;
    const r = asVenueRanges(((data as any[]) ?? [])[0]?.survey?.venueRanges);
    remember(r);
    return r;
  } catch {
    return cachedVenueRanges();
  }
}

export function ticketNumber(ticket: string | null | undefined): number | null {
  const m = /^A-(\d{3})$/.exec(normalizeTicket(ticket ?? '') ?? '');
  return m ? Number(m[1]) : null;
}
/** 이 번호가 든 상설 장소 (없으면 null = 행사 부스) */
export function venueOfTicket(ticket: string | null | undefined, ranges: VenueRanges = cachedVenueRanges()): VenueKey | null {
  const n = ticketNumber(ticket);
  if (n === null) return null;
  for (const v of VENUES) {
    const r = ranges[v.key];
    if (r && n >= r.from && n <= r.to) return v.key;
  }
  return null;
}

// 📺 이 기기가 있는 곳 (순위판·자동 인쇄·촬영부스가 어느 장소 아이를 보여줄지) — '' = 행사 부스
const DEVICE_KEY = 'g7bb-venue-device';
export function deviceVenue(): VenueKey | null {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(DEVICE_KEY) === 'lora' ? 'lora' : null;
  } catch {
    return null;
  }
}
export function setDeviceVenue(v: VenueKey | null) {
  try {
    if (v) window.localStorage.setItem(DEVICE_KEY, v);
    else window.localStorage.removeItem(DEVICE_KEY);
  } catch {
    // 저장 못 해도 무시
  }
}
/** 주소 ?venue=lora 가 있으면 그걸, 없으면 기기에 고른 곳 */
export function venueFromUrlOrDevice(): VenueKey | null {
  try {
    const q = new URLSearchParams(window.location.search).get('venue');
    if (q === 'lora') return 'lora';
    if (q === 'event' || q === '') return null;
  } catch {
    // 주소를 못 읽으면 기기 값
  }
  return deviceVenue();
}

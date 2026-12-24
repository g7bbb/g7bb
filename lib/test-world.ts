// 🧪 세계 나누기 — 테스트 번호(10/3) + 🛝 상설 장소(12/24 로라바운스 천호점)
//
// 테스트 번호(A-900~, `isTestTicket`)로 만든 곤충은 **테스트 번호 아이들에게만** 보이고,
// 진짜 아이들의 배틀 상대·랭킹·갤러리·예쁜 곤충 심사에는 안 나온다. 반대도 마찬가지.
// 12/24: 로라바운스 번호 범위(직원 메뉴, lib/venue.ts) 아이들도 **로라바운스끼리만** — 같은 날 일산 행사와 안 섞이게.
//
// 세계: '' = 행사 부스(기본) · 'test' · 'lora'. 번호는 players 에만 있어서, 화면마다 players 의 id·번호만 가볍게 받아와 나눈다 (그림 없음, 수십 KB).
// WorldMap 에는 **기본 세계가 아닌 아이만** 들어 있다 → 예전처럼 `map.has(id)` = "이번 행사 순위에서 뺄 아이".
// ⚠️ 받아오기에 실패하면 빈 Map = "모두 기본 세계" 로 본다. 화면이 멈추는 것보다 낫다.
import { supabase } from './supabaseClient';
import { isTestTicket } from './ticket';
import { Player } from './types';
import { SEASON_FROM } from './event-config';
import { VenueKey, VenueRanges, cachedVenueRanges, loadVenueRanges, venueInfo, venueOfTicket } from './venue';

export type World = '' | 'test' | VenueKey;
export type WorldMap = Map<string, World>;

export function worldOfTicket(code: string | null | undefined, ranges: VenueRanges = cachedVenueRanges()): World {
  if (isTestTicket(code)) return 'test';
  return venueOfTicket(code, ranges) ?? '';
}

/** 그 세계의 랭킹 기록을 세기 시작하는 시각 — 상설 장소는 장소 시작부터(행사가 바뀌어도 그대로), 나머지는 이번 행사 */
export function worldSeasonFrom(world: World): string {
  return world && world !== 'test' ? venueInfo(world).from : SEASON_FROM;
}

/** 기본 세계가 아닌 아이들의 player id → 세계 */
export async function loadWorldMap(): Promise<WorldMap> {
  try {
    const [{ data }, ranges] = await Promise.all([supabase.from('players').select('id, ticket_code').limit(5000), loadVenueRanges()]);
    const map: WorldMap = new Map();
    (data || []).forEach((row: any) => {
      const w = worldOfTicket(row.ticket_code, ranges);
      if (w) map.set(row.id, w);
    });
    return map;
  } catch {
    return new Map();
  }
}
/** 예전 이름 (10/3) — 이제 테스트 + 상설 장소 아이 */
export const loadTestPlayerIds = loadWorldMap;

/** 이 아이의 세계 (로그인 안 했으면 기본 세계) */
export function worldOfPlayer(player: Pick<Player, 'id' | 'ticket_code'> | null | undefined, map?: WorldMap): World {
  if (!player) return '';
  return map?.get(player.id) ?? worldOfTicket(player.ticket_code);
}
/** 이 아이가 테스트 세계에 있나 */
export function isTestPlayer(player: Pick<Player, 'ticket_code'> | null | undefined): boolean {
  return !!player && isTestTicket(player.ticket_code);
}

/** 이 곤충(만든 아이)이 보는 사람과 같은 세계인가 */
export function sameWorld(ownerId: string, map: WorldMap, viewer: World): boolean {
  return (map.get(ownerId) ?? '') === viewer;
}

/**
 * 조금씩 끊어 불러오는 화면(갤러리·심사)용 — 쿼리 단계에서 같은 세계만 거른다.
 * 받아온 뒤 거르면 한 페이지가 비거나 모자라서 "더 보기" 가 엉킨다.
 */
export function filterWorldQuery<Q extends { in: any; not: any }>(query: Q, map: WorldMap, viewer: World): Q {
  if (viewer) {
    const ids = Array.from(map.entries())
      .filter(([, w]) => w === viewer)
      .map(([id]) => id);
    return query.in('player_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  }
  const ids = Array.from(map.keys());
  if (!ids.length) return query;
  return query.not('player_id', 'in', `(${ids.join(',')})`);
}

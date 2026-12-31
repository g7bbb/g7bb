/**
 * 🔒 이 기기 순위 제한 (12/27 Jin, 일산 킨텍스 — 한 아이가 한 태블릿으로 카드를 20장 넘게 만들어 10위까지 줄 세우려 함)
 *
 * - 직원이 그 태블릿에서 직원 메뉴 "🔒 이 기기 순위 제한" 을 켠다 → 그 기기 localStorage 에 묶음 이름(group)을 적는다.
 * - 켜진 기기에서 **그 뒤에** 만든 곤충은 `insects.stats.rankGroup = group` 표시를 달고 저장된다 (app/upload/page.tsx).
 * - 순위를 매기는 화면은 배틀 기록을 받은 뒤 `applyRankLimit()` 을 거친다 →
 *   같은 묶음 곤충들 중 **점수가 높은 순으로 최대 4장(RANK_LIMIT_MAX)만** 남기고 나머지 곤충의 기록은 순위에서 뺀다.
 *   능력치·배틀·카드는 그대로라 아이 화면에서는 티가 안 난다. 다른 아이 기록은 안 건드린다.
 * - 끄기: 그 기기에서 다시 누르면 새 곤충에 표시를 안 단다. 이미 표시된 곤충은 계속 최대 4장만 센다.
 *   제한을 통째로 없애려면 아래 RANK_LIMIT_ON = false 한 줄.
 * - 서버에 기기 정보가 없어서(부스 표시도 localStorage 뿐) 켜기 전에 만든 카드는 표시가 없다 →
 *   그 아이 번호를 알면 RANK_LIMIT_TICKETS 에 넣으면 그 번호들의 기존 카드도 같은 묶음으로 센다 (기본은 비어 있음 = 끔).
 */
import { supabase } from '@/lib/supabaseClient';
import { normalizeTicket } from '@/lib/ticket';
import { ILSAN_EVENT } from '@/lib/event-config';

/** 제한 전체 스위치 — false 면 표시가 있어도 순위를 예전처럼 센다 */
export const RANK_LIMIT_ON = true;

/**
 * 켜기 전에 만든 카드까지 묶을 종이 번호 (기본 비어 있음 = 끔).
 * group 에 기기 화면에 보이는 묶음 이름을 넣으면 그 기기에서 만든 카드와 합쳐서 최대 4장, 비우면 번호끼리만 최대 4장.
 * 예: [{ group: 'dev-1227-ab12', tickets: ['A-123', 'A-124'] }]
 */
export const RANK_LIMIT_TICKETS: { group?: string; tickets: string[] }[] = [];

/**
 * 곤충 이름으로 묶기 (12/27 Jin — 메가스피노 아이, 직원 카톡 캡처의 이름들. 비우면 끔).
 * **일산 행사 기간(ILSAN_EVENT)** 에 만든 카드 중 이름이 이 목록과 같은 것(띄어쓰기만 무시)을 찾아
 * 그 카드들의 **종이 번호 전부를 한 아이로** 보고, 그 번호들 카드 중 센 순 최대 4장만 순위에 올린다.
 * ⚠️ 같은 이름을 다른 아이가 지었으면 그 아이도 같이 묶인다 → 직원 전체 순위(/admin/ranking)에 🔒 표시로 확인.
 */
export const RANK_LIMIT_NAMES: { group?: string; names: string[] }[] = [
  { group: 'names-1227', names: ['골드헤라클래스', '골드기가노', '레인보우 스테고', '메가스피노', '디노레인저', '메가파워똥를가져가', '메가파워똥을가져가', '매거썬더모사', '메가썬더모사'] },
];

const KEY = 'g7bb-rank-limit';

/** 이 기기에 켜진 묶음 이름 (꺼져 있으면 null) */
export function deviceRankGroup(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const v = window.localStorage.getItem(KEY);
    return v && /^[a-z0-9-]{4,40}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** 켜기(새 묶음 이름) / 끄기 */
export function setDeviceRankLimit(on: boolean): string | null {
  try {
    if (!on) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    const now = new Date(Date.now() + 9 * 3600_000); // 한국 날짜
    const md = `${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
    const rand = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
    const group = `dev-${md}-${rand}`;
    window.localStorage.setItem(KEY, group);
    return group;
  } catch {
    return null;
  }
}

type Row = { player_id: string; insect_id: string; score: number };

/** 한 묶음에서 순위에 오를 수 있는 카드 수 (12/27 Jin "최대 4개 정도 — 나중에 한 애들이 순위를 바꿀 수 있으니까") */
export const RANK_LIMIT_MAX = 4;

/**
 * 같은 묶음 곤충 중 점수가 높은 순으로 max 장의 기록만 남긴다 (순수 함수 — 시험하기 쉽게).
 * insectGroup: 곤충 id → 묶음 · playerGroup: 아이 id → 묶음 (번호로 묶은 기존 카드)
 */
export function capRankGroups<T extends Row>(
  rows: T[],
  insectGroup: Map<string, string>,
  playerGroup: Map<string, string> = new Map(),
  max: number = RANK_LIMIT_MAX,
): T[] {
  if (!insectGroup.size && !playerGroup.size) return rows;
  const groupOf = (r: Row) => insectGroup.get(r.insect_id) ?? playerGroup.get(r.player_id);
  // 묶음마다 곤충별 최고 점수
  const best = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const g = groupOf(r);
    if (!g) continue;
    const m = best.get(g) ?? new Map<string, number>();
    if (r.score > (m.get(r.insect_id) ?? -Infinity)) m.set(r.insect_id, r.score);
    best.set(g, m);
  }
  const keep = new Set<string>();
  best.forEach((m) => {
    Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, Math.max(1, max))
      .forEach(([id]) => keep.add(id));
  });
  return rows.filter((r) => !groupOf(r) || keep.has(r.insect_id));
}

let cache: { at: number; insects: Map<string, string>; players: Map<string, string> } | null = null;
const CACHE_MS = 60_000;

/** 표시 붙은 곤충·번호를 받아온다 (1분 기억). 실패하면 빈 값 → 순위는 예전처럼 그대로 뜬다. */
async function loadGroups() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const insects = new Map<string, string>();
  const players = new Map<string, string>();
  try {
    for (let page = 0; page < 5; page++) {
      const { data, error } = await supabase
        .from('insects')
        .select('id, g:stats->>rankGroup')
        .not('stats->>rankGroup', 'is', null)
        .range(page * 1000, page * 1000 + 999);
      if (error) break;
      (data || []).forEach((r: any) => r.g && insects.set(r.id, String(r.g)));
      if (!data || data.length < 1000) break;
    }
    const all = RANK_LIMIT_TICKETS.flatMap((t, i) => t.tickets.map((k) => ({ ticket: normalizeTicket(k), group: t.group || `tickets-${i}` })));
    const valid = all.filter((t) => !!t.ticket);
    if (valid.length) {
      const { data } = await supabase.from('players').select('id, ticket_code').in('ticket_code', valid.map((t) => t.ticket as string));
      (data || []).forEach((p: any) => {
        const hit = valid.find((t) => t.ticket === p.ticket_code);
        if (hit) players.set(p.id, hit.group);
      });
    }
    // 곤충 이름으로 묶기 → 그 카드 주인(종이 번호)들을 한 묶음으로
    const squash = (v: string) => v.replace(/\s+/g, '');
    const nameGroups = RANK_LIMIT_NAMES.flatMap((n, i) => n.names.filter((x) => squash(x)).map((x) => ({ name: x.trim(), key: squash(x), group: n.group || `names-${i}` })));
    if (nameGroups.length) {
      // 띄어쓰기가 다를 수 있어서 붙인 이름·띄운 이름 둘 다로 찾는다
      const variants = Array.from(new Set(nameGroups.flatMap((n) => [n.name, n.key])));
      const { data } = await supabase
        .from('insects')
        .select('player_id, nickname')
        .in('nickname', variants)
        .gte('created_at', ILSAN_EVENT.from) // 🔒 일산 아이라 일산 기간에 고정 (12/31 — 이번 행사를 따라가면 수원으로 바꿀 때 풀림)
        .lte('created_at', ILSAN_EVENT.to!);
      (data || []).forEach((r: any) => {
        const hit = nameGroups.find((n) => n.key === squash(String(r.nickname || '')));
        if (hit && r.player_id && !players.has(r.player_id)) players.set(r.player_id, hit.group);
      });
    }
  } catch {
    // 못 받으면 제한 없이
  }
  cache = { at: Date.now(), insects, players };
  return cache;
}

/** 직원 화면용: 묶인 아이 id → 묶음 이름 (🔒 표시) */
export async function rankLimitedPlayers(): Promise<Map<string, string>> {
  if (!RANK_LIMIT_ON) return new Map();
  return (await loadGroups()).players;
}

/** 순위 화면용: 받은 배틀 기록에서 묶음당 최대 4장만 남긴다 */
export async function applyRankLimit<T extends Row>(rows: T[]): Promise<T[]> {
  if (!RANK_LIMIT_ON || !rows.length) return rows;
  const g = await loadGroups();
  return capRankGroups(rows, g.insects, g.players);
}

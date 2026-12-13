// 🏆 대회별 결과 (12/13 Jin: "첫 대전 대회부터 각 대회 20위까지 + 내 QR 로 내 순위 + 각 대회 선물 링크 — 참가자들에게 링크로 보내서 순위대로 선물")
// 화면: /results. 순위 기준은 /final 과 같다 — 그 대회 기간 기록(rankingWindow) · 아이별 최고 점수 · 같은 점수 같은 등수 · 테스트 번호(900~) 빠짐.
import { supabase } from '@/lib/supabaseClient';
import { DAEJEON_EVENT, EVENTS, INCHEON_EVENT, BUSAN_EVENT, CURRENT_EVENT, type EventInfo } from '@/lib/event-config';
import { rankingWindow } from '@/lib/final-ranking';
import { loadTestPlayerIds } from '@/lib/test-world';

/** 대회 버튼 (왼쪽부터 오래된 대회) */
export const RESULT_EVENTS: { ev: EventInfo; key: string; emoji: string; label: string }[] = [
  { ev: DAEJEON_EVENT, key: 'daejeon', emoji: '🐞', label: '대전' },
  { ev: INCHEON_EVENT, key: 'incheon', emoji: '🏙️', label: '인천' },
  { ev: BUSAN_EVENT, key: 'busan', emoji: '🌊', label: '부산' },
  { ev: CURRENT_EVENT, key: 'songdo', emoji: '🦖', label: '송도' },
].filter((x) => EVENTS.includes(x.ev));

/**
 * 🎁 대회별 선물 안내 링크 — Jin 이 카톡 채널 글 주소를 주면 여기에 넣는다.
 * 비어 있으면 화면 버튼이 카톡 채널 첫 화면으로 간다 ("선물 안내는 채널에서").
 */
export const PRIZE_LINKS: Record<string, string> = {
  daejeon: '',
  incheon: '',
  busan: '',
  songdo: '',
};

export interface RankedEntry {
  player_id: string;
  insect_id: string;
  score: number;
  rank: number;
}

/** 그 대회 전체 순위 (그림 없이 3칸만 → 가볍다) */
export async function loadEventRanking(ev: EventInfo): Promise<RankedEntry[]> {
  const win = rankingWindow(ev);
  const rows: { player_id: string; insect_id: string; score: number }[] = [];
  for (let page = 0; page < 30; page++) {
    let q = supabase.from('battles').select('player_id, insect_id, score').gte('created_at', win.from);
    if (win.to) q = q.lt('created_at', win.to);
    const { data, error } = await q.order('score', { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    rows.push(...((data || []) as any));
    if (!data || data.length < 1000) break;
  }
  const testIds = await loadTestPlayerIds().catch(() => new Set<string>());
  const best = new Map<string, { score: number; insect_id: string }>();
  rows.forEach((b) => {
    if (testIds.has(b.player_id)) return;
    const cur = best.get(b.player_id);
    if (!cur || b.score > cur.score) best.set(b.player_id, { score: b.score, insect_id: b.insect_id });
  });
  const sorted = Array.from(best.entries())
    .map(([player_id, v]) => ({ player_id, insect_id: v.insect_id, score: v.score }))
    .sort((a, b) => b.score - a.score);
  // 같은 점수는 같은 등수
  let lastScore = Number.NaN;
  let lastRank = 0;
  return sorted.map((r, i) => {
    if (r.score !== lastScore) {
      lastScore = r.score;
      lastRank = i + 1;
    }
    return { ...r, rank: lastRank };
  });
}

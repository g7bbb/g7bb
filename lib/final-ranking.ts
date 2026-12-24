// 🏆 QR → 랭킹 화면(/final) 규칙 (12/5 Jin)
// - "게임을 마친 사람은 무조건 볼 수 있게" — 부산 아이는 행사가 끝나기 전이라도 게임을 다 했으면 QR → 랭킹.
// - "대전·인천에서 한 사람들은 자기들의 순위를" — 마지막으로 논 행사의 랭킹을 보여준다.
// - 볼 수 있는 건 finalRankingCloseAt()(부산 행사 끝 + 1주일)까지. 그 뒤엔 QR 이 평소처럼.
import { supabase } from '@/lib/supabaseClient';
import { CURRENT_EVENT, EVENT_END, SEASON_FROM, eventFor, finalRankingCloseAt, finalRankingOpen, type EventInfo } from '@/lib/event-config';
import { findPlayerByTicket } from '@/lib/session';
import { gameIsOver, homeReady, isPending } from '@/lib/game-state';
import { normalizeTicket } from '@/lib/ticket';
import { loadVenueRanges, venueOfTicket } from '@/lib/venue';

/** 그 행사 랭킹에 세는 기록 구간 — 이번 행사는 행사 끝 시각까지 */
export function rankingWindow(ev: EventInfo): { from: string; to: string | null } {
  if (ev === CURRENT_EVENT) return { from: SEASON_FROM, to: EVENT_END };
  return { from: ev.from, to: ev.to ?? null };
}

/** 이 아이가 마지막으로 논 행사 — 마지막 배틀(없으면 마지막 곤충)의 시각으로 */
export async function lastEventForPlayer(playerId: string): Promise<EventInfo> {
  const { data: b } = await supabase.from('battles').select('created_at').eq('player_id', playerId).order('created_at', { ascending: false }).limit(1);
  if (b?.[0]?.created_at) return eventFor(b[0].created_at);
  const { data: i } = await supabase.from('insects').select('created_at').eq('player_id', playerId).order('created_at', { ascending: false }).limit(1);
  return eventFor(i?.[0]?.created_at ?? null);
}

/** QR(/start?t=…)로 온 아이를 랭킹 화면으로 보낼까 */
export async function shouldShowFinal(rawTicket: string, now = Date.now()): Promise<boolean> {
  if (now >= finalRankingCloseAt().getTime()) return false;
  const ticket = normalizeTicket(rawTicket);
  if (!ticket) return finalRankingOpen(now);
  // 🛝 로라바운스 아이는 매일 하는 곳이라 일산 행사 /final 로 안 보낸다 (12/24, lib/venue.ts)
  if (venueOfTicket(ticket, await loadVenueRanges())) return false;
  const player = await findPlayerByTicket(ticket);
  // 🏠 집에서 게임(입금 확인됨) 아이는 게임이 남아 있으면 랭킹 대신 게임으로 (12/14 Jin)
  if (player && homeReady(player, now)) return false;
  if (finalRankingOpen(now)) return true; // 행사가 끝났으면 누구나
  if (!player || isPending(player)) return false; // 처음 온 아이 → 평소처럼 등록
  const ev = await lastEventForPlayer(player.id);
  if (ev !== CURRENT_EVENT) return true; // 대전·인천 아이 → 자기 행사 랭킹
  return gameIsOver(player, now); // 부산 아이 → 게임을 다 했으면
}

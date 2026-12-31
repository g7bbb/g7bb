// 🔒 끝난 행사의 게임 막기 (12/31 Jin). 화면(client)에서만 쓴다 — lib/final-ranking.ts 는 서버 화면(/champion-prizes)도 불러서 따로 뺐다.
import { EVENTS, eventFor, type EventInfo } from '@/lib/event-config';
import { lastEventForPlayer, rankingWindow } from '@/lib/final-ranking';
import { isBoothDevice } from '@/lib/booth-device';
import { fetchExperienceMode } from '@/lib/experience';
import { homeReady, isPending } from '@/lib/game-state';
import { findPlayerByTicket } from '@/lib/session';
import { isTestTicket, normalizeTicket } from '@/lib/ticket';
import { loadVenueRanges, venueOfTicket } from '@/lib/venue';

/**
 * 🔒 끝난 뒤 게임을 아예 막는 행사 (12/31 Jin "일산게임은 이제 접속 못하게 — QR 로 들어오면 순위만 확인").
 * 여기 short 를 적은 행사의 아이는 끝나는 시각부터 QR 로 게임에 못 들어간다. 다시 열려면 목록에서 빼면 된다.
 */
export const GAME_CLOSED_EVENTS = ['일산'];

/**
 * 이 번호의 게임이 막혔나. 막힌 아이는 /final(순위)만 본다.
 * 안 막는 아이: 🧪 테스트 번호 · 🛝 로라바운스 · 🏠 집에서 게임이 남은 아이 · 다른 행사 아이.
 * 📟 부스 기기와 📚 체험용은 부르는 쪽에서 먼저 뺀다 (`gameClosedHere`).
 */
export async function isGameClosed(rawTicket: string | null | undefined, now = Date.now()): Promise<boolean> {
  const ended = (ev: EventInfo) => {
    if (!GAME_CLOSED_EVENTS.includes(ev.short)) return false;
    const to = rankingWindow(ev).to;
    return !!to && now >= Date.parse(to);
  };
  if (!EVENTS.some(ended)) return false; // 막을 행사가 없으면 조회도 안 한다
  const ticket = rawTicket ? normalizeTicket(rawTicket) : null;
  if (!ticket || isTestTicket(ticket)) return false;
  if (venueOfTicket(ticket, await loadVenueRanges())) return false;
  const player = await findPlayerByTicket(ticket);
  if (player && homeReady(player, now)) return false;
  if (!player || isPending(player)) return ended(eventFor(new Date(now).toISOString())); // 안 쓴 종이 → 지금 때의 행사로 본다 (수원 시작 전 = 일산이라 막힘)
  return ended(await lastEventForPlayer(player.id));
}

/** 이 기기에서 이 번호의 게임이 막혔나 (부스 태블릿·체험용은 안 막음) */
export async function gameClosedHere(ticket: string | null | undefined): Promise<boolean> {
  if (isBoothDevice()) return false;
  if (!(await isGameClosed(ticket))) return false;
  return !(await fetchExperienceMode(ticket ?? null));
}

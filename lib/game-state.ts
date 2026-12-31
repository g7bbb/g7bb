import { supabase } from './supabaseClient';
import { Player } from './types';
import { ROUNDS_PER_GAME, Tier, TierKey, TIERS, tierForPlayer } from './tiers';
import { isTestTicket, normalizeTicket } from './ticket';
import { EVENT_END } from './event-config';

// ─────────────────────────────────────────────────────────────
// 참여 횟수 · 30분 대기 · 뱃지 기록 (2026-10-01 Jin 확정)
//
//   1게임 = 랭킹 도전 1번 (3판) + 랭커와 연습 게임 1판
//   재참여는 **30분 뒤** (그 게임을 시작한 시각부터)
//   몇 게임 할 수 있는지는 종이 번호 앞 글자(금액)로 정해진다 → `lib/tiers.ts`
//
// ⚠️ **새 칸(컬럼)을 만들지 않고 `players.survey`(원래 있던 jsonb) 안의 `game` 에 넣는다.**
// 행사 이틀 전이라 DB 구조를 바꾸는 작업(마이그레이션)을 피하려는 것이다.
// survey 에 있던 설문 답은 건드리지 않고 `game` 만 고친다 (`saveGameState`).
//
// ⚠️ 이 기록은 화면(브라우저)에서 쓴다. RLS 가 꺼진 베타라 마음먹으면 고칠 수는 있지만,
// 부스에서 아이가 그럴 일은 없다고 보고 받아들인 위험이다.
// ─────────────────────────────────────────────────────────────

/** 재참여 대기. 12/27 Jin "30분 기다리기 없게해줘" → 0 (모든 참가권 바로 다음 게임). 되돌리려면 30 * 60 * 1000 */
export const COOLDOWN_MS: number = 0;
const HOUR_MS = 60 * 60 * 1000;

export interface PlaySession {
  /** 이 게임을 시작한 시각 (ISO) — 30분 대기는 여기서부터 잰다 */
  at: string;
  /** 랭킹 도전을 시작했는지 */
  ladder?: boolean;
  /** 랭커와 연습 게임을 했는지 */
  practice?: boolean;
  /**
   * 🎓🎀 이 게임을 배틀 대신 퀴즈모드·꾸미기모드에 썼는지 (12/31 Jin "1만원은 놀이 하나 선택, 시작 전에만 변경 가능").
   * 없으면 배틀(또는 아직 안 고름). 무제한은 게임을 안 쓰고 셋 다 자유 (`startPlay`).
   */
  play?: 'quiz' | 'deco';
  playDone?: boolean;
  /** 다시 와서 레벨업을 받은 게임인지 (한 게임에 한 번만) */
  leveled?: boolean;
  /** 다시 와서 "새 곤충 만들기" 를 고른 게임인지 */
  newInsect?: boolean;
  /** 그 새 곤충을 실제로 저장했는지 (한 게임에 곤충 하나) */
  insectMade?: boolean;
  /**
   * 🛟 랭킹 도전이 몇 판까지 갔는지 (10/3 Jin "1만원 아이가 1판만 하면 게임이 끝나버려").
   * 전에는 배틀 화면 안에만 있어서, 중간에 🏆 랭킹 같은 다른 화면으로 나가면 남은 판이 사라지고
   * '게임 끝' 로그아웃까지 됐다. 이제 판이 끝날 때마다 여기 적고, 다시 오면 **이어서** 한다.
   * targets 는 배틀 화면의 상대 요약(OpponentSummary). 비어 있으면 그때 랭킹 3명으로 다시 채운다.
   */
  ladderRun?: SavedLadder;
}

export interface SavedLadder {
  targets: any[];
  index: number;
  used: number;
  log: { rank: number; nickname: string; won: boolean; bot?: boolean }[];
  bossAfter: number | null;
  bossDone: boolean;
  bonus?: boolean;
  /** 보너스 스테이지 상품을 무조건 "레벨 1 업" 으로 (2만원 이상 첫 보너스, lib/bonus-stage.ts planLadderEvent) */
  bonusLevel?: boolean;
  /**
   * 🧠 퀴즈 흐름으로 시작한 게임인지 (12/4 Jin, 부산부터). true 면:
   * 1판 뒤 쉬어가는 퀴즈(quizMid) · 3판 뒤 마지막 퀴즈(quizFinal) — 마지막 퀴즈를 맞추면 extraRound = 한 판 더.
   * 이 칸이 없는 옛 기록은 예전처럼 3판에서 끝.
   */
  quizFlow?: boolean;
  quizMid?: boolean;
  quizFinal?: 'right' | 'wrong';
  extraRound?: boolean;
  /** 이번 게임에서 맞힌 퀴즈 수 (랭킹 점수 보너스, lib/quiz/record.ts quizScoreMultiplier) */
  quizRight?: number;
  /** 🐣 어린이모드로 시작한 게임 (12/31, lib/play-mode.ts) — quizFlow 없음 */
  kid?: boolean;
}

/** 이 게임의 랭킹 도전 판 수 (마지막 퀴즈를 맞추면 한 판 더) */
export function ladderLimit(run: Pick<SavedLadder, 'extraRound'> | null | undefined): number {
  return ROUNDS_PER_GAME + (run?.extraRound ? 1 : 0);
}

/** 3판을 다 했는데 마지막 퀴즈를 아직 안 풀었는지 */
export function finalQuizPending(run: Pick<SavedLadder, 'quizFlow' | 'quizFinal' | 'used'> | null | undefined): boolean {
  return !!run?.quizFlow && run.used >= ROUNDS_PER_GAME && !run.quizFinal;
}

/** 랭킹 도전 한 게임의 판 수 */
export const LADDER_ROUNDS = ROUNDS_PER_GAME;

/** 이 게임의 랭킹 도전을 **다 끝냈는지** (시작 안 했으면 false). 옛 기록(판 수가 안 적힌 것)은 끝난 것으로 본다. */
export function ladderComplete(s: PlaySession | undefined): boolean {
  if (!s?.ladder) return false;
  const run = s.ladderRun;
  if (!run) return true;
  if (finalQuizPending(run)) return false; // 🧠 마지막 퀴즈가 남았으면 아직 (다시 오면 퀴즈부터)
  return run.used >= ladderLimit(run) || (run.targets.length > 0 && run.index >= run.targets.length);
}

/** 이어서 할 랭킹 도전 (시작했는데 아직 판이 남은 것) */
export function ladderToResume(player: Player | null | undefined): SavedLadder | null {
  if (!player) return null;
  const last = readGameState(player).sessions.slice(-1)[0];
  return last?.ladder && last.ladderRun && !ladderComplete(last) ? last.ladderRun : null;
}

export interface GameState {
  sessions: PlaySession[];
  /** 뱃지 key → 처음 받은 시각 (ISO). 화면에서 바로 계산되는 뱃지는 여기 안 적는다. */
  badges: Record<string, string>;
  /** 직원이 올려준 참가권 (없으면 종이 번호 앞 글자로 정함) */
  tier?: TierKey;
  /**
   * 마지막으로 센 뱃지 개수 (2026-10-01 뱃지 버프). 이 아이 곤충이 **상대로 나올 때** 버프를 주려고 적어둔다.
   * 상대의 뱃지를 배틀마다 처음부터 세면 조회가 너무 많아서, 본인이 뱃지·배틀 화면을 열 때 갱신한다.
   */
  badgeCount?: number;
  /**
   * 친구·가족 번호 (2026-10-01 Jin: "친구나 가족과 함께하면 레벨업 속도 +10%").
   * 아이가 친구 번호를 적으면 **양쪽 다** 서로의 번호가 들어간다. 하나라도 있으면 버프.
   */
  friends?: string[];
  /**
   * ⏩ 직원이 30분 대기를 풀어준 게임 (그 게임의 시작 시각 `at`). 10/2 Jin: "부스가 한가하면 30분 전에도".
   * 마지막 게임의 `at` 과 같으면 그 게임 뒤의 대기만 없어진다 (다음 게임을 시작하면 다시 30분).
   */
  waivedAt?: string;
  /** ➕ 직원이 서비스로 더 준 게임 수 (`grantExtraGame`) */
  extraGames?: number;
  /** 🎯 연습 게임에서 만난 상대 곤충 id (10/4 Jin: "연습한 상대에게 승리 확률 +10%", `PRACTICE_EDGE`) */
  practiced?: string[];
  /** 🏠 집에서 게임: 쓸 수 있는 게임 수 **합계** (직원이 확인할 때마다 '그때까지 시작한 게임 수 + 10', `grantHomePlay`) */
  homeAllow?: number;
  /** 🏠 집에서 게임: 입금 확인을 기다리는 중 (직원 화면 /admin/home-game 목록에 뜬다) */
  homePending?: boolean;
  /** 🏠 집에서 게임 요청 시각 · 직원이 확인한 시각 */
  homeReqAt?: string;
  homeOkAt?: string;
}

/** 한국 날짜 (YYYY-MM-DD) — 5만원 "하루만" 을 세려고 */
export function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function readGameState(player: Pick<Player, 'survey'> | null | undefined): GameState {
  const raw = (player?.survey as any)?.game ?? {};
  return {
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    badges: raw.badges && typeof raw.badges === 'object' ? raw.badges : {},
    ...(raw.tier && TIERS[raw.tier as TierKey] ? { tier: raw.tier as TierKey } : {}),
    ...(Number.isFinite(raw.badgeCount) ? { badgeCount: Number(raw.badgeCount) } : {}),
    ...(Array.isArray(raw.friends) ? { friends: raw.friends.filter((t: unknown) => typeof t === 'string') } : {}),
    ...(typeof raw.waivedAt === 'string' ? { waivedAt: raw.waivedAt } : {}),
    ...(Number.isFinite(raw.extraGames) && raw.extraGames > 0 ? { extraGames: Math.floor(raw.extraGames) } : {}),
    // ⚠️ 새 칸을 GameState 에 넣으면 여기에도 꼭 넣을 것 — 안 넣으면 다음 저장 때 지워진다 (10/4 practiced 에서 실제로 겪음)
    ...(Array.isArray(raw.practiced) ? { practiced: raw.practiced.filter((t: unknown) => typeof t === 'string') } : {}),
    ...(Number.isFinite(raw.homeAllow) && raw.homeAllow > 0 ? { homeAllow: Math.floor(raw.homeAllow) } : {}),
    ...(raw.homePending === true ? { homePending: true } : {}),
    ...(typeof raw.homeReqAt === 'string' ? { homeReqAt: raw.homeReqAt } : {}),
    ...(typeof raw.homeOkAt === 'string' ? { homeOkAt: raw.homeOkAt } : {}),
  };
}

export interface PlayStatus {
  tier: Tier;
  state: GameState;
  /** 시작한 게임 수 */
  used: number;
  /** 남은 게임 수 (무제한이면 Infinity) */
  left: number;
  /** 다음 게임까지 남은 시간(ms). 0 이면 지금 바로 가능 */
  cooldownMs: number;
  /** 5만원(하루권)인데 첫 게임 날이 지나서 끝났는지 */
  expired: boolean;
  /** 지금 새 게임을 시작할 수 있는지 (횟수 남음 + 30분 지남) */
  canStartNew: boolean;
  /** 이미 시작했지만 랭킹 도전을 아직 안 한 게임이 있는지 */
  ladderPending: boolean;
  /** 이미 시작했지만 연습 게임을 아직 안 한 게임이 있는지 */
  practicePending: boolean;
  /** 🏠 1시간 제한 참가권(`Tier.perHour`)일 때 최근 1시간 안에 시작한 게임 수 */
  hourUsed?: number;
  /** 지금 랭킹 도전을 할 수 있는지 */
  canLadder: boolean;
  /** 지금 연습 게임을 할 수 있는지 */
  canPractice: boolean;
}

export function playStatus(player: Player, now = Date.now()): PlayStatus {
  const tier = tierForPlayer(player);
  const state = readGameState(player);
  const last = state.sessions[state.sessions.length - 1];
  const used = state.sessions.length;
  // 테스트 번호(900번대)는 횟수·30분 대기 없이 계속 (lib/ticket.ts)
  const test = isTestTicket(player.ticket_code);
  // 5만원은 첫 게임을 한 **그날만** (한국 날짜). 날짜가 바뀌면 남은 게임이 있어도 끝 (10/2 Jin)
  const first = state.sessions[0];
  // 🏠 집에서 하기(perHour)는 행사가 끝나면(EVENT_END) 마감 (12/12 Jin "행사가 마무리될 때까지")
  const expired =
    !test &&
    ((!!tier.oneDay && !!first && kstDay(Date.parse(first.at)) !== kstDay(now)) ||
      (!!tier.perHour && now >= Date.parse(EVENT_END)));
  // ➕ 직원이 서비스로 더 준 게임 (`grantExtraGame`) — 하루권이 끝났어도 이건 쓸 수 있다
  const extra = state.extraGames ?? 0;
  // 🏠 집에서 게임(W)은 게임 수를 homeAllow(합계)로 센다
  const baseGames = tier.key === 'W' ? state.homeAllow ?? 0 : tier.games;
  const allowance = (expired ? Math.min(used, baseGames) : baseGames) + extra;
  const left = test ? Infinity : Math.max(0, allowance - used);
  const elapsed = last ? now - Date.parse(last.at) : Infinity;
  const waived = !!last && state.waivedAt === last.at;
  // ⏩ 2만원 이상은 30분 대기 없이 연달아 (Tier.continuous, 10/4 Jin)
  let cooldownMs = last && !test && !waived && !tier.continuous ? Math.max(0, COOLDOWN_MS - elapsed) : 0;
  // 🏠 1시간에 N게임 (Tier.perHour, 12/12 Jin): 최근 1시간 안에 시작한 게임이 N개면,
  // 그중 가장 먼저 시작한 게임이 1시간이 될 때까지 기다림. 직원이 풀어주면(waived) 바로.
  let hourUsed: number | undefined;
  if (tier.perHour) {
    const recent = state.sessions
      .map((x) => Date.parse(x.at))
      .filter((t) => Number.isFinite(t) && now - t < HOUR_MS)
      .sort((a, b) => a - b);
    hourUsed = recent.length;
    if (!test && !waived && recent.length >= tier.perHour) {
      cooldownMs = Math.max(0, recent[recent.length - tier.perHour] + HOUR_MS - now);
    }
  }
  const canStartNew = left > 0 && cooldownMs === 0;
  // 랭킹 도전을 시작했어도 판이 남았으면 아직 '할 수 있음' (이어하기)
  // (퀴즈·꾸미기에 쓴 게임은 배틀·연습을 할 수 없다)
  const ladderPending = !!last && !last.play && (!last.ladder || !ladderComplete(last));
  const practicePending = !!last && !last.play && !last.practice;
  return {
    tier,
    state,
    used,
    left,
    cooldownMs,
    expired,
    canStartNew,
    ladderPending,
    practicePending,
    hourUsed,
    canLadder: ladderPending || canStartNew,
    canPractice: practicePending || canStartNew,
  };
}

/** 서버에서 지금 기록을 다시 읽어옵니다. 다른 화면(다른 폰)에서 바뀌었을 수 있어서입니다. */
async function freshPlayer(playerId: string): Promise<Player | null> {
  const { data } = await supabase.from('players').select('*').eq('id', playerId).maybeSingle();
  return (data as Player) ?? null;
}

async function saveGameState(player: Player, game: GameState): Promise<Player> {
  const survey = { ...((player.survey as any) ?? {}), game };
  const { error } = await supabase.from('players').update({ survey }).eq('id', player.id);
  if (error) throw error;
  return { ...player, survey } as Player;
}

type Slot = 'ladder' | 'practice';

/**
 * 랭킹 도전 / 연습 게임을 **시작할 때** 부릅니다.
 * 이미 시작한 게임에 그 칸이 비어 있으면 거기 쓰고, 아니면 새 게임을 엽니다(= 1게임 사용).
 * 할 수 없으면 아이에게 보여줄 문구로 에러를 던집니다.
 */
export async function claimSlot(playerId: string, slot: Slot, run?: SavedLadder): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어. 종이 QR 을 다시 찍어줘!');
  const status = playStatus(player);
  const sessions = [...status.state.sessions];
  const last = sessions[sessions.length - 1];
  const extra = slot === 'ladder' && run ? { ladderRun: run } : {};

  // 판이 남은 랭킹 도전이 있으면 새 게임을 열지 않는다 (이어하기)
  if (slot === 'ladder' && last?.ladder && !ladderComplete(last)) return player;

  if (last && !last.play && !last[slot]) {
    sessions[sessions.length - 1] = { ...last, [slot]: true, ...extra };
  } else if (status.canStartNew) {
    sessions.push({ at: new Date().toISOString(), [slot]: true, ...extra });
  } else {
    throw new Error(blockedMessage(status));
  }
  return saveGameState(player, { ...status.state, sessions });
}

/** 랭킹 도전 한 판이 끝날 때마다 몇 판까지 갔는지 적는다. 실패해도 배틀은 그대로 간다. */
export async function saveLadderRun(playerId: string, run: SavedLadder): Promise<Player | null> {
  try {
    const player = await freshPlayer(playerId);
    if (!player) return null;
    const state = readGameState(player);
    const sessions = [...state.sessions];
    const last = sessions[sessions.length - 1];
    if (!last?.ladder) return null;
    sessions[sessions.length - 1] = { ...last, ladderRun: run };
    return await saveGameState(player, { ...state, sessions });
  } catch {
    return null;
  }
}

/**
 * 🛟 판 수가 안 적힌 랭킹 도전(10/3 이 수정 전에 시작한 것)을 battles 기록으로 되살린다.
 * 그 게임을 시작한 뒤 남은 랭킹 배틀 수를 세서, 3판이 안 됐으면 이어서 할 수 있게 적어둔다.
 * (연습·중간보스는 battles 에 안 남으므로 랭킹 도전 판만 세어진다)
 * 한 번 적으면 다시 안 센다. 실패하면 그대로 돌려준다.
 */
export async function repairLadderRun(player: Player): Promise<Player> {
  try {
    const state = readGameState(player);
    const sessions = [...state.sessions];
    const last = sessions[sessions.length - 1];
    if (!last?.ladder || last.ladderRun) return player;
    const { data, error } = await supabase
      .from('battles')
      .select('result')
      .eq('player_id', player.id)
      .gte('created_at', last.at)
      .limit(20);
    if (error) return player;
    const rows = data || [];
    const wins = rows.filter((r: any) => r.result === 'win').length;
    sessions[sessions.length - 1] = {
      ...last,
      ladderRun: { targets: [], index: wins, used: rows.length, log: [], bossAfter: null, bossDone: true },
    };
    return await saveGameState(player, { ...state, sessions });
  } catch {
    return player;
  }
}

/**
 * 🏁 이번 게임이 끝났는지 (자동 로그아웃 시계를 켤지). 배틀 준비 화면 · session-guard 가 같이 쓴다.
 * - 랭킹 도전을 지금 못 하면 끝 (연습 1판이 남았어도 — 연습은 덤)
 * - 마지막 게임의 랭킹 도전 3판을 다 했으면 횟수가 남아도 '이번 게임 끝' (다음 게임은 QR 로 다시, 10/3 저녁 Jin)
 * - 연습만 했거나 랭킹 도전 판이 남았으면 아직 아님 (10/3 Jin "1만원 아이가 연습·1판만 하면 끝나버려")
 */
export function gameIsOver(player: Player, now = Date.now()): boolean {
  const s = playStatus(player, now);
  const last = s.state.sessions[s.state.sessions.length - 1];
  // ⏩ 2만원 이상(연달아)은 게임이 남아 있으면 3판을 다 해도 끝이 아니다 — 바로 다음 게임
  if (s.tier.continuous && s.canStartNew) return false;
  if (last?.play) return !!last.playDone; // 🎓🎀 하던 퀴즈·꾸미기가 남았으면 아직
  return s.used > 0 && (!s.canLadder || ladderComplete(last));
}

/** ⏩ 이번 3판을 다 했고, 연달아 다음 게임을 바로 할 수 있는지 (2만원 이상) */
export function canContinueNow(player: Player, now = Date.now()): boolean {
  const s = playStatus(player, now);
  const last = s.state.sessions[s.state.sessions.length - 1];
  return !!s.tier.continuous && s.canStartNew && !!last && ladderComplete(last);
}

export type PlayKind = 'battle' | 'quiz' | 'deco';
export const PLAY_NAME: Record<PlayKind, string> = { battle: '⚔️ 배틀모드', quiz: '🎓 퀴즈모드', deco: '🎀 꾸미기모드' };

/** 무제한(5만·10만원)·테스트 번호 = 세 놀이 다 자유 */
export function isUnlimited(player: Player): boolean {
  if (isTestTicket(player.ticket_code)) return true;
  const t = tierForPlayer(player);
  return !Number.isFinite(t.games) && !t.perHour;
}

/**
 * 지금 이 놀이를 할 수 있는지.
 * 'free' 무제한 · 'new' 고르면 이번 게임이 이 놀이로 정해짐 · 'on' 이미 이 놀이를 골라서 하는 중 · 'no' 다른 놀이를 골랐거나 다 씀
 */
export function playAccess(player: Player, kind: PlayKind, now = Date.now()): 'free' | 'new' | 'on' | 'no' {
  const s = playStatus(player, now);
  const last = s.state.sessions[s.state.sessions.length - 1];
  if (isUnlimited(player)) return 'free';
  if (kind === 'battle') {
    if (last && !last.play && last.ladder && !ladderComplete(last)) return 'on';
    return s.canLadder ? 'new' : s.canPractice && last?.ladder ? 'on' : 'no';
  }
  if (last?.play === kind && !last.playDone) return 'on';
  // 아직 아무 놀이도 안 고른 게임(새 곤충·레벨업만 한 것)이 있거나, 새 게임을 열 수 있으면
  const open = !!last && !last.play && !last.ladder && !last.practice;
  return open || s.canStartNew ? 'new' : 'no';
}

/** 퀴즈모드·꾸미기모드를 **시작** 한다 (= 1만원은 이 놀이로 확정, 게임 하나를 씀). 무제한은 아무것도 안 적는다. */
export async function startPlay(playerId: string, kind: 'quiz' | 'deco'): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어. 종이 QR 을 다시 찍어줘!');
  const access = playAccess(player, kind);
  if (access === 'free' || access === 'on') return player;
  if (access === 'no') throw new Error(blockedMessage(playStatus(player)));
  const state = readGameState(player);
  const sessions = [...state.sessions];
  const last = sessions[sessions.length - 1];
  if (last && !last.play && !last.ladder && !last.practice) sessions[sessions.length - 1] = { ...last, play: kind };
  else sessions.push({ at: new Date().toISOString(), play: kind });
  return saveGameState(player, { ...state, sessions });
}

/** 퀴즈·꾸미기를 끝까지 했다. 실패해도 그대로 둔다(다시 들어오면 이어서). */
export async function finishPlay(playerId: string, kind: 'quiz' | 'deco'): Promise<Player | null> {
  try {
    const player = await freshPlayer(playerId);
    if (!player) return null;
    const state = readGameState(player);
    const sessions = [...state.sessions];
    const last = sessions[sessions.length - 1];
    if (last?.play !== kind || last.playDone) return player;
    sessions[sessions.length - 1] = { ...last, playDone: true };
    return await saveGameState(player, { ...state, sessions });
  } catch {
    return null;
  }
}

/** 🥇 무제한권 카드 수 한도 (12/31 Jin "카드 20개까지, 다시 만들기 없음") — 한 종이 번호로 만든 카드 전부 */
export const UNLIMITED_CARD_MAX = 20;
export function cardLimitReached(player: Player, insectCount: number): boolean {
  return isUnlimited(player) && !isTestTicket(player.ticket_code) && insectCount >= UNLIMITED_CARD_MAX;
}

/**
 * 다시 온 아이가 새 게임을 시작할 때 (QR 로 들어와 "새 곤충" 또는 "레벨업" 을 고른 순간).
 * 아직 안 쓴 게임이 남아 있으면 새로 열지 않고 그걸 이어갑니다.
 */
export async function checkIn(
  playerId: string,
  choice: { newInsect?: boolean; leveled?: boolean }
): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어. 종이 QR 을 다시 찍어줘!');
  const status = playStatus(player);
  if (!status.canStartNew) throw new Error(blockedMessage(status));
  const sessions = [...status.state.sessions, { at: new Date().toISOString(), ...choice }];
  return saveGameState(player, { ...status.state, sessions });
}

/** 다시 온 아이가 이번 게임에서 새 곤충을 만들 수 있는지 */
export function canMakeNewInsect(player: Player, insectCount: number): boolean {
  if (insectCount === 0) return true; // 첫 방문
  if (cardLimitReached(player, insectCount)) return false;
  // 🥇 무제한권은 어떤 놀이를 하든 20장까지 언제든 새 카드 (12/31 Jin)
  if (isUnlimited(player) && !isTestTicket(player.ticket_code)) return true;
  const last = readGameState(player).sessions.slice(-1)[0];
  return !!last?.newInsect && !last.insectMade;
}

/** 새 곤충을 저장한 뒤 표시 (한 게임에 곤충 하나) */
export async function markInsectMade(playerId: string): Promise<void> {
  const player = await freshPlayer(playerId);
  if (!player) return;
  const state = readGameState(player);
  const sessions = [...state.sessions];
  const last = sessions[sessions.length - 1];
  if (!last?.newInsect) return;
  sessions[sessions.length - 1] = { ...last, insectMade: true };
  await saveGameState(player, { ...state, sessions });
}

/** 뱃지를 받은 것으로 적어둡니다. 이미 있으면 아무것도 안 합니다. 실패해도 게임은 계속됩니다. */
export async function awardBadges(playerId: string, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    const player = await freshPlayer(playerId);
    if (!player) return;
    const state = readGameState(player);
    const fresh = keys.filter((key) => !state.badges[key]);
    if (fresh.length === 0) return;
    const badges = { ...state.badges };
    const now = new Date().toISOString();
    fresh.forEach((key) => (badges[key] = now));
    await saveGameState(player, { ...state, badges });
  } catch {
    // 뱃지는 장식이라 실패해도 배틀을 멈추지 않습니다.
  }
}

/** 뱃지 개수를 적어둡니다 (상대로 나올 때 버프용). 바뀌었을 때만 저장. 실패해도 그만. */
export async function saveBadgeCount(playerId: string, count: number): Promise<void> {
  try {
    const player = await freshPlayer(playerId);
    if (!player) return;
    const state = readGameState(player);
    if (state.badgeCount === count) return;
    await saveGameState(player, { ...state, badgeCount: count });
  } catch {
    // 장식에 가까운 기록이라 실패해도 넘어갑니다.
  }
}

// ── 🎯 연습한 상대 ─────────────────────────────────────
/**
 * 연습 게임에서 만난 상대와 다시 붙으면 내 점수 × 1.08 (10/4 Jin: "공격 패턴을 읽게 돼서 승리 확률 10% 더").
 * 시뮬레이션(같은 레벨): 50% → 59.7% · 레벨 2 낮은 상대에게: 38% → 48% — 승률이 약 10%p 오른다.
 */
export const PRACTICE_EDGE = 1.08;

export function practicedWith(player: Pick<Player, 'survey'> | null | undefined, insectId: string | null | undefined): boolean {
  return !!insectId && (readGameState(player).practiced ?? []).includes(insectId);
}

/** 연습 게임을 시작할 때 상대를 적어둔다. 실패해도 게임은 그대로 (버프만 없음). */
export async function savePracticed(playerId: string, insectId: string): Promise<Player | null> {
  try {
    const player = await freshPlayer(playerId);
    if (!player) return null;
    const state = readGameState(player);
    const list = state.practiced ?? [];
    if (list.includes(insectId)) return player;
    return await saveGameState(player, { ...state, practiced: [...list, insectId].slice(-50) });
  } catch {
    return null;
  }
}

// ── 친구·가족 버프 ─────────────────────────────────────
/** 친구 버프: 배틀·다시 왔을 때 받는 경험치 × 1.1 */
export const FRIEND_XP_BONUS = 1.1;

export function hasFriendBuff(player: Pick<Player, 'survey'> | null | undefined): boolean {
  return (readGameState(player).friends ?? []).length > 0;
}

/** 경험치 배수 (친구 버프가 있으면 1.1) */
export function friendXpMultiplier(player: Pick<Player, 'survey'> | null | undefined): number {
  return hasFriendBuff(player) ? FRIEND_XP_BONUS : 1;
}

/**
 * 친구 번호를 적었을 때. 그 번호가 **이미 등록된 아이**면 양쪽에 서로의 번호를 적는다.
 * 같이 시작하지 않았어도 된다 (번호만 알고 오면 됨). 돌려주는 값은 친구 이름.
 * 안 되면 아이에게 보여줄 문구로 에러를 던진다.
 */
export async function linkFriend(playerId: string, friendTicket: string): Promise<{ name: string; me: Player; waiting?: boolean }> {
  const me = await freshPlayer(playerId);
  if (!me) throw new Error('내 번호를 못 찾았어. 처음 화면에서 다시 들어와줘!');
  if (friendTicket === me.ticket_code) throw new Error('그건 내 번호야! 친구나 가족 번호를 적어줘.');
  const { data: friend } = await supabase.from('players').select('*').eq('ticket_code', friendTicket).maybeSingle();
  const add = (list: string[] | undefined, t: string) => Array.from(new Set([...(list ?? []), t])).slice(0, 10);
  const myState = readGameState(me);
  const saved = await saveGameState(me, { ...myState, friends: add(myState.friends, friendTicket) });
  // 🔁 10/3 Jin: "형제가 동시에 만들 때 친구가 아직 등록 전이라 버프가 안 켜져"
  // → 친구가 아직 안 들어왔어도 **내 쪽엔 바로 적고**, 친구가 나중에 시작하면 그때 친구 쪽에도 적는다(adoptFriendLinks).
  if (!friend) return { name: friendTicket, me: saved, waiting: true };
  // 친구 쪽에도 적는다. 실패해도 내 버프는 그대로.
  try {
    const theirState = readGameState(friend as Player);
    await saveGameState(friend as Player, { ...theirState, friends: add(theirState.friends, me.ticket_code ?? '') });
  } catch {
    // 친구 쪽 기록은 덤
  }
  return { name: (friend as Player).display_name || friendTicket, me: saved, waiting: isPending(friend as Player) };
}

/**
 * 나를 먼저 친구로 적어둔 아이들을 내 친구 목록에도 넣는다 (서로 버프).
 * 시작 화면에서 등록이 끝났을 때 · 곤충 만들기 화면을 열 때 부른다. 실패해도 조용히 넘어간다.
 */
export async function adoptFriendLinks(player: Player): Promise<Player> {
  try {
    if (!player.ticket_code) return player;
    const { data } = await supabase
      .from('players')
      .select('ticket_code')
      .contains('survey', { game: { friends: [player.ticket_code] } })
      .limit(20);
    const theirs = (data || []).map((r: any) => r.ticket_code).filter((t: string) => t && t !== player.ticket_code);
    const state = readGameState(player);
    const missing = theirs.filter((t: string) => !(state.friends ?? []).includes(t));
    if (!missing.length) return player;
    return await saveGameState(player, { ...state, friends: Array.from(new Set([...(state.friends ?? []), ...missing])).slice(0, 10) });
  } catch {
    return player;
  }
}

export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function blockedMessage(status: PlayStatus): string {
  const picked = status.state.sessions[status.state.sessions.length - 1]?.play;
  if (picked && status.left <= 0) return `이번에는 ${PLAY_NAME[picked]}를 골랐어! 다른 놀이는 다음에 또 하자.`;
  if (status.tier.perHour) {
    if (status.expired) return '🏠 행사가 끝나서 집에서 하기는 마감됐어! 카드·랭킹·뱃지는 계속 볼 수 있어.';
    return `⏳ ${formatCountdown(status.cooldownMs)} 뒤에 다음 게임! (집에서 하기는 1시간에 ${status.tier.perHour}게임)`;
  }
  if (status.expired && status.left <= 0) {
    return `${status.tier.price} 참가권은 첫날 하루만 쓸 수 있어! 카드·랭킹·뱃지는 계속 볼 수 있어.`;
  }
  if (status.left <= 0) {
    return `${status.tier.price} 참가권으로 할 수 있는 게임을 다 했어! 카드·랭킹·뱃지는 계속 볼 수 있어.`;
  }
  return `⏳ ${formatCountdown(status.cooldownMs)} 뒤에 다시 할 수 있어! (재참여는 30분 뒤)`;
}

/**
 * 아직 이름·설문을 안 한 "직원이 먼저 만든" 자리인지.
 * 직원이 금액을 먼저 올려주면 이름 없는 줄이 생긴다. 시작 화면은 이걸 **처음 온 아이**로 다룬다.
 */
export function isPending(player: Pick<Player, 'display_name'> | null | undefined): boolean {
  return !!player && !player.display_name?.trim();
}

/**
 * 직원 화면: 이 번호의 참가권을 바꿉니다 (`/admin/tier`).
 * 아이가 아직 시작 화면을 안 거쳤으면 **이름 없는 자리를 먼저 만들어 둡니다.**
 * 아이가 QR 을 찍으면 시작 화면이 그 자리에 이름·설문을 채웁니다 (app/start/page.tsx).
 */
export async function setTierForTicket(rawTicket: string, tier: TierKey): Promise<Player> {
  const ticket = normalizeTicket(rawTicket);
  if (!ticket) throw new Error('번호를 다시 확인해줘 (예: 14)');
  const { data: found, error: findError } = await supabase
    .from('players')
    .select('*')
    .eq('ticket_code', ticket)
    .maybeSingle();
  if (findError) throw findError;

  if (found) {
    const player = found as Player;
    const state = readGameState(player);
    return saveGameState(player, { ...state, tier });
  }

  const { data, error } = await supabase
    .from('players')
    .insert({ ticket_code: ticket, display_name: '', survey: { game: { sessions: [], badges: {}, tier } } })
    .select()
    .single();
  if (error) throw error;
  return data as Player;
}

/**
 * ➕ 직원이 게임 1개(3판)를 더 준다 (10/3 밤 Jin: "끝난 친구에게 서비스로 한 번 — 1만원을 한 번 더 누르면 1게임만 더").
 * 참가권 금액은 그대로 두고 `extraGames` 만 1 올린다 (3만원 아이를 1만원으로 내리지 않게).
 * 직원이 눈앞에서 주는 것이라 30분 대기도 같이 푼다.
 */
export async function grantExtraGame(playerId: string): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어.');
  const state = readGameState(player);
  const last = state.sessions[state.sessions.length - 1];
  return saveGameState(player, {
    ...state,
    extraGames: (state.extraGames ?? 0) + 1,
    ...(last ? { waivedAt: last.at } : {}),
  });
}

/**
 * ⏩ 직원이 30분 대기를 풀어준다 (10/2 Jin: "부스가 한가하면 30분 전에도 참여").
 * 직원 암호 확인은 부르는 쪽(화면)이 `/api/admin-auth` 로 먼저 한다. 게임 횟수는 그대로 — 기다리는 시간만 없앤다.
 */
export async function waiveCooldown(playerId: string): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어.');
  const state = readGameState(player);
  const last = state.sessions[state.sessions.length - 1];
  if (!last) return player;
  return saveGameState(player, { ...state, waivedAt: last.at });
}

// ───────────────────────── 🏠 집에서 게임 (12/14 Jin) ─────────────────────────
// 아이: /home-game 에서 자기 QR → `requestHomePlay` (대기 중) → 직원이 /admin/home-game 에서 입금 확인 → `grantHomePlay` (+10게임).
// 저장은 그 아이 players.survey.game 에만 한다(마이그레이션 없음). 직원 목록은 jsonb contains 로 찾는다.

/** 집에서 게임 1번 살 때 주는 게임 수 */
export const HOME_GAMES = 10;

/** 지금 집에서 바로 할 수 있는지 (집에서 게임 참가권 + 남은 게임) */
export function homeReady(player: Player, now = Date.now()): boolean {
  const s = playStatus(player, now);
  if (s.tier.key === 'W') return s.left > 0;
  // 이미 무제한 참가권(5만·10만원)인 아이도 직원이 확인했으면 바로
  return !!s.state.homeOkAt && !Number.isFinite(s.tier.games) && !s.tier.perHour;
}

/** 아이가 QR 을 찍었다 → 입금 확인 대기 (이미 대기 중이면 그대로) */
export async function requestHomePlay(playerId: string): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어.');
  const state = readGameState(player);
  if (state.homePending) return player;
  return saveGameState(player, { ...state, homePending: true, homeReqAt: new Date().toISOString() });
}

/**
 * 직원이 입금을 확인했다 → 10게임. 게임 수는 '지금까지 시작한 게임 수(또는 전에 받은 합계 중 큰 것) + 10'.
 * 이미 무제한 참가권(5만·10만원)이면 참가권은 그대로 두고 확인만 적는다(내려가지 않게).
 */
export async function grantHomePlay(playerId: string): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어.');
  const state = readGameState(player);
  const cur = tierForPlayer(player);
  const okAt = new Date().toISOString();
  if (!Number.isFinite(cur.games) && !cur.perHour) {
    return saveGameState(player, { ...state, homePending: false, homeOkAt: okAt });
  }
  const base = Math.max(state.homeAllow ?? 0, state.sessions.length);
  return saveGameState(player, {
    ...state,
    tier: 'W',
    homeAllow: base + HOME_GAMES,
    homePending: false,
    homeOkAt: okAt,
  });
}

/** 직원이 요청을 목록에서 지운다 (입금이 안 됐거나 잘못 찍은 경우) */
export async function dismissHomeRequest(playerId: string): Promise<Player> {
  const player = await freshPlayer(playerId);
  if (!player) throw new Error('참가 정보를 못 찾았어.');
  return saveGameState(player, { ...readGameState(player), homePending: false });
}

/** 직원 화면 목록: 대기 중인 아이 / 집에서 하는 아이(참가권 W) */
export async function loadHomeList(): Promise<{ pending: Player[]; active: Player[] }> {
  const [a, b] = await Promise.all([
    supabase.from('players').select('*').contains('survey', { game: { homePending: true } }).limit(200),
    supabase.from('players').select('*').contains('survey', { game: { tier: 'W' } }).limit(300),
  ]);
  if (a.error) throw a.error;
  if (b.error) throw b.error;
  const at = (p: Player, k: 'homeReqAt' | 'homeOkAt') => (readGameState(p)[k] ?? '');
  const pending = ((a.data as Player[]) ?? []).sort((x, y) => at(x, 'homeReqAt').localeCompare(at(y, 'homeReqAt')));
  const active = ((b.data as Player[]) ?? [])
    .filter((p) => !readGameState(p).homePending)
    .sort((x, y) => at(y, 'homeOkAt').localeCompare(at(x, 'homeOkAt')));
  return { pending, active };
}

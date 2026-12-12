// 🧠 퀴즈 기록 — players.survey.quiz.log (원래 있던 jsonb → 마이그레이션 없음)
//
// stage: 'start'(게임 시작) · 'mid'(1판 뒤) · 'final'(3판 뒤, 맞추면 한 판 더)
// 아직 랭킹 점수에는 안 들어간다 (11/29 "퀴즈 점수 합산" 은 Jin 답 대기). 같은 문제를 되도록 다시 안 내는 데 쓴다.

import { supabase } from '@/lib/supabaseClient';
import type { Player } from '@/lib/types';
import { readGameState } from '@/lib/game-state';

export type QuizStage = 'start' | 'mid' | 'final';

/**
 * 🏆 퀴즈를 맞힌 아이와 못 맞힌 아이의 **랭킹 점수 차이** (12/4 Jin).
 * 이번 게임에서 맞힌 퀴즈 1개마다 랭킹 도전 점수 × (1 + 0.05). 한 게임 최대 3개 = +15%.
 * 배틀 점수가 중심이고 퀴즈는 보조 (11/29 Jin "배틀 점수 비중이 더 크다"). 숫자는 여기 한 곳.
 */
export const QUIZ_SCORE_BONUS = 0.05;

export function quizScoreMultiplier(rightCount: number): number {
  return 1 + QUIZ_SCORE_BONUS * Math.max(0, Math.min(3, rightCount || 0));
}

export interface QuizLogEntry {
  id: string;
  stage: QuizStage;
  picked: number;
  correct: boolean;
  at: string;
  /**
   * 🆙 맞춘 퀴즈 = 레벨 +1 (12/4 Jin). 배틀 중에 맞춘 건 그 자리에서 올려서 true.
   * 곤충을 만들기 전(/start 시작 퀴즈)에 맞춘 건 false 로 적어두고, /upload 가 곤충을 만들 때 올려준다 (`pendingQuizLevels`).
   */
  leveled?: boolean;
  /**
   * 🏫 체험용(교실·도서관)에서 맞추면 레벨 대신 **공격력 또는 수비력 +1**(포인트 1개 = +2.5%, `lib/alloc.ts`) — 아이가 고른다 (12/13 Jin).
   * 레벨처럼 leveled: false 로 적어두고 /upload 가 곤충을 만들 때 `stats.alloc` 에 얹는다 (`pendingQuizRewards`).
   */
  boost?: 'atk' | 'def';
}

export function readQuizLog(player: Pick<Player, 'survey'> | null | undefined): QuizLogEntry[] {
  const log = (player?.survey as any)?.quiz?.log;
  return Array.isArray(log) ? log : [];
}

export function seenQuizIds(player: Pick<Player, 'survey'> | null | undefined): string[] {
  const entry = (player?.survey as any)?.quiz?.entry?.answers;
  // 오래된 것 → 최근 것 순서 (pickQuiz 가 다 본 아이에게 가장 오래전 문제를 고를 때 씀). 옛 시작 퀴즈(entry)가 제일 오래됨
  return [...(entry ? Object.keys(entry) : []), ...readQuizLog(player).map((e) => e.id)];
}

/**
 * 이번 게임에서 시작 퀴즈를 아직 안 풀었는지.
 * 시작 퀴즈 수 < 지금까지 연 게임 수(이번 게임 포함) 이면 아직. 처음 온 아이는 /start 에서 미리 풀어서 1 = 1.
 */
export function needStartQuiz(player: Pick<Player, 'survey'>): boolean {
  const starts = readQuizLog(player).filter((e) => e.stage === 'start').length;
  return starts < Math.max(1, readGameState(player).sessions.length);
}

/** 한 문제 기록을 덧붙인다 (다른 기록은 그대로). 실패해도 게임은 그대로 — null */
export async function saveQuizAnswer(playerId: string, entry: QuizLogEntry): Promise<Player | null> {
  try {
    const { data } = await supabase.from('players').select('*').eq('id', playerId).maybeSingle();
    if (!data) return null;
    const player = data as Player;
    const prev = (player.survey as any) ?? {};
    const quiz = { ...(prev.quiz ?? {}), log: [...readQuizLog(player), entry].slice(-60) };
    const survey = { ...prev, quiz };
    const { error } = await supabase.from('players').update({ survey }).eq('id', playerId);
    if (error) return null;
    return { ...player, survey } as Player;
  } catch {
    return null;
  }
}

/** 곤충을 만들기 전에 맞춘 퀴즈 중 아직 레벨로 안 바꾼 개수 */
export function pendingQuizLevels(player: Pick<Player, 'survey'> | null | undefined): number {
  return readQuizLog(player).filter((e) => e.correct && e.leveled === false).length;
}

/** 곤충을 만들기 전에 맞춘 퀴즈의 상: 레벨(행사용) 개수 + 공격력·수비력 포인트(체험용 `boost`) */
export function pendingQuizRewards(player: Pick<Player, 'survey'> | null | undefined): { levels: number; atk: number; def: number } {
  const out = { levels: 0, atk: 0, def: 0 };
  readQuizLog(player).forEach((e) => {
    if (!e.correct || e.leveled !== false) return;
    if (e.boost === 'atk') out.atk += 1;
    else if (e.boost === 'def') out.def += 1;
    else out.levels += 1;
  });
  return out;
}

/** 곤충을 만들며 레벨로 바꿨으면 표시 (다시 안 주게). 실패해도 그대로 */
export async function markQuizLevelsApplied(playerId: string): Promise<void> {
  try {
    const { data } = await supabase.from('players').select('*').eq('id', playerId).maybeSingle();
    if (!data) return;
    const player = data as Player;
    const prev = (player.survey as any) ?? {};
    const log = readQuizLog(player).map((e) => (e.correct && e.leveled === false ? { ...e, leveled: true } : e));
    await supabase.from('players').update({ survey: { ...prev, quiz: { ...(prev.quiz ?? {}), log } } }).eq('id', playerId);
  } catch {
    // 다음에 또 시도
  }
}

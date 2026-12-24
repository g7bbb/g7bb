import { BodyPartScores } from './types';

// ─────────────────────────────────────────────────────────────
// ⚔️🛡️🧠🍀 능력치 4타입 (2026-12-25 Jin, 킨텍스·로라바운스 현장)
//
// 왜: 꼼꼼한 아이들이 신체 부위 7칸을 1~5점으로 하나하나 고르느라 만들기가 15~20분 걸렸다.
//     → 숫자 고르기를 빼고 **타입 버튼 4개 중 하나만** 누른다. 누르면 밸런스 도형이 그 타입 모양으로 바뀐다.
//
// 계산은 그대로: 타입마다 **신체 부위 점수 묶음(preset)** 이 정해져 있고, 그 점수로 예전과 똑같이 능력치를 낸다
//   (insects.body_parts 에 그대로 저장 → 배틀·카드·포스터·OMR 코드 하나도 안 바뀜).
// 고른 타입은 insects.stats.type 에 적는다 (jsonb, 마이그레이션 없음). 상성은 배틀 엔진(rollSide)이 이걸 본다.
//
// 상성 (화살표 쪽이 이김):  ⚔️ 공격 → 🧠 지능 → 🍀 럭키 → 🛡️ 방어 → ⚔️ 공격
//   공격이 지능을: 생각할 틈도 없이 밀어붙여!
//   지능이 럭키를: 운은 머리로 다 계산할 수 있어!
//   럭키가 방어를: 단단한 갑옷 틈을 운 좋게 쏙!
//   방어가 공격을: 아무리 세게 때려도 끄떡없어!
//
// ⚠️ 옛 방식(부위 7칸 1~5점)으로 돌아가려면 USE_STAT_TYPES = false 한 줄. 옛 곤충(타입 없음)은 상성 없이 그대로 싸운다.
// ⚠️ 숫자를 고치면 tools/sim/types.ts 를 돌려 볼 것 (타입끼리 상성 없을 때 50% 안팎, 상성 이긴 쪽 60% 안팎).
// ─────────────────────────────────────────────────────────────

/** true = 만들기 화면에서 타입 버튼 4개 · false = 예전처럼 부위 7칸 1~5점 */
export const USE_STAT_TYPES = true;

export type StatTypeKey = 'atk' | 'def' | 'int' | 'luck';

export interface StatType {
  key: StatTypeKey;
  label: string;
  emoji: string;
  /** 버튼 아래 한 줄 */
  short: string;
  /** 누르면 크게 보여주는 설명 */
  desc: string;
  /** 이 타입이 이기는 타입 */
  beats: StatTypeKey;
  beatsWhy: string;
  parts: BodyPartScores;
}

export const STAT_TYPES: StatType[] = [
  {
    key: 'atk',
    label: '공격형',
    emoji: '⚔️',
    short: '세게 때려!',
    desc: '공격력이 제일 세! 상대 HP 를 팍팍 깎아. 대신 몸이 무거워서 잘 못 피해.',
    beats: 'int',
    beatsWhy: '생각할 틈도 없이 밀어붙여!',
    parts: { head: 5, legs: 5, armor: 3, wings: 2, eyes: 2, instinct: 2, genetics: 1 },
  },
  {
    key: 'def',
    label: '방어형',
    emoji: '🛡️',
    short: '끄떡없어!',
    desc: '수비력·HP 가 제일 높아! 맞아도 끄떡없이 오래 버텨. 대신 공격은 조금 약해.',
    beats: 'atk',
    beatsWhy: '아무리 세게 때려도 끄떡없어!',
    parts: { head: 3, legs: 2, armor: 5, wings: 5, eyes: 5, instinct: 5, genetics: 5 },
  },
  {
    key: 'int',
    label: '지능형',
    emoji: '🧠',
    short: '똑똑하게!',
    desc: '지능이 제일 높아! 똑똑해서 공격도 수비도 골고루 잘해.',
    beats: 'luck',
    beatsWhy: '운은 머리로 다 계산할 수 있어!',
    parts: { head: 5, legs: 2, armor: 3, wings: 3, eyes: 4, instinct: 4, genetics: 3 },
  },
  {
    key: 'luck',
    label: '럭키가이형',
    emoji: '🍀',
    short: '운이 좋아!',
    desc: '회피력이 제일 높고 운이 좋아! 상대 필살기를 쏙쏙 피하고 크리티컬도 잘 터져. 대신 몸이 약해.',
    beats: 'def',
    beatsWhy: '단단한 갑옷 틈을 운 좋게 쏙!',
    parts: { head: 2, legs: 3, armor: 2, wings: 1, eyes: 1, instinct: 5, genetics: 3 },
  },
];

/** 타입끼리 상성에서 이긴 쪽 힘 +10% (출신지 상성 +7% 와 따로 곱한다) */
export const TYPE_MATCHUP_BONUS = 0.1;
/** 🍀 럭키가이형 크리티컬 확률 + (기본 12%) */
export const LUCKY_CRIT_BONUS = 0.05;

export function statTypeOf(key: unknown): StatType | null {
  return STAT_TYPES.find((t) => t.key === key) ?? null;
}

/** 저장된 insects.stats 에서 타입을 꺼낸다 (옛 곤충은 null) */
export function readStatType(stats: unknown): StatTypeKey | null {
  return statTypeOf((stats as any)?.type)?.key ?? null;
}

/** 1 이김 / 0 상관없음 / -1 짐 */
export function typeMatchup(mine: StatTypeKey | null | undefined, theirs: StatTypeKey | null | undefined): -1 | 0 | 1 {
  if (!mine || !theirs || mine === theirs) return 0;
  if (statTypeOf(mine)?.beats === theirs) return 1;
  if (statTypeOf(theirs)?.beats === mine) return -1;
  return 0;
}

/** 이 타입을 이기는 타입 */
export function typeWeakTo(key: StatTypeKey): StatType | null {
  return STAT_TYPES.find((t) => t.beats === key) ?? null;
}

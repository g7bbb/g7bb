// 🎮 (체험용) 토너먼트 미니게임 — 12/13 Jin "도서관 체험에서 배틀이 너무 길어.
//   둘이 동시에 미니게임(수액 빨리 먹기 · 참나무 쪼개기, 연타)을 하고, 이긴 아이는 카드에 칭호 배지가 붙게.
//   경기의 50% 는 미니게임, 50% 는 원래 카드 배틀"
//
// 뼈대: 판마다 정해지는 씨앗(Match.seed)으로 종류를 정한다 → 큰 화면·배틀 태블릿 두 대가 서로 묻지 않아도 같은 게임을 띄운다.
// 아이 태블릿은 누른 횟수를 자기 신호(DuelSignal.taps)에 적고, 큰 화면이 더 많이 누른 쪽을 이긴 걸로 적는다.
// 이긴 아이의 곤충 insects.stats.titles 에 칭호 개수를 +1 (jsonb, 마이그레이션 없음) → 카드에 배지.

export type DuelKind = 'battle' | 'sap' | 'oak';
export type MinigameKind = Exclude<DuelKind, 'battle'>;

/** 미니게임이 나올 확률 (나머지는 원래 카드 배틀) — 12/13 Jin "50%".
 *  ⏸ 12/14 Jin "미니게임은 한 번 더 파악" → 정할 때까지 0 (전부 원래 배틀). 다시 켜려면 0.5 로. */
export const MINIGAME_CHANCE = 0;

/** 판 씨앗 → 이번 판 종류. 같은 씨앗이면 어느 기기에서나 같은 답 */
export function duelKindFor(seed: number | undefined | null): DuelKind {
  if (seed === undefined || seed === null) return 'battle';
  // 씨앗을 한 번 섞어서 (배틀 운 계산에 쓰는 난수와 겹치지 않게)
  let x = (Math.floor(seed) ^ 0x5bd1e995) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  const r = ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  if (r >= MINIGAME_CHANCE) return 'battle';
  return r < MINIGAME_CHANCE / 2 ? 'sap' : 'oak';
}

// ── 시간표 (판 시작 시각 startAt 기준, ms) ───────────────
// 0 "G7BB 미니게임!!" → 1.2초 3·2·1 → 4.2초 규칙 한 장 → 5.4초 연타 시작 → 8초 동안 → 결과
export const MG_TITLE = 0;
export const MG_COUNT = 1200;
export const MG_RULE = 4200;
export const MG_GO = 5400;
export const MG_LEN = 8000;
export const MG_END = MG_GO + MG_LEN;
/** 결과 연출 시작 (끝나고 1.5초 동안 "누가 이겼을까…") */
export const MG_RESOLVE = MG_END + 1500;
/** 연타 사이 최소 간격 — 손가락 여러 개·자동 연타 막기 (행사용 수액 연타와 같음) */
export const MG_MIN_GAP = 55;
/** 큰 화면 막대가 꽉 차는 횟수 (보여주기용 — 승패는 그냥 더 많이 누른 쪽) */
export const MG_FULL = 90;

export interface MinigameInfo {
  key: MinigameKind;
  emoji: string;
  name: string;
  /** 규칙 한 줄 */
  rule: string;
  /** 누를 때 화면에 뜨는 말 */
  tapWord: string;
  /** 이긴 아이가 받는 칭호 */
  title: string;
  /** 칭호 설명 (카드·결과에) */
  titleDesc: string;
  /** 배지 색 (메달 테두리 그라데이션) */
  medal: [string, string, string];
  ribbon: string;
}

export const MINIGAMES: Record<MinigameKind, MinigameInfo> = {
  sap: {
    key: 'sap',
    emoji: '🍯',
    name: '수액 빨리 먹기',
    rule: '화면을 마구마구 눌러서 참나무 수액을 쭉쭉 먹어! 더 많이 먹으면 이겨!',
    tapWord: '냠!',
    title: '수액 먹방왕',
    titleDesc: '수액 빨리 먹기 대결에서 이겼어!',
    medal: ['#fde68a', '#f59e0b', '#b45309'],
    ribbon: '#b45309',
  },
  oak: {
    key: 'oak',
    emoji: '🪓',
    name: '참나무 쪼개기',
    rule: '화면을 마구마구 눌러서 참나무를 쪼개! 더 많이 쪼개면 이겨!',
    tapWord: '쩍!',
    title: '참나무 격파왕',
    titleDesc: '참나무 쪼개기 대결에서 이겼어!',
    medal: ['#bbf7d0', '#22c55e', '#166534'],
    ribbon: '#166534',
  },
};

/** 곤충 stats 에 붙은 칭호 개수 ({sap: 2, oak: 1}) */
export type TitleCounts = Partial<Record<MinigameKind, number>>;

export function titlesOf(stats: unknown): TitleCounts {
  const t = (stats as any)?.titles;
  if (!t || typeof t !== 'object') return {};
  const out: TitleCounts = {};
  (Object.keys(MINIGAMES) as MinigameKind[]).forEach((k) => {
    const n = Number(t[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.floor(n);
  });
  return out;
}

/** 승패: 더 많이 누른 쪽. 똑같으면 씨앗으로 동전 던지기 */
export function minigameWinner(tapsA: number, tapsB: number, seed: number): 'a' | 'b' {
  if (tapsA !== tapsB) return tapsA > tapsB ? 'a' : 'b';
  return Math.floor(seed) % 2 === 0 ? 'a' : 'b';
}

/** 한끗 차이 정도 (패자부활전 "제일 아깝게 진 아이" 고를 때 씀 — 배틀의 '남은 HP %' 자리). 작을수록 아깝게 짐 */
export function minigameMargin(tapsA: number, tapsB: number): number {
  const w = Math.max(tapsA, tapsB);
  const l = Math.min(tapsA, tapsB);
  if (w <= 0) return 50;
  return Math.max(1, Math.min(99, Math.round(((w - l) / w) * 100)));
}

export function minigameReason(kind: MinigameKind, tapsA: number, tapsB: number, nickA: string, nickB: string): string {
  const g = MINIGAMES[kind];
  const word = kind === 'sap' ? '번 먹었어' : '번 쪼갰어';
  if (tapsA === tapsB) return `${g.emoji} 둘 다 ${tapsA}${word}! 똑같아서 동전 던지기로 정했어!`;
  return `${g.emoji} ${nickA} ${tapsA}${word} · ${nickB} ${tapsB}${word}!`;
}

'use client';

import { createPortal } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearGameOver, getCurrentPlayer, markGameOver, readGameOverAt } from '@/lib/session';
import { supabase } from '@/lib/supabaseClient';
import { ENVIRONMENTS } from '@/lib/environments';
import { ORIGIN_EFFECTS, MATCHUP_BONUS, weakTo } from '@/lib/origins';
import { TYPE_MATCHUP_BONUS, readStatType, statTypeOf } from '@/lib/stat-types';
import { awardBadges, blockedMessage, canContinueNow, finalQuizPending, ladderLimit, practicedWith, PRACTICE_EDGE, savePracticed, claimSlot, friendXpMultiplier, gameIsOver, hasFriendBuff, ladderToResume, playAccess, playStatus, readGameState, repairLadderRun, saveBadgeCount, saveLadderRun, SavedLadder } from '@/lib/game-state';
import { BADGES, BadgeMilestone, badgePerks, countBadges, earnedBadges, heldBadges, milestonesCrossed, speciesBeatKey } from '@/lib/badges';
import { BadgeSnapshot, loadBadgeSnapshot } from '@/lib/badge-state';
import { PerkChips } from '@/app/badges/perk-chips';
import PlayStatusCard from '@/app/play-status';
import { BattleResult, BattleSide, SideRoll, TOP3_EDGE, VETERAN_EDGE, VETERAN_GAMES, barPercents, takeoverScore, battleHp, resolveBattle, rollBattle } from '@/lib/battle-engine';
import { statsForInsect } from '@/lib/insect-stats';
import { BASE_CRIT, addXp, battleXpRate, critChance, defenseXpGain, levelProgress, xpDisplay } from '@/lib/leveling';
import {
  PERFECT_AT_MS,
  COUNTER_CHANCE,
  COUNTER_SPEED,
  TIMING_TIERS,
  judgeCounter,
  SpecialMove,
  TimingTier,
  judgeTiming,
  movesFor,
  baseMoveFor,
  SpecialMoveKey,
} from '@/lib/special-moves';
import { attackSoundFor, playPerfect, playSound, playTap, specialSoundFor, unlockAudio, SoundName } from '@/lib/sfx';
import { setAchievementMusic } from '@/lib/bgm';
import { loadVisitMap } from '@/lib/visit-count';
import TierFrame from '@/app/card/tier-frame';
import { frameUpgrade, tierForVisit, CardTierStyle } from '@/lib/card';
import FrameUpPopup from '@/app/card/frame-up';
import FxText, { FxImage } from './fx-text';
import { TIMING_ART, MOVE_ART, IMPACT_ART } from '@/lib/fx-art';
import { CoreStats, EnvironmentKey, Insect, Player } from '@/lib/types';
import { BrandMark } from '@/app/brand-logo';
import { BOSS_ID, BOSS_PERKS, BOT_INSECTS, findBot, insectImageSrc, isBotId, makeBoss } from '@/lib/bots';
import { loadTestPlayerIds, sameWorld, worldOfPlayer, worldSeasonFrom } from '@/lib/test-world';
import { loadVenueRanges, venueOfTicket } from '@/lib/venue';
import { BonusKey, bonusInfo, planLadderEvent, readBonus, rollBonus } from '@/lib/bonus-stage';
import { tierForPlayer } from '@/lib/tiers';
import { battlePace, setPace, setSlowPace, waitMs } from '@/lib/pace';
import { LevelUpIntroPopup, LoseLevelPopup, levelTipSeen, levelUpUpsell, markLevelTipSeen } from '@/lib/levelup-tips';
import BonusStage from './bonus-stage';
import QuizPopup from '@/app/quiz/quiz-popup';
import { QUIZ_EASY, QUIZ_HARD, pickQuiz, type QuizQuestion } from '@/lib/quiz/insect';
import { needStartQuiz, quizScoreMultiplier, QUIZ_SCORE_BONUS, readQuizLog, saveQuizAnswer, seenQuizIds, type QuizLogEntry, type QuizStage } from '@/lib/quiz/record';
import { RhythmGame, SapGame } from './chance-games';
import { isDinoSpecies } from '@/lib/species';
import { CREATURE } from '@/lib/theme';
import { KID_QUIZ_RIGHT, playModeOf, savePlayMode } from '@/lib/play-mode';
import { ModeToggle } from '@/app/mode-select';
import { PlayMoreLinks } from '@/app/play-links';
import { CHANCE_MISS_TEXT, ChanceKind, chanceKindFor } from '@/lib/chance-games';
import { applyRankLimit } from '@/lib/rank-limit';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 배틀 연출을 이 배수만큼 늘립니다. 1이면 예전 속도, 2면 두 배 천천히.
 *
 * Jin 요청 (2026-09-29): "글씨 효과가 너무 빨리 없어진다. 나타나고 없어지는 속도를
 * 2배로 느리게, 배틀 시간 자체도 2배 길게."
 *
 * ⚠️ **화면(CSS) 쪽도 같이 늘려야 합니다.** `app/globals.css` 의 효과 글씨
 * 애니메이션 시간(`special-name`, `judge-pop`, `impact-pop`, `damage-float`)이
 * 여기와 짝이 맞아야 합니다. 한쪽만 늘리면 글자가 사라진 뒤에 기다리거나,
 * 글자가 떠 있는 채로 다음 장면이 겹칩니다.
 */
// 🔁 12/12 송도 현장 Jin "1인당 시간이 너무 길다, 15% 줄여줘" → 2 → 1.6 (globals.css 효과 글씨 시간도 같이 ×0.8).
//    한 판 = 연출 약 9.9초×배수 + 미니게임 3.5초 안팎 → 23.3초 → 19.4초(−17%). 미니게임 시간은 밸런스 때문에 그대로.
// 🐢 12/14: 🏠 집에서 게임 아이는 줄이기 전 2 — 실제 값은 `lib/pace.ts` battlePace() (<html data-pace="slow">)

/** 연출용 멈춤. 폴링 같은 내부 대기에는 쓰지 않습니다(그건 그대로 `sleep`). */
const pause = (ms: number) => sleep(ms * battlePace());

// 필살기 버튼이 떠 있는 시간. 부스에서 어린 친구들도 누를 수 있도록 넉넉하게 둡니다.
//
// ⚠️ **여기는 일부러 `BATTLE_PACE` 를 곱하지 않았습니다.** 이 4초는 리듬게임 판정과
// 맞물려 있어(2초에 고리가 정확히 겹치도록 브라우저로 재서 맞춘 값),
// 늘리면 `PERFECT_AT_MS` 와 고리 애니메이션까지 다시 재야 합니다.
// 연출만 느려지고 누르는 타이밍은 그대로인 게 아이들에게도 덜 헷갈립니다.
const CHANCE_MS = 4000;

/** 🎯 연습 게임 경험치 = 본게임의 50% (10/4 Jin) */
const PRACTICE_XP_RATE = 0.5;

/** 🔄 되받아치기 실패 표시 (퍼펙트가 아니면 전부 실패) */
const COUNTER_MISS: TimingTier = {
  key: 'ok',
  label: '타이밍을 맞춰야해 ㅠ',
  emoji: '😣',
  withinMs: Number.POSITIVE_INFINITY,
  scoreMultiplier: 1,
  textColor: 'text-slate-300',
  ringColor: 'border-slate-400',
};

// 1라운드(탐색전)에서 깎이는 고정 수치. 최종 수치는 필살기까지 계산한 뒤에 정해집니다.
const PROBE_DAMAGE_A = 7;
const PROBE_DAMAGE_B = 8;

// ── 랭킹 도전 (2026-09-18) ──────────────────────────────────────
// 랭킹 3위 → 2위 → 1위를 차례로 올라가는 방식입니다.
// 이기면 위로 올라가고, 지면 같은 상대에게 다시 붙습니다. 기회는 총 3번.
//
// 부스에서 이 방식이 좋은 이유: 아이마다 도전 횟수가 똑같아서 공평하고,
// "몇 위까지 올라갔나"라는 목표가 생겨서 무한정 붙는 것보다 이야깃거리가 됩니다.
const LADDER_SIZE = 3;
const LADDER_BATTLES = 3;
/** 연습 상대 목록 한 쪽에 몇 명 */
const PRACTICE_PAGE = 10;

/** 상대 고르기 목록에 쓰는 가벼운 정보. 이미지(base64)는 무거워서 여기선 안 받아옵니다. */
interface OpponentSummary {
  id: string;
  player_id: string;
  nickname: string;
  species: string | null;
  level: number;
  stats: CoreStats;
  bestScore: number;
  /** 이 곤충 주인(아이)의 최고 점수 — 랭킹 화면은 아이별 최고 점수로 줄을 세운다. 이기면 이것보다 1점 높게 기록 (10/4 A안) */
  playerBest?: number;
  rank: number;
  /** 🤖 연습 곤충 (lib/bots.ts) — 상대가 모자랄 때만 채워진다 */
  bot?: boolean;
  /** 🪞 1위가 싸우는 "또 다른 나" · 🚀 꼭대기까지 오른 뒤 남은 판의 황금 우주인 보스 (11/22 Jin) */
  special?: 'mirror' | 'golden';
  /** 🚀 황금 우주인 보스의 원래 곤충 id (그림·능력치를 빌려온다) */
  sourceId?: string;
}

/** 🪞🚀 거울·황금 보스는 경험치 1.5배 (11/22 Jin) */
const SPECIAL_XP_RATE = 1.5;
const MIRROR_PREFIX = 'mirror-';
const GOLDEN_PREFIX = 'golden-';
/** DB 에 없는 상대 (연습 곤충·중간보스·거울·황금 보스) — battles 에 상대 id 를 비워 두고, 수비 경험치·도장 깨기도 없다 */
function isFakeFoe(id: string): boolean {
  return isBotId(id) || id.startsWith(MIRROR_PREFIX) || id.startsWith(GOLDEN_PREFIX);
}

/**
 * 🏆 랭킹 도전 상대 정하기 (11/22 Jin)
 * - 4위 아래(또는 기록 없음): 지금처럼 3위 → 2위 → 1위
 * - 3위·2위: **나보다 위**만 (3위면 2위 → 1위, 2위면 1위) — 이미 이긴 아래 순위와 또 싸우지 않게
 * - 1위: 🪞 또 다른 나 (같은 곤충, 출신지만 다른 걸로 랜덤)
 * - 3위 안 아이는 꼭대기까지 이기고 판이 남으면 🚀 황금 우주인 보스 (다른 아이 곤충 하나를 무작위로 금색 우주인으로)
 */
function buildLadderTargets(opponents: OpponentSummary[], myRank: number | null, me: Insect | null): OpponentSummary[] {
  const real = opponents.filter((o) => !o.bot);
  let base: OpponentSummary[];
  if (myRank === 1 && me) {
    base = [{ id: `${MIRROR_PREFIX}${me.id}`, player_id: 'mirror', nickname: `또 다른 나 · ${me.nickname}`, species: me.species, level: me.level, stats: me.stats, bestScore: 0, rank: 1, special: 'mirror' }];
  } else if ((myRank === 2 || myRank === 3) && real.some((o) => o.rank < myRank)) {
    base = real.filter((o) => o.rank < myRank).sort((a, b) => b.rank - a.rank);
  } else {
    return opponents.slice(0, LADDER_SIZE).reverse();
  }
  // 황금 보스는 되도록 서로 다른 곤충으로 (섞어서 앞에서부터)
  const pool = [...(real.length ? real : opponents)].sort(() => Math.random() - 0.5);
  const out = [...base];
  for (let k = 0; out.length < LADDER_BATTLES && pool.length && me; k++) {
    const src = pool[k % pool.length];
    out.push({
      id: `${GOLDEN_PREFIX}${src.id}-${out.length}`,
      player_id: 'golden',
      nickname: `황금 우주인 ${src.nickname}`,
      species: src.species,
      level: me.level,
      stats: src.stats,
      bestScore: 0,
      rank: 0,
      special: 'golden',
      sourceId: src.id,
    });
  }
  return out;
}

/** 랭킹 도전 진행 상황. 자유 대결일 때는 null 입니다. */
interface LadderState {
  /** 도전할 상대들. 낮은 순위부터 = [3위, 2위, 1위] */
  targets: OpponentSummary[];
  /** 지금 도전 중인 targets 인덱스 */
  index: number;
  /** 지금까지 치른 배틀 수 */
  used: number;
  log: { rank: number; nickname: string; won: boolean; bot?: boolean; special?: 'mirror' | 'golden' }[];
  /** 👹 중간보스가 나타나는 때 (이 판 수가 끝난 뒤). null 이면 이번 게임엔 안 나옴 (lib/bots.ts) */
  bossAfter: number | null;
  /** 중간보스와 이미 싸웠나 (보너스 스테이지도 이걸로 '지나감' 표시) */
  bossDone: boolean;
  /** 🎁 이번 이벤트가 중간보스 대신 보너스 스테이지인지 (lib/bonus-stage.ts) */
  bonus?: boolean;
  /** 🎁 보너스 상품이 무조건 레벨 1 업인지 (2만원 이상 첫 보너스) */
  bonusLevel?: boolean;
  /** 🧠 퀴즈 흐름 (12/4 Jin) — lib/game-state.ts SavedLadder 와 같은 칸 */
  quizFlow?: boolean;
  quizMid?: boolean;
  quizFinal?: 'right' | 'wrong';
  extraRound?: boolean;
  quizRight?: number;
  /** 🐣 어린이모드로 시작한 게임 (퀴즈 없음 · quizRight 는 정해진 응원 보너스, lib/play-mode.ts) */
  kid?: boolean;
}

/** 배틀 화면에서 쓰는 효과음 — 시작 버튼을 누를 때 미리 받아둡니다 */
const BATTLE_SOUNDS: SoundName[] = [
  'win', 'lose', 'levelUp', 'gameOver', 'next', 'hitWing', 'hitJaw', 'hitHorn', 'hitMantis',
  'spAttack', 'spDefense', 'spCommonAttack', 'spCommonDefense', 'dodge',
];

/** 이번 게임 랭킹 도전 판을 다 쳤는지 (마지막 퀴즈를 맞추면 한 판 더 → ladderLimit) */
function ladderFinished(ladder: LadderState): boolean {
  return ladder.used >= ladderLimit(ladder) || ladder.index >= ladder.targets.length;
}

/** 🧠 판을 다 쳤고 마지막 퀴즈도 끝났는지 = 이번 게임 진짜 끝 (12/4 Jin) */
function ladderOver(ladder: LadderState): boolean {
  return ladderFinished(ladder) && !finalQuizPending(ladder);
}

type FightPhase = 'intro' | 'round' | 'chance' | 'final' | 'done';

interface ImpactFx {
  id: number;
  side: 'A' | 'B';
  amount: number; // 양수면 깎임, 음수면 회복
  crit: boolean;
  /** 💨 회피 — 달려들었는데 피했다 (깎임 없음) */
  miss?: boolean;
}

interface SpecialFx {
  id: number;
  side: 'A' | 'B';
  move: SpecialMove;
  /** 맞는 쪽이 회피력으로 피했는지 */
  dodged: boolean;
  /** 기술 이름 아래 한 줄 ("🛡️ 막았다! 되받아치기!") */
  caption?: string;
}

const envOf = (key: EnvironmentKey | null | undefined) => ENVIRONMENTS.find((e) => e.key === key);

/** 받침이 있으면 앞의 조사, 없으면 뒤의 조사 (기온상승"이" / 저지대"가") */
function josa(word: string, withBatchim: string, without: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code <= 11171 && code % 28 !== 0 ? withBatchim : without);
}

// 🛝 12/25 Jin: 천호(로라바운스)도 일산과 같은 속도로 통일. 다시 느리게 하려면 true.
const LORA_SLOW_PACE = false;

export default function BattlePage() {
  const router = useRouter();
  const [player, setPlayer] = useState<Player | null>(null);
  const [myInsect, setMyInsect] = useState<Insect | null>(null);
  // 곤충 id → 그 아이의 몇 번째 곤충인지. 카드 등급 테두리용 (없어도 되는 장식).
  const [visits, setVisits] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 출신지 상성 안내 (예: "💧물근처가 🌡️기온상승을 이겨!"). 상성이 없으면 null.
  const [edgeNote, setEdgeNote] = useState<{ text: string; good: boolean } | null>(null);
  // ⚔️🛡️🧠🍀 타입 상성 (12/25)
  const [typeNote, setTypeNote] = useState<{ text: string; good: boolean } | null>(null);

  // ─── 상대 고르기 ───
  const [opponents, setOpponents] = useState<OpponentSummary[]>([]);
  // 내 곤충 중 가장 높은 순위 (내가 1위면 상대 목록에 1위가 없다 → "1위는 너야!" 안내, 10/2 Jin)
  const [myBestRank, setMyBestRank] = useState<number | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [search, setSearch] = useState('');
  // 연습 상대 목록은 10명씩 쪽으로 나눈다 (10/3 밤 Jin: "시작 버튼이 맨 아래라 누르기 힘들어. 10위까지 보여주고 나머진 2·3페이지")
  const [listPage, setListPage] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  // ─── 랭킹 도전 ───
  const [ladder, setLadder] = useState<LadderState | null>(null);
  // 연습 게임(랭커와 1판)인지. 연습은 랭킹 점수를 안 남기고 경험치는 본게임의 50% (10/4).
  // 연출 루프(runFight)가 시작할 때의 값을 봐야 해서 state 가 아니라 ref 로 둡니다.
  const practiceRef = useRef(false);
  // 👹 지금 배틀이 중간보스 배틀인지 (lib/bots.ts). 판 수·랭킹 점수에 안 센다.
  const bossRef = useRef(false);
  /** 중간보스 경고 화면이 떠 있는지 */
  const [bossAlert, setBossAlert] = useState(false);
  /** 🎁 보너스 스테이지 화면이 떠 있는지 */
  const [bonusOpen, setBonusOpen] = useState(false);
  // 🆙 레벨업 안내 (10/4 Jin) — 처음 한 번 팝업 / 졌을 때 팝업 (lib/levelup-tips.tsx)
  const [levelIntro, setLevelIntro] = useState(false);
  const [losePopup, setLosePopup] = useState(false);
  // 🧠 퀴즈 창 (12/4 Jin: 시작 · 1판 뒤 · 3판 뒤 마지막 퀴즈) — 다 풀면 then 을 부른다
  const [quizAsk, setQuizAsk] = useState<{ stage: QuizStage; q: QuizQuestion; intro: boolean } | null>(null);
  // 게임을 시작하면(claimSlot) player 가 바뀌는데, 배틀 함수 안에서는 옛 값이 보여서 최신 값을 따로 들고 있는다.
  const playerRef = useRef<Player | null>(null);
  useEffect(() => {
    playerRef.current = player;
  }, [player]);
  // 같은 이유로 사다리도 최신 값을 따로 든다. 첫 도전은 setLadder 직후 바로 배틀이 시작돼서
  // 배틀 함수가 옛 값(null)을 보고 "1위 이기기 / 정상 정복" 뱃지를 놓치고 있었다 (10/1 테스트에서 발견).
  const ladderRef = useRef<LadderState | null>(null);
  useEffect(() => {
    ladderRef.current = ladder;
  }, [ladder]);
  // 뱃지 (2026-10-01 Jin): 버프 계산 · 배틀 직후 "업적 달성!" · 게임 끝에 하나씩 보여주기
  const badgeRef = useRef<BadgeSnapshot | null>(null);
  const [badgeCount, setBadgeCount] = useState<number | null>(null);
  const [newBadges, setNewBadges] = useState<string[]>([]);
  const gameBadges = useRef<{ keys: string[]; milestones: BadgeMilestone[] }>({ keys: [], milestones: [] });
  const [recap, setRecap] = useState<{ keys: string[]; milestones: BadgeMilestone[]; shown: number } | null>(null);
  // 30분 대기 시계를 1초마다 다시 그립니다.
  const [now, setNow] = useState(() => Date.now());

  // ─── 배틀 진행 ───
  const [opponent, setOpponent] = useState<Insect | null>(null);
  const [phase, setPhase] = useState<FightPhase | null>(null);
  const [battle, setBattle] = useState<BattleResult | null>(null);
  const [xpGained, setXpGained] = useState(0);
  // 🧠 이번 판 랭킹 점수에 붙은 퀴즈 보너스 (결과 화면에 보여주기)
  const [quizBonus, setQuizBonus] = useState<{ right: number; points: number } | null>(null);
  const [leveledUp, setLeveledUp] = useState(false);
  // ✨ 레벨을 달성해 카드 테두리가 반짝이기 시작했을 때 (10/4 Jin) — 결과를 잠깐 본 뒤 크게 보여준다
  const [frameUp, setFrameUp] = useState<{ tier: CardTierStyle; level: number } | null>(null);
  const frameUpPending = useRef<{ tier: CardTierStyle; level: number } | null>(null);
  const [starting, setStarting] = useState(false);

  // ─── 연출 상태 ───
  const [barA, setBarA] = useState(100);
  const [barB, setBarB] = useState(100);
  // HP 바는 안에서는 0~100(%)으로 움직이고, 보여줄 때만 이 총량을 곱해 "HP 212 / 212" 로 바꾼다
  const [hpMax, setHpMax] = useState<{ A: number; B: number }>({ A: 100, B: 100 });
  const [attackSide, setAttackSide] = useState<'A' | 'B' | null>(null);
  const [hitSide, setHitSide] = useState<'A' | 'B' | null>(null);
  const [impact, setImpact] = useState<ImpactFx | null>(null);
  const [specialFx, setSpecialFx] = useState<SpecialFx | null>(null);
  const [shaking, setShaking] = useState(false);
  const [chanceId, setChanceId] = useState(0);
  /** 타이밍 표시의 모양·자리 — 기회마다 무작위 (10/4 Jin: "왼쪽·가운데·오른쪽, 원·세모·네모 랜덤으로") */
  const [chanceLook, setChanceLook] = useState<{ shape: TimingShape; x: number }>({ shape: 'circle', x: 50 });
  const [timing, setTiming] = useState<TimingTier | null>(null);
  const [usedSpecial, setUsedSpecial] = useState(false);

  // 버튼을 눌렀는지 연출 루프 안에서 확인해야 해서 ref 로 둡니다.
  const specialRequested = useRef(false);
  const fxCounter = useRef(0);
  // 일반 공격 소리 (A = 내 곤충, B = 상대) — 배틀 시작 때 곤충 종류로 정한다
  const hitSoundRef = useRef<{ A: SoundName; B: SoundName }>({ A: 'hitJaw', B: 'hitJaw' });
  // 타이밍 판정용. 버튼이 뜬 시각과, 눌렀을 때의 판정 결과를 담습니다.
  const chanceStart = useRef(0);
  const timingResult = useRef<TimingTier | null>(null);
  // 🔄 되받아치기 고리인지 (빠른 고리, 퍼펙트만 성공 — lib/special-moves.ts COUNTER_*)
  const counterMode = useRef(false);
  const [counterUi, setCounterUi] = useState(false);

  // 필살기 기회가 LV3부터 **두 번** 오므로, 지금 뜬 기회가 어떤 기술인지 따로 담습니다.
  const [chanceMove, setChanceMove] = useState<SpecialMove | null>(null);
  /** 필살기 버튼 위에 띄울 안내 ("🎁 보너스! 필살기 한 번 더!", "🛡️ 상대가 공격해! 지금 막아!") */
  const [chanceNote, setChanceNote] = useState<string | null>(null);
  // 🎮 이번 필살기 기회의 미니게임 — 타이밍 고리 / 리듬 게이지 / 수액 연타 (11/28 Jin, lib/chance-games.ts)
  const [chanceKind, setChanceKind] = useState<ChanceKind>('ring');
  const gameDoneRef = useRef<((tier: TimingTier | null) => void) | null>(null);
  /** 게임마다 무작위 시작점 — 첫 판이 늘 같은 미니게임이면 지루하니까 */
  const kindOffset = useRef(Math.floor(Math.random() * 3));
  /** 상대보다 레벨이 낮아서 크리티컬이 잘 터지는 배틀인지 (VS 화면 안내) */
  const [underdogNote, setUnderdogNote] = useState('');
  // 🏆 랭커 도전 규칙 (10/4 Jin): 이기면 그 자리 차지 · 3위 안은 더 강함 · 1.5만원은 2위 이상 못 이김
  const rankRuleRef = useRef<{ target: OpponentSummary | null; top3: boolean; veteran: boolean; tierA: boolean; special: 'mirror' | 'golden' | null }>({
    target: null,
    top3: false,
    veteran: false,
    tierA: false,
    special: null,
  });
  const [rankNote, setRankNote] = useState('');
  const [tookRank, setTookRank] = useState<number | null>(null);
  // 🎯 연습 게임에서 만난 상대 → 공격 패턴을 읽어서 내 점수 × PRACTICE_EDGE (10/4 Jin)
  const [patternRead, setPatternRead] = useState(false);
  const patternReadRef = useRef(false);
  // 🎯 "어! 같이 연습했던 {C}이야!!" 알림 (10/4 Jin) — 배틀 시작 때 잠깐 크게
  const [practiceToast, setPracticeToast] = useState(false);
  // 준비 화면에서 "내 기술"을 미리 보여줄 때 쓰는 기본기.
  const myMove = myInsect ? baseMoveFor(myInsect.species) : null;
  // 🥚 12/11 Jin: 공룡이면 🍯 수액 연타 대신 공룡 알 깨우기 (등급·숫자는 같고 그림만 다름)
  const eggGame = isDinoSpecies(myInsect?.species);
  // 🐣 어린이모드 (12/31 Jin) — 랭킹·선물은 보통모드와 똑같이
  const kidMode = playModeOf(player) === 'kid';
  // 🦖 12/12 Jin "공룡 모드에선 배틀 화면 글자도 다 공룡으로" — 내 종류가 공룡이면 '공룡', 아니면 '곤충'
  const C = myInsect ? (eggGame ? '공룡' : '곤충') : CREATURE;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // 🐢 배틀 화면을 나가면 연출 속도 표시를 지운다 (다른 화면 애니메이션엔 안 쓰게)
  useEffect(() => () => setSlowPace(false), []);

  useEffect(() => {
    getCurrentPlayer().then(async (p) => {
      if (!p) {
        router.push('/start');
        return;
      }
      // 🛟 이 수정 전에 시작해서 판 수가 안 적힌 랭킹 도전이면 battles 기록으로 되살린다 (lib/game-state.ts)
      p = await repairLadderRun(p);
      // 🎓🎀 이번 게임을 퀴즈·꾸미기에 쓴 아이는 배틀을 못 한다 → 카드 화면(놀이 고르기)으로 (12/31)
      if (readGameState(p).sessions.slice(-1)[0]?.play && playAccess(p, 'battle') === 'no') {
        router.replace('/card');
        return;
      }
      setPlayer(p);
      // 🛝 로라바운스 아이도 줄이기 전 속도였다 (12/24) → 12/25 Jin "일산 쪽으로 통일" = LORA_SLOW_PACE false (true 면 다시 느리게)
      const slowTier = !!tierForPlayer(p).slow;
      // 🐌 12/27 무제한(5만·10만원) = 지금보다 20% 느리게 ('up')
      const upTier = !!tierForPlayer(p).paceUp;
      setPace(slowTier || (LORA_SLOW_PACE && venueOfTicket(p.ticket_code) === 'lora') ? 'slow' : upTier ? 'up' : null);
      const code = p.ticket_code;
      if (LORA_SLOW_PACE) void loadVenueRanges().then((r) => window.location.pathname.startsWith('/battle') && setSlowPace(slowTier || venueOfTicket(code, r) === 'lora'));
      loadMyInsect(p.id);
      // 뱃지는 버프·업적 표시에만 쓰여서, 실패해도 배틀은 그대로 된다.
      loadBadgeSnapshot(p)
        .then((snap) => {
          badgeRef.current = snap;
          setBadgeCount(snap.count);
        })
        .catch(() => undefined);
    });
  }, [router]);

  async function loadMyInsect(playerId: string) {
    setLoading(true);
    const { data } = await supabase
      .from('insects')
      .select('*')
      .eq('player_id', playerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    setMyInsect(data as Insect | null);
    setLoading(false);
    // 등급 테두리는 장식이라 배틀 화면을 먼저 띄운 뒤 따로 받아옵니다.
    void loadVisitMap().then(setVisits);
  }

  // 상대 목록은 "랭킹 순"으로 보여줍니다.
  // 이미지가 빠져 있어 300명이 있어도 목록 자체는 가볍습니다. 고른 상대의 그림만 나중에 따로 받아옵니다.
  //
  // 내 곤충까지 **같이 불러와서 순위를 매긴 뒤에** 나만 빼냅니다.
  // 처음부터 나를 빼고 순위를 매기면, 내가 1등일 때 2등이 "1위"로 표시돼 버립니다.
  //
  // 🧪 테스트 번호(900번대)는 테스트 번호끼리만, 진짜 아이는 진짜 아이끼리만 만난다 (lib/test-world.ts).
  // 🤖 상대가 3마리보다 적으면 연습 곤충으로 모자란 만큼 채운다 (lib/bots.ts).
  const loadOpponents = useCallback(async (me: Player) => {
    const playerId = me.id;
    setListLoading(true);
    // 🛝 로라바운스 아이는 로라바운스끼리 (세계·기록 기간을 먼저 안다, lib/test-world.ts)
    const testIds = await loadTestPlayerIds();
    const viewerIsTest = worldOfPlayer(me, testIds);
    const seasonFrom = worldSeasonFrom(viewerIsTest);
    const [{ data: rows }, { data: scores }] = await Promise.all([
      supabase
        .from('insects')
        .select('id, player_id, nickname, species, level, stats, created_at')
        .order('created_at', { ascending: false })
        .limit(600),
      supabase.from('battles').select('player_id, insect_id, score').gte('created_at', seasonFrom).order('score', { ascending: false }).limit(1000),
    ]);

    const best = new Map<string, number>();
    const bestByPlayer = new Map<string, number>();
    // 🔒 순위 제한 묶음은 최대 4장만 (lib/rank-limit.ts) — 랭킹 화면과 같은 순위가 되게
    (await applyRankLimit((scores || []) as any[])).forEach((row: any) => {
      const current = best.get(row.insect_id) ?? 0;
      if (row.score > current) best.set(row.insect_id, row.score);
      if (row.score > (bestByPlayer.get(row.player_id) ?? 0)) bestByPlayer.set(row.player_id, row.score);
    });

    const list: OpponentSummary[] = (rows || [])
      .filter((row: any) => sameWorld(row.player_id, testIds, viewerIsTest))
      // 🏙️ 이번 행사 곤충만 (대전 때 곤충은 이번 행사에 다시 배틀한 것만, lib/event-config.ts)
      .filter((row: any) => (!!row.created_at && Date.parse(row.created_at) >= Date.parse(seasonFrom)) || best.has(row.id))
      .map((row: any) => ({
      id: row.id,
      player_id: row.player_id,
      nickname: row.nickname || '이름없음',
      species: row.species,
      level: row.level ?? 1,
      stats: row.stats,
      bestScore: best.get(row.id) ?? 0,
      playerBest: bestByPlayer.get(row.player_id) ?? 0,
      rank: 0, // 정렬 직후에 채웁니다.
    }));

    list.sort((a, b) => b.bestScore - a.bestScore || b.level - a.level);
    list.forEach((item, i) => {
      item.rank = i + 1;
    });
    // 순위를 다 매긴 다음에 내 곤충을 뺍니다. 남은 순위 번호는 전체 기준 그대로입니다.
    const others = list.filter((item) => item.player_id !== playerId);
    // 🤖 모자란 만큼 연습 곤충 (진짜 곤충 아래쪽 순위로 붙는다 → 랭킹 도전은 연습 곤충부터, 진짜 곤충이 마지막)
    let nextRank = list.length + 1;
    for (const b of BOT_INSECTS) {
      if (others.length >= LADDER_SIZE) break;
      others.push({
        id: b.id,
        player_id: b.player_id,
        nickname: b.nickname,
        species: b.species,
        level: b.level,
        stats: b.stats,
        bestScore: 0,
        rank: nextRank++,
        bot: true,
      });
    }
    setOpponents(others);
    setMyBestRank(list.find((item) => item.player_id === playerId)?.rank ?? null);
    setListLoading(false);
  }, []);

  useEffect(() => {
    if (player) loadOpponents(player);
  }, [player, loadOpponents]);

  // 🏆 이번 랭킹 도전 상대 (순위별 규칙, 11/22). 황금 보스는 무작위라 한 번 정하면 목록이 바뀔 때까지 그대로 둔다.
  const plannedTargets = useMemo(
    () => buildLadderTargets(opponents, myBestRank, myInsect),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opponents, myBestRank, myInsect?.id, myInsect?.level]
  );

  // 결과가 뜨면 효과음: 이김/짐 → (레벨업) → (게임이 끝났으면) 게임 끝
  // 배틀 결과·사다리·레벨업이 한 번에 바뀌므로 여기서 한꺼번에 보고 한 배틀에 한 번만 틉니다.
  const soundedBattle = useRef<BattleResult | null>(null);
  useEffect(() => {
    if (phase !== 'done' || !battle || soundedBattle.current === battle) return;
    soundedBattle.current = battle;
    let at = 0;
    // 연습 게임은 랭킹 도전까지 끝났을 때만 '게임 끝' (10/3 Jin "연습만 하면 게임이 끝나버려" — 연습을 먼저 한 1만원 아이)
    const over = practiceRef.current
      ? !!playerRef.current && gameIsOver(playerRef.current)
      : ladder ? ladderOver(ladder) : false;
    // 🧠 3판째(마지막 퀴즈가 남음)도 "레벨업이 필요해" 는 안 띄운다 — 곧 마지막 퀴즈가 뜬다
    const lastRound = !practiceRef.current && !!ladder && ladderFinished(ladder);
    if (battle.winner === 'A') playSound('win');
    else if (battle.winner === 'B') {
      playSound('lose');
      // 😢 "레벨업이 필요해..ㅠ" (10/4 Jin) — 결과를 잠깐 본 뒤에.
      //    게임 마지막 판이면 안 띄운다 (곧 "이번 게임 업적" 화면이 떠서 두 번 눌러야 함 — 10/4 Jin "마지막 판은 빼줘")
      // 테두리가 반짝이게 됐으면 그게 더 기쁜 소식이라 "레벨업이 필요해" 는 안 띄운다
      if (!over && !lastRound && !frameUpPending.current) window.setTimeout(() => setLosePopup(true), 900);
    }
    if (leveledUp) playSound('levelUp', (at += 1000));
    if (frameUpPending.current) {
      const up = frameUpPending.current;
      frameUpPending.current = null;
      window.setTimeout(() => setFrameUp(up), at + 700);
    }
    if (over) finishGame(at);
  }, [phase, battle, ladder, leveledUp]);

  /** 🏁 이번 게임 끝 — 게임 끝 소리 · 자동 로그아웃 시계 · 이번 게임 업적 정리 (마지막 퀴즈를 틀렸을 때도 부름) */
  function finishGame(at = 0) {
    playSound('gameOver', at + 1300);
    // ⏩ 2만원 이상이고 게임이 남았으면 로그아웃하지 않는다 → "다음 게임 바로 시작!" (10/4 Jin)
    const p = playerRef.current;
    const keepGoing = !!p && tierForPlayer(p).continuous && playStatus(p).canStartNew;
    if (!keepGoing) markGameOver(); // 90초 뒤 자동 로그아웃 (부스 태블릿에 앞 아이가 남지 않게, app/session-guard.tsx)
    // 게임이 끝났으면 이번 게임에서 모은 업적을 하나씩 보여준다
    if (gameBadges.current.keys.length || gameBadges.current.milestones.length) {
      const got = { ...gameBadges.current, shown: 0 };
      gameBadges.current = { keys: [], milestones: [] };
      window.setTimeout(() => setRecap(got), at + waitMs(2200));
    }
  }

  // ── 🧠 퀴즈 (12/4 Jin) ──────────────────────────────
  // 퀴즈를 다 풀면 → (맞췄으면 레벨 +1 을 곧바로 화면 상태에 넣고) → 다음 그림에서 afterQuiz 효과가 이어서 진행한다.
  // 이어서 할 일을 함수로 들고 있으면 옛 곤충 레벨을 본 채로 배틀이 시작돼, 배틀 저장이 퀴즈 레벨을 덮어쓴다.
  function askQuiz(stage: QuizStage) {
    const p = playerRef.current;
    const q = pickQuiz(stage === 'final' ? QUIZ_HARD : QUIZ_EASY, seenQuizIds(p));
    setLosePopup(false);
    setQuizAsk({ stage, q, intro: readQuizLog(p).length === 0 && !(p?.survey as any)?.quiz?.entry });
  }

  /** 랭킹 도전 다음 판을 시작하기 전에 풀 퀴즈가 있으면 먼저 (시작 퀴즈 · 1판 뒤 퀴즈) */
  function battleWithQuiz(run: LadderState) {
    const p = playerRef.current;
    if (run.quizFlow && p) {
      if (run.used === 0 && needStartQuiz(p)) return askQuiz('start');
      if (run.used === 1 && !run.quizMid) return askQuiz('mid');
    }
    startBattle(run.targets[run.index]);
  }

  /** 🔥 3판 뒤 마지막 퀴즈 — 맞추면 한 판 더, 틀리면 이번 게임 끝 */
  function askFinalQuiz() {
    const run = ladderRef.current;
    if (!run || !playerRef.current || !finalQuizPending(run) || quizAsk) return;
    askQuiz('final');
  }

  /** 퀴즈 창에서 답을 고르고 버튼을 눌렀을 때 */
  function onQuizDone(e: QuizLogEntry) {
    setQuizAsk(null);
    // 🆙 맞추면 레벨 +1 (12/4 Jin) — 화면 상태를 먼저 바꾸고(곧 시작할 배틀이 새 레벨을 보게) 저장은 뒤에서
    if (e.correct && myInsect) {
      const gain = addXp(myInsect.level, myInsect.xp, 1);
      setMyInsect({ ...myInsect, xp: gain.xp, level: gain.level });
      void supabase.from('insects').update({ xp: gain.xp, level: gain.level }).eq('id', myInsect.id);
    }
    setAfterQuiz({ ...e, leveled: e.correct ? true : undefined });
  }

  const [afterQuiz, setAfterQuiz] = useState<QuizLogEntry | null>(null);
  useEffect(() => {
    if (!afterQuiz) return;
    const e = afterQuiz;
    setAfterQuiz(null);
    const p = playerRef.current;
    const cur = ladderRef.current;
    if (!p || !cur) return;
    let next: LadderState = e.correct ? { ...cur, quizRight: (cur.quizRight ?? 0) + 1 } : cur;
    if (e.stage === 'mid') next = { ...next, quizMid: true };
    if (e.stage === 'final') {
      next = { ...next, quizFinal: e.correct ? 'right' : 'wrong', extraRound: e.correct };
      // 1위까지 다 이겼으면 한 판 더는 꼭대기 상대와 한 번 더
      if (e.correct && next.index >= next.targets.length && next.targets.length) {
        next = { ...next, targets: [...next.targets, next.targets[next.targets.length - 1]] };
      }
    }
    if (next !== cur) {
      ladderRef.current = next;
      setLadder(next);
    }
    // 같은 줄(survey)을 고치는 저장 두 개라 차례로 (동시에 하면 하나가 지워질 수 있음)
    void (async () => {
      const a = await saveQuizAnswer(p.id, e);
      const b = next !== cur ? await saveLadderRun(p.id, next as SavedLadder) : null;
      const np = b ?? a;
      if (np) setPlayer(np);
    })();
    if (e.stage === 'final' && !e.correct) {
      finishGame(0);
      return;
    }
    unlockAudio(BATTLE_SOUNDS);
    startBattle(next.targets[next.index]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [afterQuiz]);

  // 3판이 끝나 결과를 잠깐 보면 마지막 퀴즈가 저절로 뜬다 (다른 축하 창이 떠 있으면 닫힌 뒤에)
  const finalDue = phase === 'done' && !!ladder && !practiceRef.current && finalQuizPending(ladder) && !bossRef.current;
  useEffect(() => {
    if (!finalDue || quizAsk || frameUp || bonusOpen || bossAlert) return;
    const id = window.setTimeout(() => askFinalQuiz(), waitMs(1870));
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finalDue, quizAsk, frameUp, bonusOpen, bossAlert]);

  // 🛟 준비 화면에서 더 할 수 있는 게 없으면(게임 다 씀 · 30분 대기) 자동 로그아웃 시계를 켠다 (10/3 Jin "로그아웃이 안 돼")
  useEffect(() => {
    // 랭킹 도전·연습을 막 시작한 순간(ladder·starting)에는 게임을 방금 써서 "남은 게 없어" 보일 수 있으니 건드리지 않는다
    if (phase !== null || starting || ladder || !player || readGameOverAt()) return;
    // 랭킹 도전을 못 하거나 이번 게임의 3판을 다 했으면 '게임 끝'. 판이 남았으면 이어하기라 아님 (lib/game-state.ts gameIsOver)
    if (gameIsOver(player)) markGameOver();
  }, [phase, player, starting, ladder]);

  // 👹 중간보스: 정해둔 판이 끝나고 결과가 뜨면, 조금 뒤에 경고 화면이 **갑자기** 뜬다.
  const bossDue =
    phase === 'done' && !!ladder && !bossRef.current && !ladder.bossDone &&
    ladder.bossAfter !== null && ladder.used === ladder.bossAfter && !ladderFinished(ladder);
  useEffect(() => {
    if (!bossDue) return;
    const id = window.setTimeout(() => {
      // 11/21: 진 판 뒤에 보스·보너스가 뜨면 "레벨업이 필요해" 팝업과 겹쳤다 → 이벤트가 이기게 그 팝업은 접는다
      setLosePopup(false);
      if (ladderRef.current?.bonus) {
        setBonusOpen(true);
        playSound('next');
      } else {
        setBossAlert(true);
        playSound('spCommonAttack');
      }
    }, waitMs(1530));
    return () => window.clearTimeout(id);
  }, [bossDue]);

  // 🆙 배틀 준비 화면에 처음 온 아이에게 한 번 "레벨업이 중요해!" 팝업 (10/4 Jin, lib/levelup-tips.tsx)
  useEffect(() => {
    if (phase !== null || !player || !myInsect || playModeOf(player) === 'kid' || levelTipSeen(player.id)) return;
    const id = window.setTimeout(() => setLevelIntro(true), 600);
    return () => window.clearTimeout(id);
  }, [phase, player, myInsect]);

  // 🏅 업적 음악 (10/2 Jin): "업적 달성!" 배너나 업적 정리 화면이 떠 있는 동안 계속 돌린다.
  // 이김/짐 소리와 겹치지 않게 조금 뒤에 시작한다. 화면을 나가면 원래 음악으로.
  const celebrating = (phase === 'done' && newBadges.length > 0) || !!recap;
  useEffect(() => {
    if (!celebrating) {
      setAchievementMusic(false);
      return;
    }
    const id = window.setTimeout(() => setAchievementMusic(true), 900);
    return () => window.clearTimeout(id);
  }, [celebrating]);
  useEffect(() => () => setAchievementMusic(false), []);

  // 업적 정리 화면: 2.2초마다 하나씩 더 보여준다 (10/2 Jin: "조금 더 길었으면, 2배 정도")
  useEffect(() => {
    if (!recap) return;
    const total = recap.keys.length + recap.milestones.length;
    if (recap.shown >= total) return;
    const id = window.setTimeout(() => {
      setRecap((r) => (r ? { ...r, shown: r.shown + 1 } : r));
      playSound('next');
    }, recap.shown === 0 ? 600 : waitMs(1870));
    return () => window.clearTimeout(id);
  }, [recap]);

  // ───────────────────────────────────────────────
  // 연출 도우미
  // ───────────────────────────────────────────────
  function nextFxId() {
    fxCounter.current += 1;
    return fxCounter.current;
  }

  /** 한쪽이 달려들어 때리는 한 합. */
  async function exchange(attacker: 'A' | 'B', amount: number, crit: boolean) {
    const target = attacker === 'A' ? 'B' : 'A';

    setAttackSide(attacker);
    await pause(280); // 들렸다가 날아가 부딪히는 순간 (animate-hs-attack 의 45%)
    playSound(hitSoundRef.current[attacker]); // 🥊 때리는 쪽 곤충 종류의 일반 공격 소리 (10/2 Jin)

    setHitSide(target);
    setImpact({ id: nextFxId(), side: target, amount, crit });
    setShaking(true);
    if (target === 'A') setBarA((v) => clampBar(v - amount));
    else setBarB((v) => clampBar(v - amount));

    await pause(430);
    setAttackSide(null);
    setHitSide(null);
    setShaking(false);
    await pause(160);
  }

  /**
   * 💨 필살기를 피했을 때도 **달려드는 모션은 보여준다** (10/3 Jin "퍼펙트가 떴는데 공격 모션이 없었대").
   * 전에는 기술 이름만 뜨고 바로 넘어가서, 회피를 모르는 아이 눈에는 "공격이 안 나갔다" 로 보였다.
   */
  async function whiff(attacker: 'A' | 'B') {
    const target = attacker === 'A' ? 'B' : 'A';
    setAttackSide(attacker);
    await pause(280);
    setImpact({ id: nextFxId(), side: target, amount: 0, crit: false, miss: true });
    await pause(430);
    setAttackSide(null);
    await pause(400);
  }

  /** 필살기 연출: 화면이 하얗게 번쩍이고 기술 이름이 크게 뜹니다. */
  async function playSpecial(side: 'A' | 'B', move: SpecialMove, dodged = false, caption?: string) {
    playSound(specialSoundFor(move)); // ⚡ 기술마다 다른 소리 (10/2 Jin)
    if (dodged) playSound('dodge', 450); // 💨 "피했다!" — 기술 소리 바로 뒤에 (10/2 Jin)
    setSpecialFx({ id: nextFxId(), side, move, dodged, caption });
    setShaking(true);
    await pause(500);
    setShaking(false);
    await pause(1000);
    setSpecialFx(null);
    await pause(150);
  }

  /**
   * 필살기 버튼이 떠 있는 동안 기다립니다. 누르면 판정 등급을, 안 누르면 null 을 돌려줍니다.
   *
   * 고리가 줄어드는 그림은 CSS가 그리고(60fps), 여기서는 "눌렀나"만 확인합니다.
   * 매 프레임 setState 로 고리를 그리면 폰에서 버벅여 타이밍 게임이 성립하지 않습니다.
   */
  async function waitForChance(): Promise<TimingTier | null> {
    specialRequested.current = false;
    timingResult.current = null;
    setTiming(null);
    setChanceId((v) => v + 1); // 고리 애니메이션을 처음부터 다시 돌립니다.
    setChanceLook({
      shape: TIMING_SHAPES[Math.floor(Math.random() * TIMING_SHAPES.length)],
      x: TIMING_SPOTS[Math.floor(Math.random() * TIMING_SPOTS.length)],
    });

    // 고리가 **화면에 실제로 그려진** 뒤부터 시간을 잽니다.
    // 여기서 바로 재면 React가 아직 버튼을 그리기 전이라, 아이가 보는 고리보다
    // 판정 시계가 몇십 ms 앞서 갑니다. 타이밍 게임에서는 그게 그대로 억울함이 됩니다.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    chanceStart.current = performance.now();

    const limit = counterMode.current ? CHANCE_MS / COUNTER_SPEED : CHANCE_MS;
    while (performance.now() - chanceStart.current < limit) {
      if (specialRequested.current) return timingResult.current;
      await sleep(50);
    }
    return null;
  }

  /** 아이가 필살기 버튼을 눌렀을 때. 누른 순간으로 등급을 매깁니다. */
  function pressSpecial() {
    if (specialRequested.current) return; // 한 배틀에 한 번만
    if (counterMode.current) {
      // 🔄 되받아치기 — 퍼펙트만 성공
      const ok = judgeCounter(performance.now() - chanceStart.current);
      const tier = ok ? TIMING_TIERS[0] : COUNTER_MISS;
      timingResult.current = tier;
      setTiming(tier);
      specialRequested.current = true;
      if (ok) playPerfect();
      else playTap(400);
      return;
    }
    const tier = judgeTiming(performance.now() - chanceStart.current);
    timingResult.current = tier;
    setTiming(tier);
    specialRequested.current = true;

    // 퍼펙트에만 "키잉!" 을 주고 나머지는 짧은 틱만 줍니다. 그래야 퍼펙트가 특별해집니다.
    // 터치한 그 순간에 호출해야 폰에서 소리가 납니다 (브라우저 정책).
    if (tier.key === 'perfect') playPerfect();
    else playTap(tier.key === 'ok' ? 500 : 800);
  }

  /** 🎵 리듬 · 🍯 수액 미니게임이 끝날 때까지 기다린다. 아무것도 안 누르면 null (= 고리를 안 누른 것과 같음) */
  function waitForGame(): Promise<TimingTier | null> {
    timingResult.current = null;
    setTiming(null);
    setChanceId((v) => v + 1); // 미니게임을 처음부터 다시
    return new Promise((resolve) => {
      gameDoneRef.current = (tier) => {
        gameDoneRef.current = null;
        setTiming(tier);
        if (tier?.key === 'perfect') playPerfect();
        resolve(tier);
      };
    });
  }

  // ───────────────────────────────────────────────
  // 배틀 시작
  // ───────────────────────────────────────────────
  async function startBattle(summary: OpponentSummary) {
    if (!player || !myInsect) return;
    setLosePopup(false);
    setStarting(true);
    setError('');
    try {
      // 🪞 또 다른 나 — 내 곤충 그대로, 출신지(상성)만 다른 걸로 랜덤 (11/22 Jin)
      if (summary.special === 'mirror') {
        const others = ENVIRONMENTS.map((e) => e.key).filter((k) => k !== myInsect.origin);
        const mirror: Insect = {
          ...myInsect,
          id: summary.id,
          nickname: summary.nickname,
          origin: others[Math.floor(Math.random() * others.length)] ?? myInsect.origin,
          fx: 'mirror',
        };
        setOpponent(mirror);
        await runFight(mirror, badgeRef.current?.count ?? 0);
        return;
      }
      // 🚀 황금 우주인 보스 — 다른 아이 곤충 하나를 금색 우주인으로, 내 레벨 + 중간보스만큼 조금 세게 (11/22 Jin)
      if (summary.special === 'golden') {
        const src = summary.sourceId ?? '';
        let base: Insect | null = isBotId(src) ? findBot(src) : null;
        if (!base && src) {
          const { data } = await supabase.from('insects').select('*').eq('id', src).maybeSingle();
          base = (data as Insect) ?? null;
        }
        base = base ?? BOT_INSECTS[0];
        const origins = ENVIRONMENTS.map((e) => e.key);
        const golden: Insect = {
          ...base,
          id: summary.id,
          nickname: summary.nickname,
          level: myInsect.level,
          origin: origins[Math.floor(Math.random() * origins.length)] ?? base.origin,
          species_label: '황금 우주인 보스',
          fx: 'golden',
        };
        setOpponent(golden);
        await runFight(golden, 0, BOSS_PERKS);
        return;
      }
      // 🤖 연습 곤충은 DB 에 없다 — 코드에 있는 걸 그대로 쓴다.
      const bot = summary.id === BOSS_ID ? makeBoss(myInsect.level) : summary.bot ? findBot(summary.id) : null;
      if (bot) {
        setOpponent(bot);
        await runFight(bot, 0, summary.id === BOSS_ID ? BOSS_PERKS : undefined);
        return;
      }
      // 고른 상대의 그림만 이때 받아옵니다.
      const { data, error: fetchError } = await supabase
        .from('insects')
        .select('*')
        .eq('id', summary.id)
        .maybeSingle();
      if (fetchError) throw fetchError;
      if (!data) throw new Error(`상대 ${C}을 못 찾았어. 화면을 새로고침해줘!`);

      const foe = data as Insect;
      // 상대 아이의 뱃지 개수 (버프). 그 아이가 마지막으로 센 값을 쓴다. 없으면 0.
      let foeBadges = 0;
      // 💪 상대 아이가 시작한 게임 수 (2게임부터 더 강함, VETERAN_EDGE)
      let foeGames = 0;
      try {
        const { data: owner } = await supabase.from('players').select('survey').eq('id', foe.player_id).maybeSingle();
        const ownerState = readGameState(owner as any);
        foeBadges = ownerState.badgeCount ?? 0;
        foeGames = ownerState.sessions.length;
      } catch {
        foeBadges = 0;
      }
      setOpponent(foe);
      await runFight(foe, foeBadges, undefined, foeGames);
    } catch (err: any) {
      setError(err.message || '배틀을 시작 못 했어. 다시 눌러줘!');
      setPhase(null);
    } finally {
      setStarting(false);
    }
  }

  async function runFight(foe: Insect, foeBadges = 0, foePerks?: { hp: number; def: number; special: number }, foeGames = 0) {
    if (!player || !myInsect) return;
    hitSoundRef.current = { A: attackSoundFor(myInsect.species), B: attackSoundFor(foe.species) };

    // 필살기는 **곤충 종류**로 정해지고, LV3부터 반대 형 공통기가 하나 더 열립니다.
    const myMoves = movesFor(myInsect.species, myInsect.level);
    const foeMoves = movesFor(foe.species, foe.level);

    // 운·크리티컬은 배틀 시작 때 한 번만 굴려둡니다.
    // 필살기 선택 뒤에 다시 굴리면 "필살기를 썼는데 더 나빠졌다"가 생길 수 있기 때문입니다.
    //
    // 능력치는 저장된 값이 아니라 **입력값에서 다시 계산**합니다 (공식이 바뀌어도 모두 같은 규칙으로 싸우게).
    // 뱃지 버프: 10개 HP+10% · 15개 수비+15% · 20개 필살기 공격+10% (lib/badges.ts)
    const sideA: BattleSide = {
      stats: statsForInsect(myInsect),
      level: myInsect.level,
      origin: myInsect.origin ?? null,
      perks: badgePerks(badgeRef.current?.count ?? 0),
      type: readStatType(myInsect.stats),
    };
    const sideB: BattleSide = { stats: statsForInsect(foe), level: foe.level, origin: foe.origin ?? null, perks: foePerks ?? badgePerks(foeBadges), type: readStatType(foe.stats) };
    const rolls: { a: SideRoll; b: SideRoll } = rollBattle(sideA, sideB);
    // ❤️ HP 바에 보여줄 총량 (10/4 Jin "퍼센트 말고 HP 총량으로")
    setHpMax({ A: battleHp(sideA), B: battleHp(sideB) });

    // 출신지 상성을 VS 화면에서 알려줍니다.
    const mine = envOf(myInsect.origin);
    const theirs = envOf(foe.origin);
    const bonus = Math.round(MATCHUP_BONUS * 100);
    setEdgeNote(
      rolls.a.matchup === 1 && mine && theirs
        ? { text: `${mine.emoji}${josa(mine.label, '이', '가')} ${theirs.emoji}${josa(theirs.label, '을', '를')} 이겨! (내 힘 +${bonus}%)`, good: true }
        : rolls.a.matchup === -1 && mine && theirs
          ? { text: `${theirs.emoji}${josa(theirs.label, '이', '가')} ${mine.emoji}${josa(mine.label, '을', '를')} 이겨! (상대 힘 +${bonus}%)`, good: false }
          : null
    );

    // ⚔️🛡️🧠🍀 타입 상성 (12/25, lib/stat-types.ts)
    {
      const myT = statTypeOf(readStatType(myInsect.stats));
      const foeT = statTypeOf(readStatType(foe.stats));
      const tb = Math.round(TYPE_MATCHUP_BONUS * 100);
      setTypeNote(
        rolls.a.typeMatchup === 1 && myT && foeT
          ? { text: `${myT.emoji}${myT.label}이 ${foeT.emoji}${foeT.label}을 이겨! (내 힘 +${tb}%)`, good: true }
          : rolls.a.typeMatchup === -1 && myT && foeT
            ? { text: `${foeT.emoji}${foeT.label}이 ${myT.emoji}${myT.label}을 이겨! (상대 힘 +${tb}%)`, good: false }
            : null
      );
    }

    // 🎯 연습한 상대면 공격 패턴을 읽어서 유리 (연습 게임 자체에는 안 붙는다)
    const read = !practiceRef.current && practicedWith(playerRef.current ?? player, foe.id);
    patternReadRef.current = read;
    setPatternRead(read);
    setPracticeToast(read);
    if (read) window.setTimeout(() => setPracticeToast(false), 2800);

    // 🏆 랭킹 도전에서 지금 붙는 상대 (연습·중간보스는 아님). 10/4 Jin:
    //   ① 3위 안 랭커는 이기기 15% 어렵게 (TOP3_EDGE)
    //   ② 11/22: 5천원권 "2위·1위 못 이김" 규칙 없앰 — 참가권과 상관없이 똑같다
    const ladderNow = ladderRef.current;
    const target =
      !practiceRef.current && !bossRef.current && ladderNow && ladderNow.targets[ladderNow.index]?.id === foe.id
        ? ladderNow.targets[ladderNow.index]
        : null;
    const special = target?.special ?? null;
    const ranker = !!target && !target.bot && !special;
    const top3 = ranker && target!.rank <= 3;
    // 💪 12/6 Jin: 2게임 이상 한 아이의 곤충은 이기기 15% 더 어렵게 (3위 안이면 TOP3_EDGE 와 같이)
    const veteran = ranker && foeGames >= VETERAN_GAMES;
    const tierA = tierForPlayer(playerRef.current ?? player).key === 'A';
    rankRuleRef.current = { target: ranker ? target : null, top3, veteran, tierA, special };
    setRankNote(
      special === 'mirror'
        ? '🪞 1위의 상대는 또 다른 나! 상성만 달라 · 경험치 1.5배'
        : special === 'golden'
          ? '🚀 황금 우주인 보스 등장!! · 경험치 1.5배'
          : top3
            ? `🏆 랭킹 ${target!.rank}위${veteran ? ' 💪 고수' : ''} ${C}이라 더 강해! (이기면 ${target!.rank}위 자리를 차지해)`
            : veteran
              ? `💪 게임을 많이 한 고수 ${C}이라 더 강해! (이기면 ${target!.rank}위 자리를 차지해)`
              : ranker
                ? `🏆 이기면 ${target!.rank}위 자리를 차지해!`
                : ''
    );
    setTookRank(null);

    // 상대보다 레벨이 낮으면 크리티컬이 더 잘 터진다 (역전 찬스, lib/leveling.ts)
    const myCrit = critChance(myInsect.level, foe.level);
    setUnderdogNote(
      myCrit > BASE_CRIT ? `🔥 역전 찬스! 레벨이 낮아서 크리티컬 확률 +${Math.round((myCrit - BASE_CRIT) * 100)}%` : ''
    );

    // 화면 초기화
    setBattle(null);
    setUsedSpecial(false);
    setTiming(null);
    setBarA(100);
    setBarB(100);
    setImpact(null);
    setSpecialFx(null);
    setNewBadges([]);

    setPhase('intro');
    await pause(1100);

    // 1라운드 — 탐색전
    setPhase('round');
    await exchange('A', PROBE_DAMAGE_B, false);
    await exchange('B', PROBE_DAMAGE_A, false);

    // ─────────────────────────────────────────────────────────────
    // 필살기 순서 (2026-10-01 Jin: "수비 필살기는 상대가 공격할 때 터져야 하고,
    // 공격 필살기를 쓰면 상대 HP 가 그때 달아야 해. 지금은 필살기 다 쓰고 HP 가 한 번에 달아")
    //
    //   ① 내 공격 차례: 공격형 필살기 버튼 → 터지면 **바로 상대 HP 가 깎인다**
    //      (상대가 수비형이면 이때 상대 방패가 터져서 덜 깎이고)
    //   ② 상대 공격 차례: 상대가 공격할 때 **내 수비형 필살기 버튼**이 뜬다 → 막고 되받아친다
    //   ③ 마지막 한 방: 진 쪽 HP 가 0 이 된다
    //
    // ⚠️ 승패 계산(resolveBattle)은 예전과 똑같다. 바뀐 건 **보여주는 순서와 HP 바가 깎이는 때**뿐이다.
    //    중간에 깎는 양은 연출용이라, 마지막에 진 쪽 0 / 이긴 쪽은 남은 만큼으로 맞춘다.
    // ─────────────────────────────────────────────────────────────
    const usedKeys: SpecialMoveKey[] = [];
    let bestTier: TimingTier | null = null;
    let extraA: SpecialMoveKey | null = null;
    const extraB: SpecialMoveKey | null = rolls.b.bonus ? baseMoveFor(foe.species).key : null;

    // 지금 HP 바 (연출용). 중간에는 15% 아래로 안 내려간다 — 0 은 마지막 한 방에서만.
    const FLOOR = 15;
    let curA = clampBar(100 - PROBE_DAMAGE_A);
    let curB = clampBar(100 - PROBE_DAMAGE_B);
    async function hit(attacker: 'A' | 'B', amount: number, crit: boolean) {
      const target = attacker === 'A' ? curB : curA;
      const dmg = Math.max(0, Math.min(Math.round(amount), target - FLOOR));
      if (attacker === 'A') curB -= dmg;
      else curA -= dmg;
      await exchange(attacker, dmg, crit);
    }
    /** 필살기 한 방이 HP 를 얼마나 깎는 것처럼 보일지 (보통 25 안팎, 크리 37 안팎) */
    const hitSize = (crit: boolean) => (crit ? 37 : 25);

    // 🎮 이번 판의 미니게임 순서 — 랭킹 도전은 판마다 한 칸씩 돌아서 1게임(3판)에 세 게임이 다 나오고,
    //    한 판에 기회가 2번 이상이면 그 판 안에서도 서로 다르다 (lib/chance-games.ts chanceKindFor).
    const ladderNowForKind = ladderRef.current;
    const battleIdx =
      !practiceRef.current && !bossRef.current && ladderNowForKind ? ladderNowForKind.used : Math.floor(Math.random() * 3);
    let chanceNo = 0;
    const kidNow = playModeOf(playerRef.current ?? player) === 'kid';

    /** 내 필살기 기회 한 번 (고리 · 리듬 · 수액 중 하나). 누르면 판정을 돌려준다. */
    async function myChance(move: SpecialMove, note: string | null): Promise<TimingTier | null> {
      // 🐣 어린이모드는 늘 마구 누르기(알 깨우기·수액) — 글을 안 읽어도 되는 게임만 (12/31)
      const kind: ChanceKind = kidNow ? 'sap' : chanceKindFor(battleIdx, chanceNo++, kindOffset.current);
      setChanceKind(kind);
      setChanceNote(note);
      setChanceMove(move);
      setPhase('chance');
      const tier = kind === 'ring' ? await waitForChance() : await waitForGame();
      // 타이밍 보너스는 **제일 잘 누른 것 하나만** 적용합니다 (두 번 다 곱하면 최대 1.8배가 되어 무너짐).
      if (tier && (!bestTier || tier.scoreMultiplier > bestTier.scoreMultiplier)) bestTier = tier;
      // 판정 글자(`퍼펙트!` 등)를 보여준 **뒤에** 화면을 넘깁니다.
      // ⚠️ 판정 글자는 'chance' 화면 안에 있어서, phase 를 먼저 바꾸면 글자가 바로 사라진다
      //    (10/3 Jin "퍼펙트! 이펙트가 안 떠" — 그 버그).
      if (tier) await pause(1000);
      setChanceNote(null);
      setPhase('final');
      return tier;
    }

    // 🔄 되받아치기 찬스 — 배틀마다 30% 로 한 번, 상대가 처음 공격할 때 (lib/special-moves.ts)
    let counterLeft = !kidNow && Math.random() < COUNTER_CHANCE; // 🐣 빠른 빨간 고리는 어린이모드에 안 나온다
    let reflected = false;
    /** 상대 기술을 그대로 되받아칠 기회. 성공하면 true (그 공격은 안 맞고 상대가 맞는다) */
    async function tryCounter(move: SpecialMove): Promise<boolean> {
      if (!counterLeft) return false;
      counterLeft = false;
      counterMode.current = true;
      setCounterUi(true);
      setChanceKind('ring'); // 🔄 되받아치기는 늘 빨간 고리
      setChanceNote('🔄 되받아치기 찬스!! 퍼펙트만 성공!');
      setChanceMove(move);
      setPhase('chance');
      const tier = await waitForChance();
      counterMode.current = false;
      if (tier) await pause(900); // 판정 글자를 보여준 뒤에 화면을 넘긴다 (위 myChance 와 같은 이유)
      setChanceNote(null);
      setPhase('final');
      setCounterUi(false);
      setTiming(bestTier); // 결과 화면의 "퍼펙트! 내 필살기" 줄은 내 필살기 판정으로 되돌린다
      if (tier?.key !== 'perfect') return false;
      reflected = true;
      await playSpecial('A', move, false, '🔄 그대로 되받아쳤다!!');
      await hit('A', 40, true);
      return true;
    }

    const myBase = baseMoveFor(myInsect.species);
    const foeBase = baseMoveFor(foe.species);
    // 🎁 "필살기 한 번 더!" — 레벨이 낮을수록 잘 걸린다 (LV1 50%). 기본기가 한 번 더. 크리 없음·회피 불가.
    const myAttacks = [
      ...myMoves.filter((m) => m.kind === 'attack').map((move) => ({ move, bonus: false })),
      ...(rolls.a.bonus && myBase.kind === 'attack' ? [{ move: myBase, bonus: true }] : []),
    ];
    const myGuards = [
      ...myMoves.filter((m) => m.kind === 'defense').map((move) => ({ move, bonus: false })),
      ...(rolls.a.bonus && myBase.kind === 'defense' ? [{ move: myBase, bonus: true }] : []),
    ];
    const foeAttacks = [
      ...foeMoves.filter((m) => m.kind === 'attack').map((move) => ({ move, bonus: false })),
      ...(extraB && foeBase.kind === 'attack' ? [{ move: foeBase, bonus: true }] : []),
    ];
    const foeGuards = [
      ...foeMoves.filter((m) => m.kind === 'defense').map((move) => ({ move, bonus: false })),
      ...(extraB && foeBase.kind === 'defense' ? [{ move: foeBase, bonus: true }] : []),
    ];

    // ① 내 공격 차례 ─────────────────────────────
    let foeGuardShown = false;
    for (const { move, bonus } of myAttacks) {
      const tier = await myChance(move, bonus ? '🎁 보너스! 필살기 한 번 더!' : null);
      if (!tier) continue;
      if (bonus) extraA = move.key;
      else usedKeys.push(move.key);
      const dodged = !bonus && rolls.b.dodged; // "한 번 더" 는 회피로 못 피한다
      await playSpecial('A', move, dodged);
      if (dodged) {
        await whiff('A');
        continue;
      }
      // 상대가 수비형이면 내 공격을 맞는 이 순간에 방패가 터진다
      let guard = 1;
      if (!foeGuardShown && foeGuards.length) {
        foeGuardShown = true;
        if (rolls.b.guardFail) {
          // 🛡️ 수비 기술은 50% 만 성공 (10/3 밤 Jin) — 실패하면 그대로 맞는다
          for (const g of foeGuards) await playSpecial('B', g.move, false, '😵 상대가 막기 실패!');
        } else {
          for (const g of foeGuards) await playSpecial('B', g.move, false, '🛡️ 상대가 막았다!');
          // 🔄 수비형 상대가 막고 되받아치려는 순간에도 되받아치기 찬스 (성공하면 안 막힌 셈)
          guard = (await tryCounter(foeGuards[0].move)) ? 1 : 0.5;
        }
      }
      await hit('A', hitSize(rolls.a.crit && !bonus) * guard, rolls.a.crit && !bonus);
    }
    // 내가 공격을 못 했어도 상대 수비형은 되받아치기를 한다 (계산에도 들어가 있음)
    if (!foeGuardShown && foeGuards.length && !rolls.b.guardFail) {
      foeGuardShown = true;
      for (const g of foeGuards) await playSpecial('B', g.move, false, '💥 상대가 되받아쳤다!');
      if (!(await tryCounter(foeGuards[0].move))) await hit('B', 12, false);
    }

    // ② 상대 공격 차례 — 내 수비형 필살기는 **상대가 공격할 때** 버튼이 뜬다 ───
    // 상대에게 공격형 필살기가 없으면 평범한 공격 한 번에 맞춰 막는다.
    const incoming = foeAttacks.length ? foeAttacks : myGuards.length ? [{ move: null, bonus: false }] : [];
    const guards = [...myGuards];
    for (let i = 0; i < incoming.length; i++) {
      const { move, bonus } = incoming[i];
      const dodged = !!move && !bonus && rolls.a.dodged;
      if (move) await playSpecial('B', move, dodged);
      if (dodged) {
        await whiff('B');
        continue;
      }
      // 🔄 상대 필살기를 그대로 되받아치면 이 공격은 안 맞는다
      if (move && !reflected && (await tryCounter(move))) continue;
      // 마지막 공격이면 남은 방패를 다 쓴다 (방패가 공격보다 많을 때)
      const mine = i === incoming.length - 1 ? guards.splice(0) : guards.splice(0, 1);
      let guard = 1;
      for (const g of mine) {
        const tier = await myChance(
          g.move,
          g.bonus ? '🎁 보너스! 한 번 더 막아!' : move ? '🛡️ 상대가 공격해! 지금 막아!' : '🛡️ 상대가 덤벼! 지금 막아!'
        );
        if (!tier) continue;
        if (g.bonus) extraA = g.move.key;
        else usedKeys.push(g.move.key);
        if (rolls.a.guardFail) {
          // 🛡️ 수비 기술은 50% 만 성공 (10/3 밤 Jin)
          await playSpecial('A', g.move, false, '😵 막기 실패…');
          continue;
        }
        await playSpecial('A', g.move, false, '🛡️ 막았다! 되받아치기!');
        guard *= 0.5;
      }
      if (reflected) await whiff('B'); // 되받아친 뒤로는 상대 공격이 안 들어온다 (계산과 같게)
      else await hit('B', (move ? hitSize(rolls.b.crit && !bonus) : 14) * guard, !!move && rolls.b.crit && !bonus);
      if (guard < 1) await hit('A', 10, false); // 막아낸 힘으로 되받아치기
    }

    setUsedSpecial(usedKeys.length > 0 || !!extraA);

    // 상대는 자기 필살기를 항상 씁니다. (안 그러면 내가 쓰기만 하면 무조건 이김)
    const resolved = resolveBattle(
      rolls.a,
      rolls.b,
      usedKeys,
      foeMoves.map((m) => m.key),
      (bestTier as TimingTier | null)?.scoreMultiplier ?? 1,
      undefined,
      {
        a: extraA,
        b: extraB,
        reflectA: reflected,
        // 수비형 곤충 기본 힘 보정은 버튼을 못 눌러도 받는다 (lib/battle-engine.ts DEF_TYPE_POWER)
        defTypeA: myBase.kind === 'defense',
        defTypeB: foeBase.kind === 'defense',
        edgeA: patternReadRef.current ? PRACTICE_EDGE : 1,
        // 11/22 Jin: 5천원권도 1만원과 똑같이 (참가권으로 이기기 어렵게 하지 않음)
        edgeB: (rankRuleRef.current.top3 ? TOP3_EDGE : 1) * (rankRuleRef.current.veteran ? VETERAN_EDGE : 1),
      }
    );
    const final = resolved;

    // 기록 저장은 연출이 도는 동안 뒤에서 진행합니다.
    const savePromise = saveResult(foe, final);

    // 이번 배틀에서 생긴 뱃지 (lib/badges.ts). 실패해도 배틀은 그대로 갑니다.
    const iWon = final.winner === 'A';
    const earned = ['firstBattle'];
    if (iWon) earned.push('firstWin');
    if ((bestTier as TimingTier | null)?.key === 'perfect') earned.push('perfect');
    if (final.a.dodged) earned.push('dodge');
    if (iWon && final.a.crit) earned.push('critWin');
    if (iWon && final.a.matchup === 1) earned.push('matchupWin');
    if (iWon && foe.level > myInsect.level) earned.push('giantSlayer');
    if (practiceRef.current) earned.push('practice');
    const run = ladderRef.current;
    if (run && iWon && !bossRef.current) {
      const target = run.targets[run.index];
      // 🤖 연습 곤충·🪞 거울·🚀 황금 보스를 이긴 건 "1위를 쓰러뜨렸다" 로 치지 않는다
      if (target?.rank === 1 && !target.bot && !target.special) earned.push('beatTop1');
      // 랭킹 완주 = 마지막 진짜 랭커를 이겼을 때 (뒤에 붙은 황금 보스는 덤)
      let lastReal = -1;
      run.targets.forEach((t, i) => {
        if (!t.bot && !t.special) lastReal = i;
      });
      if (lastReal >= 0 && run.index === lastReal) earned.push('ladderClear');
    }
    // 곤충 도장 깨기 — 이긴 상대의 곤충 종류 (연습 게임도 포함, 🤖 연습 곤충은 빼고)
    if (iWon && !isFakeFoe(foe.id)) earned.push(`beat_${speciesBeatKey(foe.species)}`);
    void awardBadges(player.id, earned);

    // ③ 마지막 한 방 — 진 쪽은 0, 이긴 쪽은 이긴 만큼만 남는다 (`barPercents`).
    // 중간에 이미 더 깎였으면 다시 올라가지 않게 지금 값과 비교해 낮은 쪽을 쓴다.
    const bars = barPercents(final);
    const winner = final.winner === 'B' ? 'B' : 'A';
    const loser = winner === 'A' ? 'B' : 'A';
    const endA = final.winner === 'draw' ? Math.min(curA, bars.a) : winner === 'A' ? Math.min(curA, Math.max(1, bars.a)) : 0;
    const endB = final.winner === 'draw' ? Math.min(curB, bars.b) : winner === 'B' ? Math.min(curB, Math.max(1, bars.b)) : 0;
    const deltaLoser = loser === 'A' ? curA - endA : curB - endB;

    setPhase('final');
    setAttackSide(winner);
    await pause(280); // 하스스톤식으로 날아가 부딪히는 순간
    if (winner === 'A' || winner === 'B') playSound(hitSoundRef.current[winner]);
    setHitSide(loser);
    setImpact({
      id: nextFxId(),
      side: loser,
      amount: Math.max(1, deltaLoser),
      crit: winner === 'A' ? final.a.crit : final.b.crit,
    });
    setShaking(true);
    setBarA(endA);
    setBarB(endB);
    await pause(750);
    setAttackSide(null);
    setHitSide(null);
    setShaking(false);

    const saved = await savePromise;
    {
      const up = frameUpgrade(visits.get(myInsect.id) ?? 1, myInsect.level, saved.level);
      frameUpPending.current = up ? { tier: up, level: saved.level } : null;
    }
    setXpGained(saved.xpGained);
    setLeveledUp(saved.leveledUp);
    noteNewBadges(earned, iWon, saved.level);
    setBattle(final);

    // 랭킹 도전 중이면 한 칸 올라가거나 제자리에 남습니다.
    // 자유 대결(ladder === null)일 때는 아무 일도 일어나지 않습니다.
    const won = final.winner === 'A';
    const prev = ladderRef.current;
    // 👹 중간보스는 랭킹 도전 판 수에 안 센다
    if (prev && !bossRef.current) {
      const target = prev.targets[prev.index];
      const next: LadderState = {
        ...prev,
        index: won ? prev.index + 1 : prev.index,
        used: prev.used + 1,
        log: [...prev.log, { rank: target.rank, nickname: target.nickname, won, bot: target.bot, special: target.special }],
      };
      ladderRef.current = next;
      setLadder(next);
      // 🛟 몇 판까지 했는지 적어둔다 → 중간에 다른 화면으로 나가도 다시 와서 이어서 (lib/game-state.ts)
      if (player) void saveLadderRun(player.id, next as SavedLadder).then((p) => p && setPlayer(p));
    }

    setPhase('done');
  }

  /**
   * 이번 배틀로 **새로** 생긴 뱃지를 찾아 "업적 달성!" 으로 보여준다.
   * DB 를 다시 세지 않고, 배틀 전에 센 값(badgeRef)에 이번 배틀만 더해서 비교한다.
   */
  function noteNewBadges(stored: string[], won: boolean, level: number) {
    const before = badgeRef.current;
    if (!before || !player) return;
    const now = new Date().toISOString();
    const facts = { ...before.facts, stored: { ...before.facts.stored } };
    facts.sessions = Math.max(facts.sessions, readGameState(playerRef.current ?? player).sessions.length);
    if (!practiceRef.current && !bossRef.current) {
      facts.battles += 1;
      if (won) facts.wins += 1;
    }
    facts.maxLevel = Math.max(facts.maxLevel, level);
    stored.forEach((key) => (facts.stored[key] = facts.stored[key] ?? now));
    const after = earnedBadges(facts);
    const fresh = BADGES.filter((b) => after.has(b.key) && !before.earned.has(b.key)).map((b) => b.key);
    const count = countBadges(after);
    const crossed = milestonesCrossed(before.count, count);
    badgeRef.current = { facts, earned: after, held: heldBadges(facts), count };
    setBadgeCount(count);
    setNewBadges(fresh);
    gameBadges.current.keys.push(...fresh);
    gameBadges.current.milestones.push(...crossed);
    if (count !== before.count) void saveBadgeCount(player.id, count);
  }

  async function saveResult(foe: Insect, final: BattleResult) {
    const unchanged = { xpGained: 0, leveledUp: false, level: myInsect?.level ?? 1 };
    if (!player || !myInsect) return unchanged;
    // 🎯 연습 게임: 랭킹 점수(battles)는 안 남기고, 경험치만 **본게임의 50%** (10/4 Jin "연습 게임을 꼭 하게").
    //    배틀 수·상대 수비 경험치도 안 센다.
    if (practiceRef.current) {
      const half = addXp(
        myInsect.level,
        myInsect.xp,
        battleXpRate(myInsect.level, final.winner === 'A') * friendXpMultiplier(playerRef.current ?? player) * PRACTICE_XP_RATE
      );
      try {
        await supabase.from('insects').update({ xp: half.xp, level: half.level }).eq('id', myInsect.id);
        setMyInsect({ ...myInsect, xp: half.xp, level: half.level });
      } catch {
        // 저장이 실패해도 결과 화면은 그대로
      }
      return { xpGained: half.shown, leveledUp: half.levelsUp > 0, level: half.level };
    }

    // 경험치: LV1 100%(바로 레벨업) · LV2 70% · LV3 49% … LV3 부터는 지면 절반 (lib/leveling.ts)
    // 친구·가족 버프면 × 1.1 (lib/game-state.ts)
    const gain = addXp(
      myInsect.level,
      myInsect.xp,
      battleXpRate(myInsect.level, final.winner === 'A') *
        friendXpMultiplier(playerRef.current ?? player) *
        // 🪞 거울·🚀 황금 보스는 1.5배 (11/22 Jin)
        (rankRuleRef.current.special ? SPECIAL_XP_RATE : 1)
    );
    const gained = gain.shown; // 화면에 보여줄 XP 숫자 (레벨이 높을수록 커짐)
    const newXp = gain.xp;
    const newLevel = gain.level;
    const didLevelUp = gain.levelsUp > 0;
    const rankTarget = rankRuleRef.current.target;
    const takeOver = !!rankTarget && final.winner === 'A';
    const theirBest = rankTarget ? Math.max(rankTarget.playerBest ?? 0, rankTarget.bestScore) : 0;
    // 🧠 이번 게임에서 맞힌 퀴즈 1개마다 랭킹 점수 +5% (12/4 Jin "퀴즈 맞힌 사람이랑 못 맞힌 사람 점수 차이") — 랭킹 도전만
    const quizRight = !practiceRef.current && !bossRef.current ? ladderRef.current?.quizRight ?? 0 : 0;
    const quizScore = Math.round(final.a.score * quizScoreMultiplier(quizRight));
    setQuizBonus(quizRight > 0 ? { right: quizRight, points: quizScore - Math.round(final.a.score) } : null);
    // 🏆 랭커를 이기면 그 아이 최고 점수 × 1.02 (최소 +1) — 12/6 Jin C안 (전엔 +1 이라 점수가 1점씩 계단)
    const recordScore = takeOver ? takeoverScore(quizScore, theirBest) : quizScore;
    if (takeOver && !bossRef.current) setTookRank(rankTarget!.rank);

    try {
      // 👹 중간보스 배틀은 랭킹 점수를 안 남긴다 (경험치만)
      if (!bossRef.current) await supabase.from('battles').insert({
        player_id: player.id,
        insect_id: myInsect.id,
        // 🤖 연습 곤충은 DB 에 없어서 비워 둔다 (외래키라 가짜 id 를 넣으면 저장이 통째로 실패한다)
        opponent_insect_id: isFakeFoe(foe.id) ? null : foe.id,
        // 예전에는 배틀마다 고른 환경을 적었다. 이제는 내 곤충의 출신지를 적는다.
        environment: myInsect.origin ?? 'meteor',
        // 🏆 랭커를 이기면 그 아이 최고 점수보다 2% 높게 → 랭킹에서 그 자리를 차지한다 (10/4 A안 → 12/6 C안 TAKEOVER_EDGE)
        score: recordScore,
        result: final.winner === 'A' ? 'win' : final.winner === 'B' ? 'lose' : 'draw',
      });
      await supabase
        .from('insects')
        .update({ xp: newXp, level: newLevel, battle_count: myInsect.battle_count + 1 })
        .eq('id', myInsect.id);
      setMyInsect({ ...myInsect, xp: newXp, level: newLevel, battle_count: myInsect.battle_count + 1 });

      // 수비한 곤충(상대)도 경험치를 조금 받는다 — 내 쪽의 20%, 하루 레벨 1개까지 (lib/leveling.ts)
      // 실패해도 배틀 결과에는 영향이 없다.
      try {
        if (isFakeFoe(foe.id)) throw new Error('bot'); // 🤖 연습 곤충·거울·황금 보스는 경험치를 안 받는다
        const { data: fresh } = await supabase.from('insects').select('level, xp, stats').eq('id', foe.id).maybeSingle();
        if (fresh) {
          const stats = (fresh as any).stats ?? {};
          const d = defenseXpGain((fresh as any).level ?? 1, (fresh as any).xp ?? 0, final.winner === 'B', stats.defense);
          if (d) {
            await supabase
              .from('insects')
              .update({ level: d.gain.level, xp: d.gain.xp, stats: { ...stats, defense: d.record } })
              .eq('id', foe.id);
          }
        }
      } catch {
        // 수비 경험치는 덤이라 실패해도 넘어갑니다.
      }
    } catch {
      // 기록 저장이 실패해도 연출과 결과는 그대로 보여줍니다. (부스에서 흐름이 끊기지 않도록)
    }

    return { xpGained: gained, leveledUp: didLevelUp, level: newLevel };
  }

  // 랭킹 도전 시작: 지금 순위표의 위쪽 3명을 뽑아 **고정**합니다.
  // 도중에 다른 아이가 점수를 올려 순위가 바뀌어도 사다리는 흔들리지 않습니다.
  async function startLadder() {
    if (!player || opponents.length === 0) return;
    // 아이가 누른 바로 이 순간에 소리를 깨워둡니다 (폰은 터치 순간에만 소리를 켤 수 있음).
    unlockAudio(BATTLE_SOUNDS);
    // 랭킹 도전 1번 = 1게임. 시작하는 순간 게임 하나를 씁니다 (lib/game-state.ts).
    setError('');
    practiceRef.current = false;
    bossRef.current = false;

    // 🛟 판이 남은 랭킹 도전이 있으면 새 게임을 안 쓰고 **이어서** 한다 (10/3 Jin "1판만 하면 게임이 끝나버려")
    const saved = ladderToResume(player);
    if (saved) {
      clearGameOver();
      // 판 수만 적힌 옛 기록이면 지금 랭킹 3명으로 채운다
      const targets = (saved.targets.length ? saved.targets : opponents.slice(0, LADDER_SIZE).reverse()) as OpponentSummary[];
      if (!targets.length) return;
      const index = Math.max(0, Math.min(saved.index, targets.length - 1));
      const run: LadderState = {
        ...saved,
        targets,
        index,
        // 이어서 할 때는 지나간 이벤트를 다시 띄우지 않는다
        bossDone: saved.bossDone || (saved.bossAfter !== null && saved.used >= saved.bossAfter),
      };
      ladderRef.current = run;
      setLadder(run);
      // 🧠 마지막 퀴즈를 안 풀고 나갔으면 퀴즈부터, 아니면 (1판 뒤 퀴즈가 남았으면 퀴즈 →) 배틀
      if (finalQuizPending(run)) {
        askFinalQuiz();
        return;
      }
      battleWithQuiz(run);
      return;
    }

    // 상대를 먼저 정하고 시작과 함께 적어둔다 (이어하기용). 준비 화면에 보여준 그대로 (11/22 순위별 규칙)
    const targets = plannedTargets;
    // 👹🎁 1판 또는 2판 뒤에 중간보스나 보너스 스테이지가 갑자기 나타난다.
    //    참가권마다 확률이 다르다 (10/4 Jin: 1.5만원 15% · 2만원 이상 무조건 + 첫 보너스는 레벨 1 업) — lib/bonus-stage.ts
    const hadBonus = readGameState(player).sessions.some((s) => s.ladderRun?.bonus);
    const { bossAfter, bonus, bonusLevel } = planLadderEvent(tierForPlayer(player), hadBonus);
    // 🧠 quizFlow: 시작 퀴즈 → 1판 → 퀴즈 → 2판 → 보스·보너스 → 3판 → 마지막 퀴즈(맞추면 한 판 더) (12/4 Jin)
    const run: LadderState = { targets, index: 0, used: 0, log: [], bossAfter, bossDone: false, bonus, bonusLevel, quizFlow: !kidMode, ...(kidMode ? { kid: true, quizRight: KID_QUIZ_RIGHT } : {}) };
    try {
      const claimed = await claimSlot(player.id, 'ladder', run as SavedLadder);
      playerRef.current = claimed; // 시작 퀴즈를 낼지 이 게임 수로 본다
      setPlayer(claimed);
      // 🏆 처음 온 아이는 시작 퀴즈를 /start 에서 이미 풀었다 → 맞혔으면 이번 게임 점수 보너스에 넣는다
      if (!kidMode && !needStartQuiz(claimed)) {
        const lastStart = [...readQuizLog(claimed)].reverse().find((q) => q.stage === 'start');
        run.quizRight = lastStart?.correct ? 1 : 0;
      }
      clearGameOver(); // 더 하는 중이니 자동 로그아웃 시계를 멈춘다
    } catch (err: any) {
      setError(err.message || '지금은 랭킹 도전을 할 수 없어.');
      return;
    }
    gameBadges.current = { keys: [], milestones: [] };
    // 상위 3명을 낮은 순위부터(3위 → 2위 → 1위) 도전 (위에서 뒤집음).
    // 상대가 3명보다 적으면 있는 만큼만 도전합니다. (행사 초반에는 참가자가 몇 명 없습니다.)
    ladderRef.current = run;
    setLadder(run);
    battleWithQuiz(run);
  }

  /** 랭커와 연습 게임 — 게임당 1판, 기록은 안 남습니다 (Jin 요청 2026-10-01). */
  async function startPractice(target: OpponentSummary) {
    if (!player) return;
    unlockAudio(BATTLE_SOUNDS);
    setError('');
    try {
      setPlayer(await claimSlot(player.id, 'practice'));
      clearGameOver();
      // 🎯 이 상대를 기억해 두면 나중에 랭킹 도전에서 만날 때 유리 (봇은 매번 id 가 같아도 상관없음)
      const saved = await savePracticed(player.id, target.id);
      if (saved) setPlayer(saved);
    } catch (err: any) {
      setError(err.message || '지금은 연습 게임을 할 수 없어.');
      return;
    }
    practiceRef.current = true;
    bossRef.current = false;
    gameBadges.current = { keys: [], milestones: [] };
    ladderRef.current = null;
    setLadder(null);
    startBattle(target);
  }

  function nextLadderBattle() {
    if (!ladder || ladderFinished(ladder)) return;
    unlockAudio(BATTLE_SOUNDS);
    bossRef.current = false;
    setBossAlert(false);
    // 여기서 화면을 비우면 상대 그림을 받아오는 동안 준비 화면이 한 번 번쩍입니다.
    // 결과 카드를 띄워둔 채로 다음 상대를 불러오고, 연출은 runFight 가 알아서 초기화합니다.
    // 🧠 1판 뒤면 쉬어가는 퀴즈 먼저 (12/4 Jin)
    battleWithQuiz(ladderRef.current ?? ladder);
  }

  /** 🎁 보너스 스테이지 상자를 열었을 때 — 상품 하나를 무작위로 주고 바로 저장 (판 수에 안 셈) */
  async function claimBonus(): Promise<{ key: BonusKey; ok: boolean }> {
    const run = ladderRef.current;
    const key: BonusKey = run?.bonusLevel ? 'level' : rollBonus();
    if (run) {
      const next = { ...run, bossDone: true };
      ladderRef.current = next;
      setLadder(next);
      if (player) void saveLadderRun(player.id, next as SavedLadder);
    }
    if (!myInsect) return { key, ok: false };
    try {
      if (key === 'level') {
        const gain = addXp(myInsect.level, myInsect.xp, 1);
        const { error } = await supabase.from('insects').update({ xp: gain.xp, level: gain.level }).eq('id', myInsect.id);
        if (error) throw error;
        const up = frameUpgrade(visits.get(myInsect.id) ?? 1, myInsect.level, gain.level);
        if (up) setFrameUp({ tier: up, level: gain.level });
        setMyInsect({ ...myInsect, xp: gain.xp, level: gain.level });
      } else {
        // stats 안의 다른 기록(포인트·수비 경험치)을 덮지 않게 최신 값을 받아서 bonus 만 고친다
        const { data: fresh } = await supabase.from('insects').select('stats').eq('id', myInsect.id).maybeSingle();
        const stats = { ...(((fresh as any)?.stats ?? myInsect.stats ?? {}) as object) } as any;
        const cur = readBonus(stats);
        cur[key] += bonusInfo(key).amount;
        stats.bonus = cur;
        const { error } = await supabase.from('insects').update({ stats }).eq('id', myInsect.id);
        if (error) throw error;
        setMyInsect({ ...myInsect, stats });
      }
      return { key, ok: true };
    } catch {
      return { key, ok: false };
    }
  }

  /** 👹 중간보스와 싸우기 — 랭킹 도전 판 수는 그대로 두고 덤으로 한 판 */
  function fightBoss() {
    if (!ladder || !myInsect) return;
    unlockAudio(BATTLE_SOUNDS);
    bossRef.current = true;
    setBossAlert(false);
    const next = { ...ladder, bossDone: true };
    ladderRef.current = next;
    setLadder(next);
    if (player) void saveLadderRun(player.id, next as SavedLadder);
    startBattle({
      id: BOSS_ID,
      player_id: 'bot',
      nickname: `👹 합체${C} 키메라`,
      species: '사마귀',
      level: myInsect.level,
      stats: {} as CoreStats,
      bestScore: 0,
      rank: 0,
      bot: true,
    });
  }

  function resetStage() {
    setPhase(null);
    setBattle(null);
    setOpponent(null);
    setImpact(null);
    setSpecialFx(null);
    setBarA(100);
    setBarB(100);
  }

  function backToSetup() {
    resetStage();
    setLadder(null);
    if (player) loadOpponents(player);
  }

  // ───────────────────────────────────────────────
  // 화면
  // ───────────────────────────────────────────────
  if (loading) {
    return (
      <main className="max-w-md mx-auto min-h-screen flex items-center justify-center">불러오는 중...</main>
    );
  }

  if (!myInsect) {
    return (
      <main className="max-w-md mx-auto min-h-screen flex flex-col items-center justify-center gap-4 px-6">
        <p>아직 만든 {C}이 없어.</p>
        <button
          onClick={() => router.push('/upload')}
          className="bg-emerald-500 text-slate-900 font-bold py-3 px-6 rounded-2xl"
        >
          📸 {C} 만들러 가기
        </button>
      </main>
    );
  }

  // ─── 배틀 화면 ───
  if (phase && opponent) {
    return (
      <main
        className={`max-w-md mx-auto min-h-screen flex flex-col gap-2 px-4 py-5 relative overflow-hidden ${
          shaking ? 'animate-screen-shake' : ''
        }`}
      >
        {/* 필살기 섬광은 화면 전체를 덮습니다 */}
        {specialFx && (
          <div key={`flash-${specialFx.id}`} className="fixed inset-0 z-40 pointer-events-none">
            <div className={`absolute inset-0 ${specialFx.move.flashColor} animate-special-flash`} />
            <div className="absolute inset-0 bg-white/80 animate-special-flash" />
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`absolute left-1/2 top-1/2 w-40 h-40 rounded-full border-4 ${specialFx.move.textColor} animate-special-ring`}
                style={{ animationDelay: `${i * 0.18}s`, borderColor: 'currentColor' }}
              />
            ))}
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className={`text-[3.625rem] leading-none font-black ${specialFx.move.textColor} animate-special-name drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]`}>
                {specialFx.move.emoji}
              </p>
              <div className="mt-2 flex justify-center animate-special-name drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                <FxText
                  art={MOVE_ART[specialFx.move.key]}
                  text={specialFx.move.name}
                  height={120}
                  textClassName={`text-3xl font-black ${specialFx.move.textColor}`}
                />
              </div>
              <p className="mt-1 text-sm font-bold text-white animate-special-name">
                {specialFx.side === 'A' ? `내 ${C}의 필살기!` : '상대의 필살기!'}
              </p>
              {specialFx.caption && (
                <p className="mt-3 px-4 text-center text-2xl font-black text-amber-200 break-keep animate-special-name drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                  {specialFx.caption}
                </p>
              )}
              {/* 회피 — 맞는 쪽의 회피력으로 필살기를 통째로 피했을 때 */}
              {specialFx.dodged && (
                <p className="mt-4 px-4 text-center text-3xl font-black text-blue-600 break-keep animate-special-name fx-ink-strong">
                  💨 {specialFx.side === 'A' ? '상대가' : `내 ${C}이`} 피했다!
                </p>
              )}
            </div>
          </div>
        )}

        {/* 🏅 업적 달성! — 이번 배틀로 새로 생긴 뱃지 (결과가 뜨는 순간 위에 띄운다) */}
        {phase === 'done' && newBadges.length > 0 && !recap && (
          <div className="fixed top-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-md pointer-events-none">
            <div className="bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-900 rounded-2xl px-4 py-3 shadow-2xl animate-pop text-center">
              <p className="text-sm font-black">🏅 업적 달성!</p>
              <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
                {newBadges.map((key) => {
                  const b = BADGES.find((x) => x.key === key);
                  return b ? (
                    <span key={key} className="text-base font-black whitespace-nowrap">
                      {b.emoji} {b.name}
                    </span>
                  ) : null;
                })}
              </div>
            </div>
          </div>
        )}

        {/* 게임이 끝나면 이번 게임에서 모은 업적을 하나씩 */}
        {recap && !frameUp && <BadgeRecap recap={recap} onClose={() => { setRecap(null); setNewBadges([]); /* 다 봤으니 배너·업적 음악도 끝 */ }} onSkip={() => setRecap((r) => (r ? { ...r, shown: 999 } : r))} onGuide={() => router.push('/badges/guide?from=/battle')} />}

        {/* 랭킹 도전 중이면 지금 몇 번째 도전인지, 누구와 붙는지 위에 띄웁니다. */}
        {ladder && opponent && opponent.id === BOSS_ID && (
          <div className="flex items-center justify-between text-xs bg-rose-950 border border-rose-500 rounded-xl px-3 py-2">
            <span className="font-black text-rose-300">👹 중간보스 이벤트!</span>
            <span className="text-slate-300">보너스 스테이지!! · 도전 횟수 그대로</span>
          </div>
        )}
        {ladder && opponent && opponent.id !== BOSS_ID && (
          <div className="flex items-center justify-between gap-2 bg-slate-800 rounded-xl px-3 py-1.5" style={{ wordBreak: 'keep-all' }}>
            {/* 10/3 Jin: "총 3판인지 잘 모르는 것 같아" → 몇 판째 · 남은 판을 크게 */}
            <span className="flex items-center gap-2 shrink-0">
              <span className="text-base font-black text-amber-300 whitespace-nowrap">
                ⚔️ {Math.min(phase === 'done' ? ladder.used : ladder.used + 1, ladderLimit(ladder))}판째
                <span className="text-xs font-bold text-slate-400"> / 총 {ladderLimit(ladder)}판</span>
              </span>
              <span className="flex gap-1">
                {Array.from({ length: ladderLimit(ladder) }, (_, i) => (
                  <span
                    key={i}
                    className={`w-3 h-3 rounded-full ${i < (phase === 'done' ? ladder.used : ladder.used + 1) ? 'bg-amber-300' : 'bg-slate-600'}`}
                  />
                ))}
              </span>
            </span>
            <span className="text-xs text-slate-300 min-w-0 truncate">
              {oppMedal(ladder.targets[Math.min(ladder.index, ladder.targets.length - 1)])}{' '}
              {ladder.targets[Math.min(ladder.index, ladder.targets.length - 1)].nickname}
            </span>
          </div>
        )}

        <Fighter
          insect={myInsect}
          visit={visits.get(myInsect.id) ?? 1}
          label={`내 ${C}`}
          side="A"
          attacking={attackSide === 'A'}
          hit={hitSide === 'A'}
          powered={specialFx?.side === 'A'}
          powerColor={specialFx?.side === 'A' ? specialFx.move.textColor : ''}
          impact={impact?.side === 'A' ? impact : null}
          barPercent={barA}
          maxHp={hpMax.A}
          barColor="bg-emerald-400"
          crit={phase === 'done' && !!battle?.a.crit}
        />

        <div className="text-center">
          {phase === 'intro' ? (
            <p className="text-[3.625rem] leading-none font-black italic text-amber-400 animate-vs-slam">VS</p>
          ) : (
            <p className="text-2xl font-black italic text-amber-400/70">VS</p>
          )}
          {edgeNote && (
            <p
              className={`mt-1 text-xs font-bold ${edgeNote.good ? 'text-emerald-300' : 'text-rose-300'}`}
              style={{ wordBreak: 'keep-all' }}
            >
              ⚡ 상성! {edgeNote.text}
            </p>
          )}
          {typeNote && (
            <p
              className={`mt-1 text-xs font-bold ${typeNote.good ? 'text-emerald-300' : 'text-rose-300'}`}
              style={{ wordBreak: 'keep-all' }}
            >
              🔀 타입 상성! {typeNote.text}
            </p>
          )}
          {patternRead && phase !== 'done' && (
            <p className="mt-1 text-sm font-black text-pink-300" style={{ wordBreak: 'keep-all' }}>
              🎯 연습한 상대! 공격 패턴을 읽었어 → 승리 확률 +10%
            </p>
          )}
          {rankNote && phase !== 'done' && (
            <p className="mt-1 text-sm font-black text-amber-300" style={{ wordBreak: 'keep-all' }}>
              {rankNote}
            </p>
          )}
          {underdogNote && phase !== 'done' && (
            <p className="mt-1 text-xs font-bold text-amber-300" style={{ wordBreak: 'keep-all' }}>
              {underdogNote}
            </p>
          )}
        </div>

        <Fighter
          insect={opponent}
          visit={visits.get(opponent.id) ?? 1}
          label={`상대 ${C}`}
          side="B"
          attacking={attackSide === 'B'}
          hit={hitSide === 'B'}
          powered={specialFx?.side === 'B'}
          powerColor={specialFx?.side === 'B' ? specialFx.move.textColor : ''}
          impact={impact?.side === 'B' ? impact : null}
          barPercent={barB}
          maxHp={hpMax.B}
          barColor="bg-rose-400"
          crit={phase === 'done' && !!battle?.b.crit}
        />

        {/* 필살기 버튼 — 큰 고리가 줄어들다가 가운데 목표 고리와 겹치는 순간(2초)이 퍼펙트입니다.
            🔁 10/2 Jin: 아래에 붙어 있으면 태블릿에서 화면 밖으로 내려가 안 보였다 → **화면 한가운데**에 띄운다.
            body 로 옮겨(portal) 그린다: 맞을 때 화면 흔들림(transform)이 걸리면 fixed 가 같이 흔들리기 때문. */}
        {/* 🎮 리듬 게이지 · 수액 연타 (11/28 Jin) — 고리와 같은 자리(화면 한가운데, body 로 portal) */}
        {phase === 'chance' && chanceMove && !counterUi && chanceKind !== 'ring' && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[45] flex items-center justify-center px-4">
            <div
              className="w-full max-w-sm bg-slate-950/90 backdrop-blur-sm border-2 border-amber-400/70 rounded-3xl px-4 py-3 select-none shadow-2xl text-center"
              style={{ wordBreak: 'keep-all' }}
            >
              {chanceNote && <p className="text-base font-black animate-pop text-amber-300">{chanceNote}</p>}
              <p className={`text-sm font-bold ${chanceMove.textColor}`}>
                {chanceMove.emoji} {chanceMove.name}
                <span className="ml-1 text-[0.6875rem] text-slate-400">({chanceMove.kind === 'attack' ? '공격' : '수비'})</span>
              </p>
              <p className="text-base font-black text-white mb-2">
                {chanceKind === 'rhythm'
                  ? '🎵 음표가 노란 선에 닿을 때 그 줄을 눌러!'
                  : eggGame
                    ? chanceMove.kind === 'attack'
                      ? '🥚 알을 연타해서 공룡을 깨워! 상대 HP 를 깎아!'
                      : '🥚 알을 연타해서 공룡을 깨워! 내 HP 를 채워!'
                    : chanceMove.kind === 'attack'
                      ? '🍯 수액을 연타해서 상대 HP 를 깎아!'
                      : '🍯 수액을 연타해서 내 HP 를 채워!'}
              </p>
              <div className="relative">
                {chanceKind === 'rhythm' ? (
                  <RhythmGame key={chanceId} emoji={chanceMove.emoji} onDone={(t) => gameDoneRef.current?.(t)} />
                ) : (
                  <SapGame key={chanceId} attack={chanceMove.kind === 'attack'} look={eggGame ? 'egg' : undefined} onDone={(t) => gameDoneRef.current?.(t)} />
                )}
                {timing && (
                  <div className="pointer-events-none absolute left-1/2 top-1/2 animate-judge-pop drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                    <FxText
                      art={TIMING_ART[timing.key]}
                      text={timing.key === 'ok' ? CHANCE_MISS_TEXT[chanceKind] : `${timing.emoji} ${timing.label}`}
                      height={130}
                      textClassName={
                        timing.key === 'ok'
                          ? `block w-[80vw] max-w-sm text-center text-[2rem] leading-tight font-black break-keep ${timing.textColor}`
                          : `text-4xl font-black whitespace-nowrap ${timing.textColor}`
                      }
                    />
                  </div>
                )}
              </div>
              <p className="mt-1 text-xs font-bold text-slate-200 min-h-[1rem]">
                {timing ? (timing.scoreMultiplier > 1 ? `위력 +${Math.round((timing.scoreMultiplier - 1) * 100)}%!` : '그래도 필살기는 나가!') : ''}
              </p>
            </div>
          </div>,
          document.body
        )}
        {phase === 'chance' && chanceMove && (counterUi || chanceKind === 'ring') && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[45] flex items-center justify-center px-4 pointer-events-none">
          <button
            onClick={pressSpecial}
            className={`pointer-events-auto w-full max-w-sm bg-slate-950/85 backdrop-blur-sm border-2 rounded-3xl py-4 select-none shadow-2xl ${
              counterUi ? 'border-rose-500 shadow-[0_0_40px_rgba(244,63,94,0.6)]' : 'border-amber-400/70'
            }`}
          >
            {chanceNote && (
              <p className={`text-base font-black animate-pop ${counterUi ? 'text-rose-300 text-lg' : 'text-amber-300'}`}>{chanceNote}</p>
            )}
            <p className={`text-sm font-bold ${chanceMove.textColor}`}>
              {chanceMove.emoji} {chanceMove.name}
              <span className="ml-1 text-[0.6875rem] text-slate-400">
                ({chanceMove.kind === 'attack' ? '공격' : '수비'})
              </span>
            </p>

            <div className="relative h-36 my-1">
              {/* 목표 모양 — 여기에 겹칠 때 눌러야 퍼펙트. 모양(원·세모·네모)과 자리(왼·가운데·오른쪽)는 기회마다 무작위.
                  자리만 바뀌고 누르는 곳은 그대로 버튼 전체라, 아이가 모양을 못 맞혀 눌러도 판정은 시간으로만 한다. */}
              <span
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24"
                style={{ left: `${chanceLook.x}%` }}
              >
                <TimingShapeSvg shape={chanceLook.shape} className={`absolute inset-0 animate-timing-target ${counterUi ? 'text-rose-400' : 'text-amber-300'}`} fill={counterUi ? 'rgba(244,63,94,0.15)' : 'rgba(251,191,36,0.1)'} />
                {!timing && (
                  <span className="absolute inset-0 flex items-center justify-center text-2xl">{chanceMove.emoji}</span>
                )}
              </span>

              {/* 줄어드는 모양 — CSS가 60fps로 그립니다 */}
              {!timing && (
                <span
                  key={chanceId}
                  className={`absolute top-1/2 w-24 h-24 animate-timing-ring ${counterUi ? 'text-rose-300' : 'text-white'}`}
                  style={{ left: `${chanceLook.x}%`, animationDuration: `${counterUi ? CHANCE_MS / COUNTER_SPEED : CHANCE_MS}ms` }}
                >
                  <TimingShapeSvg shape={chanceLook.shape} className="absolute inset-0" />
                </span>
              )}

              {/* 판정 결과 */}
              {timing && (
                <div className="absolute left-1/2 top-1/2 animate-judge-pop drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  <FxText
                    art={TIMING_ART[timing.key]}
                    text={`${timing.emoji} ${timing.label}`}
                    height={130}
                    textClassName={
                      // "😣 타이밍을 맞춰야해 ㅠ" 는 길어서 폰에서 두 줄로 (10/4 Jin 문구)
                      timing.key === 'ok'
                        ? `block w-[80vw] max-w-sm text-center text-[2rem] leading-tight font-black break-keep ${timing.textColor}`
                        : `text-4xl font-black whitespace-nowrap ${timing.textColor}`
                    }
                  />
                </div>
              )}

            </div>

            <p className="text-xs font-bold text-slate-200">
              {counterUi
                ? timing
                  ? timing.key === 'perfect'
                    ? '🔄 되받아치기 성공!! 그대로 돌려줘!'
                    : '퍼펙트만 되받아칠 수 있어'
                  : `⚡ 엄청 빨라! 빨간 ${TIMING_SHAPE_WORD[chanceLook.shape]}가 겹칠 때 눌러!`
                : timing
                ? timing.scoreMultiplier > 1
                  ? `위력 +${Math.round((timing.scoreMultiplier - 1) * 100)}%!`
                  : '타이밍은 놓쳤지만 필살기는 나가!'
                : `${TIMING_SHAPE_WORD[chanceLook.shape]}가 딱 겹칠 때 눌러!`}
            </p>
          </button>
          </div>,
          document.body
        )}

        {phase === 'round' && (
          <p className="text-center text-sm text-slate-400 mt-1">서로 살펴보는 중...</p>
        )}
        {phase === 'final' && !specialFx && (
          <p className="text-center text-sm text-slate-400 mt-1">마지막 공격!</p>
        )}

        {phase === 'done' && battle && (
          <div className="flex flex-col gap-3 bg-slate-800 rounded-2xl p-4 text-center animate-pop mt-2">
            {(battle.a.crit || battle.b.crit) && (
              <p className="text-2xl font-black text-amber-400">💥 크리티컬!</p>
            )}
            {bossRef.current && (
              <p className="text-base font-black text-rose-300">
                {battle.winner === 'A' ? '👹 중간보스를 쓰러뜨렸어!!' : '👹 중간보스가 너무 셌어… 그래도 경험치는 받았어!'}
              </p>
            )}
            <p className="text-lg font-bold">
              {battle.winner === 'A'
                ? `🎉 내 ${C} 생존 성공!`
                : battle.winner === 'B'
                  ? `💀 내 ${C}이 버티지 못했어…`
                  : '🤝 무승부'}
            </p>
            {/* ⚔️ 연습이 끝났는데 랭킹 도전이 남았으면 반짝이는 큰 버튼 (10/3 밤 Jin: "본게임으로 가는 버튼을 찾기 힘들어") */}
            {practiceRef.current && !ladder && player && playStatus(player, now).canLadder && opponents.length > 0 && (
              <button
                // ⏩ 이번 게임 랭킹 도전을 이미 끝낸 2만원 이상 아이는 다음 게임 화면으로 (레벨업·새 곤충 고르기)
                onClick={() => (playStatus(player, now).ladderPending ? startLadder() : router.push('/next-game'))}
                disabled={starting}
                className="btn-sparkle relative overflow-hidden rounded-2xl py-5 text-2xl font-black text-slate-900 disabled:opacity-60"
              >
                ⚔️ 이제 진짜 배틀시작 !
              </button>
            )}
            {/* 🏆 랭커를 이겼으면 그 자리를 차지 (10/4 Jin A안) */}
            {tookRank && battle.winner === 'A' && (
              <p className="rounded-2xl bg-amber-400/20 border-2 border-amber-300 px-3 py-2 text-xl font-black text-amber-200" style={{ wordBreak: 'keep-all' }}>
                👑 {tookRank}위 자리를 차지했어!
              </p>
            )}
            <p className="text-sm text-emerald-400">
              +{xpGained} XP{practiceRef.current ? ' (연습 50%)' : ''}{leveledUp ? ' · 🆙 레벨업!' : ''}
            </p>
            {/* 🧠 퀴즈를 맞힌 만큼 랭킹 점수가 더 붙었어 (12/4 Jin) */}
            {quizBonus && !practiceRef.current && opponent?.id !== BOSS_ID && (
              <p className="rounded-xl bg-violet-500/20 border border-violet-300/60 px-3 py-1.5 text-sm font-black text-violet-200" style={{ wordBreak: 'keep-all' }}>
                {ladder?.kid ? '🐣 어린이 응원 보너스!' : `🎓 퀴즈 ${quizBonus.right}개 맞힌 보너스!`} 랭킹 점수 +{Math.round(QUIZ_SCORE_BONUS * 100 * quizBonus.right)}% (+{quizBonus.points}점)
              </p>
            )}
            {practiceRef.current && (
              <p className="text-xs text-sky-300" style={{ wordBreak: 'keep-all' }}>🎯 연습 게임은 랭킹 점수는 안 남고, 경험치는 본게임의 절반이야!</p>
            )}
            {usedSpecial && timing && myMove && (
              <p className={`text-xs ${timing.textColor}`}>
                {timing.key === 'ok' ? `💥 ${myMove.name}` : `${timing.emoji} ${timing.label} ${myMove.name}`}
                {timing.scoreMultiplier > 1
                  ? ` · 위력 +${Math.round((timing.scoreMultiplier - 1) * 100)}%`
                  : ' · 타이밍을 맞추면 더 세져!'}
              </p>
            )}
            {!usedSpecial && myMove && (
              <p className="text-xs text-amber-300">
                이번엔 필살기({myMove.name})를 못 썼어. 다음엔 화면이 뜨면 꼭 눌러봐!
              </p>
            )}
            {/* 랭킹 도전 중이면 다음 상대를, 끝났으면 성적표를 보여줍니다. */}
            {ladder && (
              <div className="bg-slate-900 rounded-xl px-3 py-3 flex flex-col gap-2">
                <ol className="flex flex-col gap-1 text-sm">
                  {ladder.log.map((item, i) => (
                    <li key={i} className="flex justify-between">
                      <span className="text-slate-300">
                        {oppMedal(item)} {item.nickname}
                      </span>
                      <span className={item.won ? 'text-emerald-400' : 'text-rose-400'}>
                        {item.won ? '승리' : '패배'}
                      </span>
                    </li>
                  ))}
                </ol>

                {finalQuizPending(ladder) ? (
                  <p className="text-xl font-black text-orange-300 mt-1" style={{ wordBreak: 'keep-all' }}>
                    🔥 {LADDER_BATTLES}판 끝! 마지막 퀴즈를 맞추면 한 판 더!
                  </p>
                ) : ladderFinished(ladder) ? (
                  <p className="text-sm font-bold text-amber-300 mt-1">
                    {ladder.extraRound
                      ? `🎁 보너스 한 판까지 끝! 총 ${ladderLimit(ladder)}판 다 했어`
                      : ladder.index >= ladder.targets.length
                      ? '👑 전부 이겼다! 최고 기록이야'
                      : `🏁 도전 끝! ${LADDER_BATTLES}판 다 했어`}
                  </p>
                ) : (
                  <>
                  <p className="text-xl font-black text-amber-300 mt-1">
                    🎯 남은 판: {ladderLimit(ladder) - ladder.used}판! <span className="text-sm text-slate-400">(총 {ladderLimit(ladder)}판)</span>
                  </p>
                  <p className="text-sm text-slate-300">
                    {bossRef.current
                      ? `랭킹 도전 계속! 다음 상대는 ${oppMedal(ladder.targets[ladder.index])} ${ladder.targets[ladder.index].nickname}`
                      : battle.winner === 'A'
                      ? `다음 상대는 ${oppMedal(ladder.targets[ladder.index])} ${ladder.targets[ladder.index].nickname}!`
                      : `한 번 더! ${oppMedal(ladder.targets[ladder.index])} ${ladder.targets[ladder.index].nickname}에게 다시 도전`}
                  </p>
                  </>
                )}
              </div>
            )}

            {/* ⏩ 2만원 이상: 3판이 끝났고 게임이 남았으면 바로 다음 게임 (10/4 Jin "연달아 다 할 수 있게") */}
            {ladder && ladderOver(ladder) && !bossDue && !practiceRef.current && player &&
              tierForPlayer(player).continuous && playStatus(player, now).canStartNew && (
              <button
                onClick={() => router.push('/next-game')}
                className="btn-sparkle relative overflow-hidden rounded-2xl py-5 text-2xl font-black text-slate-900"
                style={{ wordBreak: 'keep-all' }}
              >
                ⏩ 다음 게임 바로 시작!
                <span className="block text-sm font-bold">
                  {Number.isFinite(playStatus(player, now).left) ? `남은 ${playStatus(player, now).left * LADDER_BATTLES}판 · 기다림 없이 연달아!` : '무제한 · 기다림 없이 연달아!'}
                </span>
              </button>
            )}
            {/* 🎯 랭킹 도전 3판이 끝나면 연습 1판을 눈에 띄게 (10/3 Jin: "3만원 이상도 연습 1판, 자기가 고르는 곤충이랑")
                연습은 모든 참가권에 게임마다 1판씩 있다. 전에는 준비 화면 아래 접힌 글자라 다들 몰랐다. */}
            {ladder && ladderOver(ladder) && !bossDue && player && playStatus(player, now).canPractice && (
              <button
                onClick={() => {
                  backToSetup();
                  setShowPicker(true);
                  window.setTimeout(() => document.getElementById('practice-picker')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
                }}
                className="bg-pink-400 text-slate-900 font-black py-3.5 rounded-xl"
                style={{ wordBreak: 'keep-all' }}
              >
                🎯 연습 1판 더!
                <span className="block text-sm font-bold">경험치 50% · 다음에 만나면 승률 +10%</span>
              </button>
            )}
            <div className="flex gap-2">
              {bossDue && ladder?.bonus ? (
                <button
                  onClick={() => setBonusOpen(true)}
                  className="flex-1 bg-amber-400 text-slate-900 font-black py-3 rounded-xl animate-pulse"
                >
                  ✨ 뭔가 반짝인다…
                </button>
              ) : bossDue ? (
                <button
                  onClick={() => setBossAlert(true)}
                  className="flex-1 bg-rose-500 text-white font-black py-3 rounded-xl animate-pulse"
                >
                  ⚠️ 뭔가 다가온다…
                </button>
              ) : ladder && finalQuizPending(ladder) && !practiceRef.current ? (
                <button
                  onClick={askFinalQuiz}
                  className="flex-1 btn-sparkle relative overflow-hidden text-slate-900 font-black py-3 rounded-xl"
                  style={{ wordBreak: 'keep-all' }}
                >
                  🔥 마지막 퀴즈 도전!
                </button>
              ) : ladder && !ladderFinished(ladder) ? (
                <button
                  onClick={nextLadderBattle}
                  disabled={starting}
                  className="flex-1 bg-emerald-500 disabled:opacity-50 text-slate-900 font-bold py-3 rounded-xl"
                >
                  {bossRef.current ? '⬆️ 랭킹 도전 계속' : battle.winner === 'A' ? '⬆️ 다음 도전' : '🔁 다시 도전'}
                </button>
              ) : (
                <button
                  onClick={backToSetup}
                  className="flex-1 bg-sky-500 text-slate-900 font-bold py-3 rounded-xl"
                >
                  {ladder ? '처음으로' : '돌아가기'}
                </button>
              )}
              <button
                onClick={() => router.push('/ranking')}
                className="flex-1 bg-amber-400 text-slate-900 font-bold py-3 rounded-xl"
              >
                🏆 랭킹
              </button>
            </div>
            {/* 🏁 게임(랭킹 도전 3판 · 연습)이 끝나면 내 카드 · 승리 팁도 (10/4 Jin) */}
            {(ladder ? ladderOver(ladder) && !bossDue : true) && (
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => router.push('/card')} className="bg-slate-700 font-bold py-3 rounded-xl">
                  🃏 내 카드
                </button>
                <button onClick={() => router.push('/tips')} className="bg-sky-400 text-slate-900 font-black py-3 rounded-xl">
                  💡 승리 팁
                </button>
              </div>
            )}
          </div>
        )}

        {/* 🎁 보너스 스테이지 (lib/bonus-stage.ts) */}
        {bonusOpen && <BonusStage onClaim={claimBonus} onClose={() => setBonusOpen(false)} />}

        {/* 🧠 퀴즈 (12/4 Jin) */}
        {quizAsk && <QuizPopup key={quizAsk.q.id + quizAsk.stage} question={quizAsk.q} stage={quizAsk.stage} intro={quizAsk.intro} onDone={onQuizDone} />}

        {/* 🎯 연습했던 상대를 만났을 때 (10/4 Jin) — 누르는 것을 막지 않게 pointer-events 없음 */}
        {practiceToast && phase !== 'done' && typeof document !== 'undefined' &&
          createPortal(
            <div className="pointer-events-none fixed inset-x-0 top-[18%] z-[85] flex justify-center px-5">
              <div
                className="boss-alert w-full max-w-sm rounded-3xl border-4 border-pink-300 bg-slate-950/95 px-5 py-4 text-center shadow-[0_0_40px_rgba(244,114,182,0.6)]"
                style={{ wordBreak: 'keep-all' }}
              >
                <p className="text-2xl font-black text-pink-300">어! 같이 연습했던 {C}이야!!</p>
                <p className="mt-1 text-xl font-black text-white">잘 싸울 수 있어! 💪</p>
                <p className="mt-1 text-sm font-bold text-pink-200">🎯 공격 패턴을 읽었어 → 승리 확률 +10%</p>
              </div>
            </div>,
            document.body
          )}

        {/* ✨ 이제 더 강해졌어! — 레벨 테두리 달성 (보너스 상자 화면이 닫힌 뒤에) */}
        {frameUp && !bonusOpen && myInsect && (
          <FrameUpPopup
            tier={frameUp.tier}
            level={frameUp.level}
            name={myInsect.nickname || `내 ${C}`}
            image={insectImageSrc(myInsect)}
            onClose={() => setFrameUp(null)}
          />
        )}

        {/* 😢 졌을 때 "레벨업이 필요해..ㅠ" (10/4 Jin) */}
        {losePopup && phase === 'done' && !bossDue && !quizAsk && <LoseLevelPopup upsell={levelUpUpsell(player)} onClose={() => setLosePopup(false)} />}

        {/* 👹 중간보스 경고 (lib/bots.ts) */}
        {bossAlert && bossDue && !ladder?.bonus && myInsect && typeof document !== 'undefined' &&
          createPortal(
            <div className="fixed inset-0 z-[80] flex items-center justify-center px-6 bg-black/85">
              <div className="boss-alert w-full max-w-sm max-h-[92vh] overflow-y-auto rounded-3xl border-4 border-rose-500 bg-slate-950 p-5 text-center flex flex-col gap-3 shadow-[0_0_60px_rgba(244,63,94,0.6)]">
                <p className="text-2xl font-black text-rose-400 animate-pulse">⚠️ 경고! ⚠️</p>
                <p className="text-xl font-black" style={{ wordBreak: 'keep-all' }}>중간보스가 나타났다!!</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/bots/boss.jpg" alt="중간보스" className="w-full max-h-[36vh] aspect-square object-cover rounded-2xl border-2 border-rose-400" />
                <p className="text-lg font-black text-rose-300">👹 합체{C} 키메라 · LV.{myInsect.level}</p>
                <p className="text-sm text-slate-300" style={{ wordBreak: 'keep-all' }}>
                  {/* 11/20 인천: 4줄 → 2줄 */}
                  조금 더 센 보스야! 판 수는 안 줄고, 이기든 지든 경험치를 받아!
                </p>
                <button
                  onClick={fightBoss}
                  disabled={starting}
                  className="bg-rose-500 disabled:opacity-50 text-white font-black py-4 rounded-2xl text-lg"
                >
                  ⚔️ 맞서 싸우기!
                </button>
              </div>
            </div>,
            document.body
          )}
      </main>
    );
  }

  // ─── 준비 화면 (환경 고르기 + 상대 고르기) ───
  const filtered = opponents.filter((o) =>
    search.trim() ? o.nickname.toLowerCase().includes(search.trim().toLowerCase()) : true
  );
  const picked = opponents.find((o) => o.id === pickedId) ?? null;
  // 도전 순서대로(3위 → 2위 → 1위) 미리 보여줍니다.
  const ladderTargets = plannedTargets;
  const status = player ? playStatus(player, now) : null;
  // 🛟 중간에 나갔다 온 랭킹 도전 (남은 판이 있으면 이어서)
  const resume = ladderToResume(player);
  const resumeLeft = resume ? Math.max(0, ladderLimit(resume) - resume.used) : 0;

  return (
    <main className="max-w-md mx-auto min-h-screen flex flex-col gap-6 px-6 py-10">
      {/* 🧠 랭킹 도전을 누르자마자 뜨는 시작 퀴즈 · 이어하기의 마지막 퀴즈는 이 화면 위에 뜬다 */}
      {quizAsk && <QuizPopup key={quizAsk.q.id + quizAsk.stage} question={quizAsk.q} stage={quizAsk.stage} intro={quizAsk.intro} onDone={onQuizDone} />}
      <h1 className="text-2xl font-bold text-center"><BrandMark size={32} className="mr-2 -mt-1" />G7BB 배틀</h1>

      {/* 뱃지 버프 (2026-10-01 Jin) — 몇 개 모았고 지금 어떤 버프를 받는지 */}
      {badgeCount !== null && (
        <button
          onClick={() => router.push('/badges/guide?from=/battle')}
          className="-mt-3 bg-slate-800 rounded-2xl px-4 py-3 text-center"
          style={{ wordBreak: 'keep-all' }}
        >
          {/* 11/20 인천: 한 줄로 (10개 전엔 "10개부터 세져", 그 뒤엔 버프 칩) */}
          <p className="text-sm">
            🏅 내 뱃지 <b className="text-amber-300 text-lg">{badgeCount}</b>개
            {badgeCount < 10 && <span className="text-slate-300"> · 10개부터 배틀이 세져!</span>}
            <span className="ml-1 text-sky-300">📖</span>
          </p>
          {badgeCount >= 10 && <PerkChips count={badgeCount} />}
        </button>
      )}
      {player && hasFriendBuff(player) && (
        <p className="-mt-3 text-center text-sm font-bold text-pink-300">👨‍👩‍👧 친구 버프! 경험치 +10%</p>
      )}

      {/* ⏩ 2만원 이상: 이번 게임 3판을 다 했으면 다음 게임으로 (레벨업·새 곤충 고르기) — 10/4 Jin "연달아" */}
      {player && canContinueNow(player, now) && (
        <button
          type="button"
          onClick={() => router.push('/next-game')}
          className="btn-sparkle relative overflow-hidden rounded-2xl py-4 text-xl font-black text-slate-900"
          style={{ wordBreak: 'keep-all' }}
        >
          ⏩ 다음 게임 바로 시작! <span className="block text-sm font-bold">레벨업 받고 바로 랭킹 도전</span>
        </button>
      )}

      {/* 🆙 레벨업이 중요해! (10/4 Jin: "처음 시작할 때 몇 번 보여줘") — 누르면 설명 팝업 다시 */}
      <button
        type="button"
        onClick={() => setLevelIntro(true)}
        className="-mt-2 rounded-2xl border-2 border-amber-300/70 bg-amber-400/15 px-4 py-3 text-center"
        style={{ wordBreak: 'keep-all' }}
      >
        <p className="text-base font-black text-amber-200">🆙 레벨이 높아져야 랭커들을 이길 수 있어!!</p>
        <p className="text-sm font-black text-emerald-300">🎓 퀴즈와 ⚔️ 배틀을 이겨보자!! 👉</p>
      </button>
      {levelIntro && player && (
        <LevelUpIntroPopup
          upsell={levelUpUpsell(player)}
          onClose={() => {
            markLevelTipSeen(player.id);
            setLevelIntro(false);
          }}
        />
      )}

      {/* 곤충 이름 + 레벨 + XP 숫자 (Jin 10/1) */}
      <div className="bg-slate-800 rounded-2xl px-4 py-3 flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-black truncate">
            {/* 10/2 Jin: "내 곤충" 대신 곤충 이름 (안 지었으면 아이 닉네임이 곤충 이름으로 저장돼 있다) */}
            {myInsect.nickname || player?.display_name || `내 ${C}`}{' '}
            <span className="text-emerald-300">Lv.{myInsect.level}</span>
          </span>
          <span className="shrink-0 text-xs text-slate-400">배틀 {myInsect.battle_count}회</span>
        </div>
        {(() => {
          const x = xpDisplay(myInsect.level, myInsect.xp);
          return (
            <div>
              <div className="flex justify-between text-xs font-bold">
                <span className="text-amber-300">XP {x.have} / {x.need}</span>
                <span className="text-slate-400">다음 레벨까지 {x.left} XP</span>
              </div>
              <div className="mt-1 h-2.5 rounded-full bg-slate-900 overflow-hidden">
                <div className="h-full bg-amber-400 rounded-full" style={{ width: `${Math.round(levelProgress(myInsect.level, myInsect.xp) * 100)}%` }} />
              </div>
            </div>
          );
        })()}
      </div>

      {status && <PlayStatusCard status={status} />}

      {/* 내 필살기 안내 — 배틀 중에 버튼이 뜬다는 것을 미리 알려줘야 놓치지 않습니다. */}
      {myMove && (
        // Jin 10/1: 2배 이상 크게
        <div className="bg-slate-800 rounded-2xl px-5 py-5 border-2 border-amber-400/60" style={{ wordBreak: 'keep-all' }}>
          <p className="text-sm font-bold text-amber-300/90">⚡ 내 필살기</p>
          <p className={`mt-1 text-3xl font-black leading-tight ${myMove.textColor}`}>
            {myMove.emoji} {myMove.name}
          </p>
          <p className="text-base text-slate-200 mt-2">
            {myMove.description} <span className="text-slate-400">({myMove.kind === 'attack' ? '공격형' : '수비형'})</span>
          </p>
          {/* 11/20: 모양이 동그라미·세모·네모 무작위라 "동그라미" 설명이 틀려서 고침 + 한 줄로 */}
          <p className="text-sm text-amber-200/90 mt-3 leading-relaxed">
            {kidMode ? '⚡ 버튼이 나오면 마구마구 눌러!' : '⚡ 필살기 미니게임이 판마다 바뀌어!'}
            {myMove.kind === 'defense' && ' (수비형은 상대가 공격할 때 떠!)'}
          </p>
          {/* 🎮 11/28 Jin: 고리 · 리듬 · 수액 — 무엇이 나올지 미리 알려준다 */}
          <p className="text-xs text-slate-200 mt-1 leading-relaxed">
            {!kidMode && <>⏱ <b>모양이 딱 겹칠 때</b> 누르기 · 🎵 <b>음표가 선에 닿을 때</b> 누르기 · </>}{eggGame ? <>🥚 <b>공룡 알 마구 연타</b></> : <>🍯 <b>수액 마구 연타</b></>}
          </p>
        </div>
      )}

      {/* 배틀 환경 고르기는 없앴습니다 (2026-09-30). 이제는 곤충의 **출신지**가 상성을 정합니다.
          같은 이름(운석충돌 등)이 "환경"과 "출신지" 두 뜻으로 쓰이면 헷갈립니다. */}
      <OriginInfo origin={myInsect.origin} />

      {/* 기본 방식: 랭킹 3위 → 2위 → 1위 사다리 */}
      <div className="bg-slate-800 rounded-2xl p-4 flex flex-col gap-3 border border-emerald-500/40">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-emerald-300">🏆 랭킹 도전</p>
            {player && (
              <ModeToggle
                mode={playModeOf(player)}
                onChange={(m) => {
                  // 화면은 바로, 저장은 뒤에서. 이미 시작한 게임의 퀴즈 흐름은 그대로 두고 미니게임만 바뀐다.
                  const next = { ...player, survey: { ...((player.survey as any) ?? {}), playMode: m } } as typeof player;
                  playerRef.current = next;
                  setPlayer(next);
                  void savePlayMode(player.id, m);
                }}
              />
            )}
          </div>
          <p className="mt-1 text-xl font-black text-amber-300" style={{ wordBreak: 'keep-all' }}>
            {resume && finalQuizPending(resume)
              ? '🔥 마지막 퀴즈가 남았어! 맞추면 한 판 더!'
              : resume
                ? `🔁 이어서 하자! 남은 판: ${resumeLeft}판`
                : kidMode
                  ? `⚔️ 이번 게임은 ${LADDER_BATTLES}판!`
                  : `⚔️ 이번 게임은 ${LADDER_BATTLES}판 + 퀴즈를 맞추면 한 판 더!`}
          </p>
          <p className="text-sm text-amber-200 mt-1" style={{ wordBreak: 'keep-all' }}>
            {myBestRank === 1
              ? '👑 지금 1위는 너야! 🪞 또 다른 나와 싸우고, 이기면 🚀 황금 우주인 보스! (경험치 1.5배)'
              : myBestRank === 2 || myBestRank === 3
                ? `🏆 지금 너는 ${myBestRank}위! 위 순위부터 도전해. 1위까지 이기면 🚀 황금 우주인 보스! (경험치 1.5배)`
                : '3위 → 2위 → 1위! 이기면 그 순위를 차지해!'}
          </p>
        </div>

        {listLoading ? (
          <p className="text-sm text-slate-400">순위 불러오는 중...</p>
        ) : ladderTargets.length === 0 ? (
          <p className="text-sm text-slate-400">
            아직 상대할 다른 {C}이 없어. 친구가 {C}을 만들면 도전할 수 있어!
          </p>
        ) : (
          <>
            <ol className="flex flex-col gap-1.5">
              {ladderTargets.map((o, i) => (
                <li key={o.id} className="flex items-center gap-2 text-sm">
                  <span className="text-slate-500 w-4 text-xs">{i + 1}</span>
                  <span className="w-7 text-center">{oppMedal(o)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate font-semibold">{o.nickname}</span>
                    {practicedWith(player, o.id) && <span className="block text-pink-300 text-xs font-bold">🎯 연습함 · 승률 +10%</span>}
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">Lv.{o.level}</span>
                  <span className="text-xs text-emerald-400 shrink-0 w-14 text-right">
                    {o.bot ? '연습' : o.special ? 'XP×1.5' : o.bestScore > 0 ? `${o.bestScore}점` : '기록없음'}
                  </span>
                </li>
              ))}
            </ol>
            {ladderTargets.some((o) => o.bot) && (
              <p className="text-xs text-sky-300" style={{ wordBreak: 'keep-all' }}>
                🤖 = 연습 {C}이야. 아직 친구 {C}이 적어서 대신 나왔어!
              </p>
            )}

            <button
              onClick={startLadder}
              disabled={starting || !status?.canLadder}
              className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-900 font-bold py-4 rounded-2xl text-lg"
            >
              {starting
                ? '상대를 데려오는 중...'
                : resume
                  ? `⚔️ 랭킹 도전 이어하기! (남은 판 ${resumeLeft}판)`
                  : `⚔️ ${oppMedal(ladderTargets[0])} ${ladderTargets[0].nickname}부터 도전!`}
            </button>
            {status && !status.canLadder && (
              <p className="text-xs text-amber-300 text-center" style={{ wordBreak: 'keep-all' }}>
                {blockedMessage(status)}
              </p>
            )}
            {/* 🏁 게임을 다 했으면 카드·랭킹·승리 팁으로 바로 (10/4 Jin 사진: "버튼이 있었으면 좋겠어") */}
            {status && !status.canLadder && !resume && <GameEndLinks player={player} onGo={(p) => router.push(p)} />}
          </>
        )}
      </div>

      {/* 랭커와 연습 게임 — 게임당 1판, 랭킹 점수는 안 남고 경험치는 본게임의 50% (10/1 Jin → 10/4 경험치 50%).
          예전에는 횟수 제한 없는 "친구랑 붙기"였는데, 그대로 두면 게임 횟수 제한을 피해 가는 구멍이 됩니다. */}
      {!showPicker ? (
        <button
          onClick={() => setShowPicker(true)}
          className="bg-pink-400 text-slate-900 font-black py-3.5 rounded-xl"
          style={{ wordBreak: 'keep-all' }}
        >
          🎯 연습 1판 <span className="block text-sm font-bold">경험치 50% · 다음에 만나면 승률 +10%</span>
        </button>
      ) : (
      <div id="practice-picker">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm text-slate-400" style={{ wordBreak: 'keep-all' }}>
            누구랑 연습할까? (랭킹 순 · 랭킹 점수 안 남음 · 경험치 50%)
            <b className="block text-pink-300">👀 연습하면 그 상대의 공격 패턴을 읽게 돼서, 다음에 만나면 승리 확률 +10%!</b>
          </p>
          <button
            onClick={() => {
              const pool = filtered.length > 0 ? filtered : opponents;
              if (pool.length === 0) return;
              const idx = Math.floor(Math.random() * pool.length);
              setPickedId(pool[idx].id);
              if (pool === filtered) setListPage(Math.floor(idx / PRACTICE_PAGE)); // 고른 상대가 있는 쪽으로
            }}
            className="text-xs bg-slate-800 px-3 py-1.5 rounded-full font-semibold"
          >
            🎲 아무나
          </button>
        </div>
        {myBestRank === 1 && opponents.some((o) => !o.bot) && <p className="-mt-1 mb-2 text-xs font-bold text-amber-300">👑 1위는 너라서 목록에 없어!</p>}

        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setListPage(0);
          }}
          placeholder="친구 이름으로 찾기"
          className="w-full bg-slate-800 rounded-xl px-4 py-3 text-sm mb-2"
        />

        {listLoading ? (
          <p className="text-center text-slate-400 py-6">상대를 불러오는 중...</p>
        ) : filtered.length === 0 ? (
          <p className="text-center text-slate-400 py-6 text-sm">
            {opponents.length === 0
              ? `아직 상대할 다른 ${C}이 없어. 친구가 ${C}을 만들면 여기에 나타나!`
              : '그 이름을 가진 친구를 못 찾았어.'}
          </p>
        ) : (
          <>
            <ol className="flex flex-col gap-2">
              {filtered.slice(listPage * PRACTICE_PAGE, (listPage + 1) * PRACTICE_PAGE).map((o, i) => {
                const move = baseMoveFor(o.species);
                return (
                  <li key={o.id}>
                    <button
                      onClick={() => setPickedId(o.id)}
                      className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-left border-2 ${
                        pickedId === o.id
                          ? 'bg-sky-500/20 border-sky-500'
                          : 'bg-slate-800 border-transparent'
                      }`}
                    >
                      <span className="w-8 shrink-0 text-center font-bold text-amber-400">
                        {oppMedal(o)}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold truncate">{o.nickname}</span>
                        <span className="block text-xs text-slate-400 truncate">
                          Lv.{o.level} · {o.species || C} · {move.emoji}
                          {move.name}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-bold text-emerald-400">
                        {o.bot ? '연습' : o.bestScore > 0 ? `${o.bestScore}점` : '기록없음'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {filtered.length > PRACTICE_PAGE && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {Array.from({ length: Math.ceil(filtered.length / PRACTICE_PAGE) }, (_, n) => (
                  <button
                    key={n}
                    onClick={() => setListPage(n)}
                    className={`min-w-[2.75rem] rounded-xl px-3 py-2 text-sm font-black ${
                      listPage === n ? 'bg-sky-500 text-slate-900' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {n + 1}
                  </button>
                ))}
              </div>
            )}
            {filtered.length > PRACTICE_PAGE && (
              <p className="mt-1 text-center text-xs text-slate-500">
                {listPage * PRACTICE_PAGE + 1}~{Math.min(filtered.length, (listPage + 1) * PRACTICE_PAGE)}위 · 숫자를 누르면 다음 쪽
              </p>
            )}
          </>
        )}

        {/* 고르면 시작 버튼이 화면 아래에 붙어 있어 바로 누를 수 있다 */}
        <button
          onClick={() => picked && startPractice(picked)}
          disabled={!picked || starting || !status?.canPractice}
          className="sticky bottom-3 z-10 w-[calc(100%-3.75rem)] mt-3 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-900 font-bold py-4 rounded-2xl text-lg shadow-[0_-6px_20px_rgba(2,6,23,0.9)]"
        >
          {starting
            ? '상대를 데려오는 중...'
            : picked
              ? `🎯 ${picked.nickname}와(과) 연습 게임!`
              : '상대를 골라줘'}
        </button>
        {status && !status.canPractice && (
          <p className="mt-2 text-xs text-amber-300 text-center" style={{ wordBreak: 'keep-all' }}>
            이번 게임의 연습은 이미 했어. {blockedMessage(status)}
          </p>
        )}
      </div>
      )}

      {error && <p className="text-red-400 text-sm text-center">{error}</p>}
    </main>
  );
}

/** 1~3위는 메달로, 그 아래는 숫자로 보여줍니다. */
// ⏱ 필살기 타이밍 표시 모양·자리 (10/4 Jin). 줄어드는 모양과 목표 모양이 **같은 상자(96px) 가운데를 기준으로** 커지고 줄어서
//    2초(scale 1)에 딱 겹친다 — 원이든 세모든 네모든 퍼펙트 순간은 그대로.
type TimingShape = 'circle' | 'triangle' | 'square';
const TIMING_SHAPES: TimingShape[] = ['circle', 'triangle', 'square'];
/** 가로 자리(%): 왼쪽·가운데·오른쪽. 버튼 폭 안에서 큰 모양(1.8배)이 화면 밖으로 너무 안 나가게 22·78 */
const TIMING_SPOTS = [22, 50, 78];
const TIMING_SHAPE_WORD: Record<TimingShape, string> = { circle: '동그라미', triangle: '세모', square: '네모' };

function TimingShapeSvg({ shape, className = '', fill = 'none' }: { shape: TimingShape; className?: string; fill?: string }) {
  const common = { fill, stroke: 'currentColor', strokeWidth: 4, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden overflow="visible">
      {shape === 'circle' && <circle cx="48" cy="48" r="46" {...common} />}
      {shape === 'square' && <rect x="6" y="6" width="84" height="84" rx="6" {...common} />}
      {shape === 'triangle' && <polygon points="48,4 93,86 3,86" {...common} />}
    </svg>
  );
}

function rankMedal(rank: number): string {
  return rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : `${rank}위`;
}

/** 🤖 연습 곤충은 순위 대신 로봇 표시 */
function oppMedal(o: { rank: number; bot?: boolean; special?: 'mirror' | 'golden' }): string {
  if (o.special === 'mirror') return '🪞';
  if (o.special === 'golden') return '🚀';
  return o.bot ? '🤖' : rankMedal(o.rank);
}

function clampBar(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

interface FighterProps {
  insect: Insect;
  /** 그 아이의 몇 번째 곤충인지. 카드 등급 테두리를 입히는 데 씁니다. */
  visit: number;
  label: string;
  side: 'A' | 'B';
  attacking: boolean;
  hit: boolean;
  powered: boolean;
  powerColor: string;
  impact: ImpactFx | null;
  barPercent: number;
  /** 이 곤충의 HP 총량 — 바와 깎인 숫자를 HP 로 보여준다 */
  maxHp: number;
  barColor: string;
  crit: boolean;
}

function Fighter({
  insect,
  visit,
  label,
  side,
  attacking,
  hit,
  powered,
  powerColor,
  impact,
  barPercent,
  maxHp,
  barColor,
  crit,
}: FighterProps) {
  // 🃏 하스스톤처럼 (10/3 밤 Jin): 때리는 카드가 크게 들렸다가 **상대 카드까지** 휙 날아가 부딪히고 돌아온다.
  // 거리는 화면마다 달라서(폰·태블릿) 공격하는 순간 두 카드 사이를 재서 CSS 변수로 넘긴다.
  const lunge = 'animate-hs-attack';
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!attacking || !el) return;
    const other = document.querySelector<HTMLElement>(`[data-fighter="${side === 'A' ? 'B' : 'A'}"]`);
    if (!other) return;
    const a = el.getBoundingClientRect();
    const b = other.getBoundingClientRect();
    // 상대 카드 가운데까지의 70% — 반쯤 겹치게 부딪힌다
    const dist = (b.top + b.height / 2 - (a.top + a.height / 2)) * 0.7;
    el.style.setProperty('--hs-dist', `${Math.round(dist)}px`);
    el.style.setProperty('--hs-back', `${dist > 0 ? -14 : 14}px`);
  }, [attacking, side]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-full">
        {/* 카드와 같은 등급 테두리를 둘러, 금색·홀로그램 곤충이 배틀에서도 티가 납니다.
            ⚠️ 움직임(공격·피격)은 **테두리째** 걸어야 합니다. 그림에만 걸면 곤충만 액자 밖으로
            튀어나가 보입니다. 그래서 애니메이션 클래스를 테두리 쪽에 둡니다. */}
        <div
          ref={cardRef}
          data-fighter={side}
          className={`relative ${attacking ? 'z-40' : 'z-0'} ${
            hit ? 'animate-hit-flash' : attacking ? lunge : powered ? `animate-power-up ${powerColor}` : ''
          }`}
        >
        <TierFrame visit={visit} level={insect.level} width={3} className="h-[32vh] aspect-[4/5] mx-auto">
          {/* 🃏 카드 모양으로 통일 (10/2 Jin: "모든 곤충을 배틀 때 카드 형식으로").
              전에는 그림을 넓은 칸에 맞춰 줄여서(contain) 양옆에 검은 띠가 생기고 곤충마다 크기가 달랐다.
              이제 카드와 같은 4:5 칸을 꽉 채우고(cover), 카드처럼 LV·출신지·이름을 얹는다. */}
          <FighterCardFace insect={insect} visit={visit} label={label} />
        </TierFrame>
        </div>

        {/* 💨 피했다 — 달려든 쪽은 움직이고, 맞는 쪽엔 MISS 만 뜬다 */}
        {impact?.miss && (
          <div key={impact.id} className="absolute inset-0 pointer-events-none">
            <span className="absolute left-1/2 top-[30%] -translate-x-1/2 whitespace-nowrap text-4xl font-black text-blue-600 animate-damage-float fx-ink-strong">
              💨 MISS!
            </span>
          </div>
        )}
        {/* 타격 순간 이펙트 */}
        {impact && !impact.miss && (
          <div key={impact.id} className="absolute inset-0 pointer-events-none">
            <span
              className={`absolute left-1/2 top-1/2 w-24 h-24 rounded-full border-4 ${
                impact.crit ? 'border-amber-300' : 'border-white'
              } animate-impact-burst`}
            />
            <span
              className={`absolute left-1/2 top-1/2 h-2 w-3/4 rounded-full ${
                impact.crit ? 'bg-amber-300' : 'bg-white'
              } animate-slash-sweep`}
            />
            {/* 크리티컬은 ⚡ 로 남겨둡니다 — 보통 타격과 확실히 달라 보여야 합니다. */}
            {IMPACT_ART && !impact.crit ? (
              // key 를 때릴 때마다 바꿔서 기울기를 새로 뽑습니다.
              <span
                key={impact.id}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-impact-pop"
              >
                <FxImage art={IMPACT_ART} alt="콰쾅!" height={130} />
              </span>
            ) : (
              <span className="absolute left-1/2 top-1/2 text-7xl animate-impact-pop">
                {impact.crit ? '⚡' : '💥'}
              </span>
            )}
            <span
              className={`absolute left-1/2 top-[30%] text-4xl font-black animate-damage-float drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                impact.amount < 0 ? 'text-emerald-300' : impact.crit ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {/* 깎인 양도 HP 로 (바 % × 총량) */}
              {impact.amount < 0
                ? `+${Math.max(1, Math.round((-impact.amount * maxHp) / 100))}`
                : `-${Math.max(1, Math.round((impact.amount * maxHp) / 100))}`}
            </span>
          </div>
        )}
      </div>

      <div className="w-full">
        <HpBar
          label={`${label}${crit ? ' ⚡크리티컬' : ''}`}
          percent={barPercent}
          max={maxHp}
          color={barColor}
        />
      </div>
    </div>
  );
}

function FighterCardFace({ insect, visit, label }: { insect: Insect; visit: number; label: string }) {
  const tier = tierForVisit(visit, insect.level);
  const env = ENVIRONMENTS.find((e) => e.key === insect.origin || e.label === insect.origin);
  return (
    <div className="relative w-full h-full bg-slate-900" style={{ height: 'calc(32vh - 6px)' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={insectImageSrc(insect)}
        alt={label}
        className={`absolute inset-0 w-full h-full object-cover ${insect.fx === 'golden' ? 'fx-golden' : insect.fx === 'mirror' ? 'fx-mirror' : ''}`}
      />
      {/* 🚀 황금 우주인 — 금색으로 칠하고 유리 헬멧을 씌운다 (그림을 새로 만들지 않고 화면에서만, 11/22) */}
      {insect.fx === 'golden' && (
        <>
          <div className="fx-stars absolute inset-0" aria-hidden />
          <div className="fx-helmet absolute" aria-hidden />
          <span className="absolute right-1.5 top-11 text-2xl drop-shadow" aria-hidden>
            🧑‍🚀
          </span>
        </>
      )}
      {insect.fx === 'mirror' && <div className="fx-mirror-glass absolute inset-0" aria-hidden />}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/85 to-transparent" />
      <div
        className="absolute top-1.5 left-1.5 rounded-md px-2 py-1 font-black text-[0.8125rem] leading-none shadow"
        style={{ background: tier.frame, color: tier.ink }}
      >
        LV.{insect.level ?? 1}
      </div>
      {env && (
        <div
          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full flex items-center justify-center text-base border-2"
          style={{ background: 'rgba(2,6,23,0.72)', borderColor: tier.ink }}
        >
          {env.emoji}
        </div>
      )}
      <div className="absolute left-2 right-2 bottom-1.5">
        <div className="text-base font-black text-white leading-tight truncate drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
          {insect.nickname}
        </div>
        {insect.species && (
          <div className="text-[0.625rem] font-semibold text-slate-300 truncate">{insect.species_label ?? insect.species}</div>
        )}
      </div>
    </div>
  );
}

function HpBar({ label, percent, max, color }: { label: string; percent: number; max: number; color: string }) {
  // 숫자도 바처럼 0.7초에 걸쳐 줄어든다 (바는 CSS transition, 숫자는 여기서)
  const target = Math.max(0, Math.round((percent * max) / 100));
  const shown = useCountTo(target, 700);
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1 text-sm">
        <span>{label}</span>
        <span className="font-bold tabular-nums">
          <span className="text-xs text-slate-400 mr-1">HP</span>
          <span className="text-lg font-black">{shown}</span>
          <span className="text-slate-400"> / {max}</span>
        </span>
      </div>
      <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
        <div
          className={`h-full ${color} transition-all duration-700 ease-out`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

/** 숫자를 목표값까지 부드럽게 바꾼다 (HP 숫자용) */
function useCountTo(target: number, ms: number): number {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const v = Math.round(from + (target - from) * (1 - (1 - t) * (1 - t)));
      fromRef.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** 준비 화면: 내 출신지가 누구에게 강하고 누구에게 약한지 */
function OriginInfo({ origin }: { origin: EnvironmentKey | null | undefined }) {
  const me = envOf(origin);
  if (!origin || !me) return null;
  const effect = ORIGIN_EFFECTS[origin];
  const beats = envOf(effect.beats);
  const loses = envOf(weakTo(origin));
  return (
    // Jin 10/1: 크게
    <div className="bg-slate-800 rounded-2xl px-5 py-4" style={{ wordBreak: 'keep-all' }}>
      <p className="text-sm font-bold text-slate-400">🗺️ 내 출신지</p>
      <p className="mt-1 text-2xl font-black">
        {me.emoji} {me.label}
      </p>
      {beats || loses ? (
        <div className="mt-2 flex flex-col gap-1 text-base font-semibold">
          {beats && (
            <p className="text-emerald-300">
              💪 {beats.emoji} {beats.label} 친구한테 강해!
            </p>
          )}
          {loses && (
            <p className="text-rose-300">
              😣 {loses.emoji} {loses.label} 친구는 조심해!
            </p>
          )}
        </div>
      ) : (
        <p className="mt-2 text-base text-slate-300">누구한테도 강하지도 약하지도 않아. 든든한 선택!</p>
      )}
    </div>
  );
}


/** 게임이 끝났을 때 이번 게임에서 모은 업적을 하나씩 보여주는 화면 */
function BadgeRecap({
  recap,
  onClose,
  onSkip,
  onGuide,
}: {
  recap: { keys: string[]; milestones: BadgeMilestone[]; shown: number };
  onClose: () => void;
  onSkip: () => void;
  onGuide: () => void;
}) {
  const items = [
    ...recap.keys.map((key) => {
      const b = BADGES.find((x) => x.key === key);
      return { id: key, emoji: b?.emoji ?? '🏅', title: b?.name ?? key, sub: '업적 달성!', tone: 'badge' as const };
    }),
    ...recap.milestones.map((m) => ({
      id: `${m.count}-${m.title}`,
      emoji: m.emoji,
      title: `뱃지 ${m.count}개! ${m.title}`,
      sub: m.text,
      tone: m.kind,
    })),
  ];
  const done = recap.shown >= items.length;
  return (
    // 10/2 Jin: "업적 화면이 끝나면 터치해도 안 넘어가" → 다 보여준 뒤에는 **어디를 눌러도** 닫힌다.
    // (업적이 많으면 '좋아!' 버튼이 화면 밖으로 밀려서 못 누르는 일도 있었다 → 안쪽 상자는 스크롤되게)
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center px-5" onClick={done ? onClose : onSkip}>
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-slate-800 rounded-3xl p-5 flex flex-col gap-3 text-center" style={{ wordBreak: 'keep-all' }}>
        <p className="text-xl font-black text-amber-300">🏅 이번 게임에서 모은 업적!</p>
        <div className="flex flex-col gap-2">
          {items.slice(0, recap.shown).map((it) => (
            <div
              key={it.id}
              className={`rounded-2xl px-4 py-3 flex items-center gap-3 text-left animate-pop ${
                it.tone === 'gift' ? 'bg-pink-500/25 ring-2 ring-pink-300' : it.tone === 'buff' ? 'bg-emerald-500/25 ring-2 ring-emerald-300' : 'bg-slate-900'
              }`}
            >
              <span className="text-3xl">{it.emoji}</span>
              <div>
                <p className="font-black text-base">{it.title}</p>
                <p className="text-xs text-slate-300">{it.sub}</p>
              </div>
            </div>
          ))}
        </div>
        {done ? (
          <div className="flex gap-2 mt-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onGuide();
              }}
              className="flex-1 bg-slate-700 font-bold py-3 rounded-xl text-sm"
            >
              📖 강력 설명서
            </button>
            <button onClick={onClose} className="flex-1 bg-emerald-500 text-slate-900 font-black py-3 rounded-xl">
              좋아!
            </button>
          </div>
        ) : null}
        {done ? (
          <p className="text-xs text-slate-400">아무 데나 누르면 다음으로 넘어가</p>
        ) : (
          <p className="text-xs text-slate-400">화면을 누르면 한 번에 다 보여줘</p>
        )}
      </div>
    </div>
  );
}

/** 🏁 게임을 다 했을 때 갈 곳 (10/4 Jin: "내 카드·랭킹을 볼 수 있는 버튼 + 승리 팁 버튼") */
function GameEndLinks({ player, onGo }: { player: Player | null; onGo: (path: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={() => onGo('/tips')}
        className="bg-sky-400 text-slate-900 font-black py-4 rounded-2xl text-lg"
        style={{ wordBreak: 'keep-all' }}
      >
        💡 승리 팁 보기
        <span className="block text-sm font-bold">지금 1~5위는 어떤 {CREATURE}? 어떻게 이겨?</span>
      </button>
      {player && <PlayMoreLinks player={player} onGo={onGo} />}
      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => onGo('/card')} className="bg-slate-700 font-bold py-3 rounded-xl">
          🃏 내 카드
        </button>
        <button onClick={() => onGo('/ranking')} className="bg-amber-400 text-slate-900 font-bold py-3 rounded-xl">
          🏆 랭킹
        </button>
        <button onClick={() => onGo('/badges')} className="bg-slate-700 font-bold py-3 rounded-xl">
          🏅 뱃지
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 참가 금액(등급) — 2026-10-01 Jin 확정
//
// **앱은 아이가 얼마를 냈는지 알 방법이 종이 번호밖에 없다.** 그래서 번호 앞 글자로 구분한다.
//   A-001 → 1.5만원(10/4 전엔 1만원) / B-001 → 2만원(10/3 밤 전엔 3만원) / C-001 → 5만원 / D-001 → 10만원
// 종이를 금액별로 따로 뽑아서, 부스에서 돈을 받고 그 금액의 종이를 건네주면 된다.
// (`/print` 에서 금액을 고르면 그 글자부터 뽑힌다.)
//
// 🔁 **2026-10-01 바뀜 (Jin: "가격마다 종이를 따로 인쇄해야 해? 더 편한 방법은?")**
// 종이는 **한 종류(A, 1.5만원)만** 뽑고, 2만원 이상 낸 아이만 **직원이 `/admin/tier` 에서 올려준다.**
// 올려준 금액은 `players.survey.game.tier` 에 저장되고, 번호 앞 글자보다 **우선한다** (`tierForPlayer`).
// 금액별로 따로 인쇄하는 방법(`/print?tier=B`)도 그대로 남아 있어서 섞어 써도 된다.
//
// 금액·횟수·혜택을 바꾸려면 이 파일만 고치면 된다.
// ─────────────────────────────────────────────────────────────

export type TierKey = 'A' | 'B' | 'C' | 'D' | 'H' | 'W';

/** 카드 바탕 꾸밈 — 5만원은 금장식, 10만원은 홀로그램 다이아 (첫 카드부터) */
export type TierCardStyle = 'normal' | 'gold' | 'diamond';

export interface Tier {
  key: TierKey;
  price: string;
  name: string;
  emoji: string;
  /** 참여할 수 있는 게임 수 (랭킹 도전 1번 = 1게임). 무제한이면 Infinity */
  games: number;
  /** true 면 **첫 게임을 한 날 하루만** 쓸 수 있다 (날짜가 바뀌면 남은 게임이 있어도 끝) — 5만원 (10/2 Jin: 10만원 유도) */
  oneDay?: boolean;
  card: TierCardStyle;
  /** 아이·부모님에게 보여줄 혜택 */
  perks: string[];
  /** 게임 수 대신 보여줄 말 (10/4 Jin: 1.5만원은 "1게임", 2만원은 "9판" 으로 부른다) */
  label?: string;
  /**
   * 🎲 랭킹 도전 한 게임에 중간보스·보너스 스테이지가 나올 확률 (lib/bonus-stage.ts `planLadderEvent`).
   * 10/4 Jin: 1.5만원 15% · 2만원 이상 **무조건**(1).
   */
  eventChance: number;
  /** 🎁 첫 이벤트는 무조건 "레벨 1 업" 보너스 스테이지 (한 번) — 2만원 이상 (10/4 Jin "레벨업 보너스게임 1회 무조건!") */
  levelUpOnce?: boolean;
  /**
   * ⏩ 30분 대기 없이 **연달아** 다음 게임 — 2만원 이상 (10/4 Jin "한 번에 연달아 다 할 수 있게, 로그아웃됐다 다시 와도 연달아").
   * 3판이 끝나면 '게임 끝' 로그아웃 대신 "다음 게임 바로!" 버튼이 뜨고, QR 로 다시 와도 기다림 없이 다음 게임.
   */
  continuous?: boolean;
  /** 🎁 매 게임 보너스 스테이지(보물상자)가 무조건 — 중간보스 대신 (11/20 Jin: 10만원 "매회 보너스게임") */
  bonusAlways?: boolean;
  /**
   * 🏠 집에서 하기 (12/12 송도 Jin): 게임 수 제한 대신 **최근 1시간 안에 시작한 게임이 이 수까지**.
   * 다 쓰면 그 1시간이 지날 때까지 기다림(`playStatus`). 행사가 끝나면(`EVENT_END`) 더 못 함.
   */
  perHour?: number;
  /**
   * 🐢 배틀 연출을 '시간 줄이기 전(12/12 전)' 속도로 (12/14 Jin "1만원 내면 게임 시간을 줄이기 전처럼 늘려준 버전으로").
   * `app/battle/page.tsx` 가 이 표시를 보고 BATTLE_PACE 2 · 고정 대기 원래대로 · 효과 글씨 CSS 원래 길이(`lib/pace.ts`).
   */
  slow?: boolean;
  /** 🐌 배틀 연출을 지금보다 20% 느리게 (12/27 Jin "무제한 이용권은 게임이 좀 길어져야 다회를 최대한 못 하게", `lib/pace.ts` 'up') */
  paceUp?: boolean;
}

// 🔁 2026-10-02 밤 Jin (카톡 채널 안내 글과 맞춤): 3만원 2 → **3게임**, 5만원 2일간 5 → **첫날 하루 6게임**.
// 🔁 2026-10-03 밤 Jin: **3만원권 → 2만원권** (게임 수 3게임 그대로) + "앱이 나오면 데이터 보존".
//    1만원은 그대로 1게임인데 **데이터 보존 안 함**을 안내에 적는다. 5만·10만원은 그대로.
//    ⚠️ 이미 B(3만원)로 올려준 아이는 표시만 2만원으로 바뀌고 게임 수(3)는 같다.
// 🔁 2026-10-04 아침 Jin: "5만원 이상은 거의 안 써서, 초반 가격을 1.5만원·2만원으로 단순하게 하고 2만원을 고르게 만들 것".
//    1.5만원(A) = 1게임(3판) + 보너스 게임(가끔, 15%) · 데이터 보존 안 됨
//    2만원(B)   = 9판(= 3게임) + 레벨업 보너스 게임 1회 무조건 + 매 게임 중간보스/보너스 하나는 무조건 · 앱에서 캐릭터 보존
//    5만·10만원 혜택 그대로 (이벤트는 2만원처럼 무조건 — 2만원보다 덜 주면 안 되니까).
export const TIERS = {
  // 🔁 2026-11-20 인천 Jin: 5천원 3판 · 1만원 하루 9판 · 10만원 무제한(매회 보너스). 5만원은 안 판다(옛 C 아이 표시용으로만 남김).
  // 🔁 2026-11-21 인천 행사 당일 Jin: 1만원 3게임(9판) → **5게임(15판)**. 이미 1만원으로 올려준 아이도 바로 5게임이 된다(금액만 저장하고 게임 수는 여기서 읽음).
  // 🔁 2026-12-04 부산 Jin: **1만원이 기본 = 1게임(3판)** · **5만원 = 무제한 + 매번 보너스게임**. 이 둘만 판다(SELL_ORDER).
  //    B(인천 1만원 레벨업권)·D(10만원)는 옛 아이 표시용으로만 남김.
  A: {
    key: 'A',
    price: '1만원',
    name: '참가권',
    emoji: '🎟️',
    games: 1,
    label: '3판',
    // 🧠 12/4 부산: 2판 뒤 중간보스·보너스 스테이지가 **늘** 나온다 (Jin 퀴즈 흐름). 인천 때는 15%.
    eventChance: 1,
    // ⏩ 12/12 송도 Jin "1인당 시간 줄이기": 중간보스(배틀 한 판 ≈ 20초) 대신 **늘 보너스 스테이지**(상자 하나, 10초 안).
    bonusAlways: true,
    card: 'normal',
    perks: ['배틀 3판 · 퀴즈 · 꾸미기 중 하나', '앱에서 사용 불가능', '내 곤충 카드 제작'],
  },
  B: {
    key: 'B',
    price: '1만원',
    name: '레벨업권',
    emoji: '⬆️',
    games: 5,
    oneDay: true,
    label: '하루 15판',
    eventChance: 1,
    levelUpOnce: true,
    continuous: true,
    card: 'normal',
    perks: [
      '15판 (5게임, 그날 하루)',
      '레벨업 보너스게임 (무조건 발동!!)',
      '앱에서 캐릭터 이용 가능 ⭐',
      '내 곤충 카드 제작',
      '전국 곤충채집 1회 체험권',
    ],
  },
  C: {
    // 🔁 12/4 부산 Jin: 5만원 = 게임 무제한 + 매번 보너스게임 (대전 때는 하루 6게임이었음)
    key: 'C',
    price: '5만원',
    name: '골드',
    emoji: '🥇',
    games: Infinity,
    label: '게임 무제한',
    eventChance: 1,
    levelUpOnce: true,
    continuous: true,
    bonusAlways: true,
    paceUp: true,
    card: 'gold',
    perks: ['배틀 · 퀴즈 · 꾸미기 무제한', '카드 20장까지 (그림은 카드마다 한 번)', '매회 보너스게임', '기다림 없이 연달아', '첫 카드부터 금장식 카드', '내 곤충 카드 제작'],
  },
  D: {
    key: 'D',
    price: '10만원',
    name: '다이아',
    emoji: '💎',
    games: Infinity,
    label: '게임 무제한',
    eventChance: 1,
    levelUpOnce: true,
    continuous: true,
    bonusAlways: true,
    paceUp: true,
    card: 'diamond',
    perks: [
      '게임 무제한',
      '매회 보너스게임',
      '내 곤충 고급 포스터·고급 피규어 제작',
      '홀로그램 카드 제작',
      '앱에서 시즌1 버프 획득',
      '전국 곤충채집 5회 체험권',
    ],
  },
} as Record<TierKey, Tier>;

// 🏠 집에서 하기 (12/12 송도 Jin "집에서 접속하는 사람 — 결제 확인되면 1시간에 2번, 행사 끝날 때까지").
// 카톡 채널로 결제를 확인한 직원이 `/admin/tier` 에서 이 번호를 🏠 로 올려준다. 종이 글자로는 안 생김(TIER_ORDER 밖).
// 한 게임(3판·속도·퀴즈·2판 뒤 이벤트)은 1만원(A) 과 똑같다 — 이벤트 칸은 A 와 같은 값으로 맞출 것.
TIERS.H = {
  key: 'H',
  price: '집에서',
  name: '집에서 하기',
  emoji: '🏠',
  games: Infinity,
  perHour: 2,
  label: '1시간에 2게임 · 행사 끝날 때까지',
  eventChance: TIERS.A.eventChance,
  levelUpOnce: TIERS.A.levelUpOnce,
  bonusAlways: TIERS.A.bonusAlways,
  // 1시간 안 두 게임은 기다림 없이 연달아 (3판 끝 → "다음 게임 바로!")
  continuous: true,
  card: 'normal',
  perks: ['1시간에 2게임 (6판)', '행사가 끝날 때까지 계속', '게임 속도·보너스는 행사장과 똑같이'],
};

// 🏠 집에서 게임 (12/14 Jin): 카톡 안내 → 계좌 입금(곤충 이름으로) → /home-game 에서 QR → "대기 중" →
// 직원이 /admin/home-game 에서 입금 확인 후 "집에서 게임하기" → 이 참가권 + 10게임. 언제든 껐다 켜도 이어서.
// 게임 수는 `survey.game.homeAllow` (직원이 누를 때마다 '그때까지 시작한 게임 수 + 10', lib/game-state.ts `grantHomePlay`).
// 한 게임 내용(3판·퀴즈·2판 뒤 보너스)은 1만원(A)과 같고, 배틀 연출만 줄이기 전 속도(slow).
TIERS.W = {
  key: 'W',
  price: '1만원',
  name: '집에서 게임',
  emoji: '🏠',
  games: 0, // 실제 게임 수는 homeAllow 로 센다 (playStatus)
  label: '집에서 10게임 · 언제든 이어서',
  eventChance: TIERS.A.eventChance,
  levelUpOnce: TIERS.A.levelUpOnce,
  bonusAlways: TIERS.A.bonusAlways,
  continuous: true,
  slow: true,
  card: 'normal',
  perks: ['만원에 10게임 (30판)', '언제든 껐다 켜도 이어서', '연말 왕중왕전에 레벨 그대로'],
};

export const TIER_ORDER: TierKey[] = ['A', 'B', 'C', 'D'];
/** 지금 파는 참가권 (직원 화면·안내·인쇄 버튼) — 11/20 인천부터 5만원(C)은 안 판다. 옛 C 아이는 표시만 그대로. */
export const SELL_ORDER: TierKey[] = ['A', 'C']; // 12/4 부산: 1만원 · 5만원
/** 직원 화면(`/admin/tier`) 버튼 — 파는 참가권 + 🏠 집에서 하기 (종이·안내 화면엔 안 나옴) */
export const STAFF_ORDER: TierKey[] = [...SELL_ORDER, 'H'];

/**
 * 종이 번호 → 등급. 번호 앞 글자로 정한다.
 * 모르는 글자(E 이후, 옛 테스트 번호 등)는 **가장 낮은 1만원**으로 본다 —
 * 더 많이 주는 쪽으로 틀리면 공짜로 게임을 더 하게 되기 때문이다.
 */
export function tierForTicket(ticket: string | null | undefined): Tier {
  const letter = (ticket ?? '').trim().toUpperCase().charAt(0) as TierKey;
  // 종이 글자는 A~D 만 (🏠 H 는 직원이 올려줄 때만)
  return TIER_ORDER.includes(letter) ? TIERS[letter] : TIERS.A;
}

/** `/print` 에서 이 등급 종이를 뽑기 시작할 위치. `ticketAt` 은 999장마다 글자가 바뀐다. */
export function tierStartIndex(key: TierKey): number {
  return TIER_ORDER.indexOf(key) * 999;
}

/** 1게임 = 랭킹 도전 3판 (10/3 Jin: "1만원 1게임 = 3판, 3만원(→ 밤에 2만원) 3게임 = 9판") */
export const ROUNDS_PER_GAME = 3;

export function gamesLabel(tier: Tier): string {
  if (tier.label) return tier.label;
  if (!Number.isFinite(tier.games)) return '무제한';
  const rounds = `(${tier.games * ROUNDS_PER_GAME}판)`;
  return tier.oneDay ? `하루 ${tier.games}게임 ${rounds}` : `${tier.games}게임 ${rounds}`;
}

/**
 * 이 아이의 참가권. **직원이 올려준 금액이 있으면 그게 우선**이고, 없으면 종이 번호 앞 글자.
 * (`players.survey.game.tier`, lib/game-state.ts)
 */
export function tierForPlayer(player: { ticket_code?: string | null; survey?: unknown } | null | undefined): Tier {
  const override = (player?.survey as any)?.game?.tier as TierKey | undefined;
  if (override && TIERS[override]) return TIERS[override];
  return tierForTicket(player?.ticket_code);
}

import { IS_DINO, type Theme } from './theme';
// 선물 목록과 설문 문항을 한곳에 모아둡니다.
// 화면 / 구글 시트 / 인쇄용 종이가 모두 이 파일을 보고 같은 값을 쓰도록 하기 위함입니다.
// 내용을 바꾸고 싶으면 이 파일만 고치면 됩니다.

export interface PrizeOption {
  key: string;
  label: string;
  emoji: string;
}

// "받고 싶은 상품" 선택지 (2026-10-02 밤 Jin 이 새로 정한 랭킹 시상에 맞춤 — 카톡 채널 안내 글과 같음).
// 위에서부터 높은 순위의 상품. 순위별 상품표는 RANKING_REWARDS.
// 🔁 11/20 인천 상품으로 바꿈 (Jin 상품 안내 그림 그대로). 대전 때 선택지는 아래 PAST_PRIZES (옛 기록 이름 찾기용).
// 🦖 12/9 Jin (송도 공룡 행사): 공룡 버전 상품 4개. 곤충 버전은 아래 INSECT_PRIZES (NEXT_PUBLIC_THEME=insect).
const DINO_PRIZES: PrizeOption[] = [
  { key: 'dino_standing_figure', label: '내가 만든 공룡 캐릭터 스탠딩 피규어', emoji: '🗿' },
  { key: 'dino_monitor_figure', label: '내가 만든 공룡 캐릭터 모니터(TV) 장식 피규어', emoji: '🖥️' },
  { key: 'dino_hoodie', label: '내가 만든 공룡 캐릭터 후드티', emoji: '👕' },
  { key: 'dino_sticker_book', label: '내가 만든 공룡 캐릭터 스티커북', emoji: '📒' },
];

const INSECT_PRIZES: PrizeOption[] = [
  { key: 'stag_breeding_set', label: '왕사슴벌레 산란세트', emoji: '🪲' },
  { key: 'stag_pair_set', label: '사슴벌레 암수세트', emoji: '🦌' },
  { key: 'stag_one', label: '사슴벌레', emoji: '🐞' },
  { key: 'collect_ticket', label: '야외채집 체험권', emoji: '🌲' },
  { key: 'jelly', label: '곤충젤리', emoji: '🍯' },
  { key: 'big_figure', label: '내 곤충 대형 피규어', emoji: '🗿' },
];

/** 지금 주제의 상품 선택지 (/start 2번 질문) */
export const PRIZES: PrizeOption[] = IS_DINO ? DINO_PRIZES : INSECT_PRIZES;
/** 📍 장소 주제별 상품 선택지 (12/13 Jin — 체험장이 곤충이면 /start 도 곤충) */
export function prizesFor(theme: Theme): PrizeOption[] {
  return theme === 'dino' ? DINO_PRIZES : INSECT_PRIZES;
}

/** 대전(10/3~4) 때 선택지 — 옛 기록의 이름을 찾을 때만 쓴다 */
const PAST_PRIZES: PrizeOption[] = [
  { key: 'stag_breeding', label: '왕사슴벌레 암수 산란 사육세트', emoji: '🪲' },
  { key: 'pair_kit', label: '왕사슴벌레 or 장수풍뎅이 한 쌍 사육세트', emoji: '🦏' },
  { key: 'single_kit', label: '사슴벌레 or 장수풍뎅이 한 마리 사육세트', emoji: '🐞' },
  { key: 'larva_kit', label: '사슴벌레 or 장수풍뎅이 애벌레 사육세트', emoji: '🐛' },
];

/**
 * 🏙️ 인천 행사(11/21~22) 순위 시상 — Jin 상품 안내 그림 그대로 (11/20). /guide/incheon 에 보여준다.
 * 대전 시상은 아래 RANKING_REWARDS 그대로 (/guide).
 */
export const INCHEON_RANKING_REWARDS: { rank: string; emoji: string; text: string }[] = [
  { rank: '1위', emoji: '🥇', text: '5회 야외채집 체험권 + 왕사슴벌레 산란세트' },
  { rank: '2위', emoji: '🥈', text: '3회 야외채집 체험권 + 사슴벌레 암수세트' },
  { rank: '3~5위', emoji: '🥉', text: '1회 야외채집 체험권 + 사슴벌레' },
  { rank: '6~10위', emoji: '🏅', text: '곤충젤리' },
];
/** 인천 1~5위 공통 상품 (11/20 Jin: "5위까지만 공통선물") */
export const INCHEON_COMMON_LAST = 5;
export const INCHEON_COMMON_REWARDS: string[] = ['내 곤충 홀로그램 카드', '내 곤충 홀로그램 포스터', '내 곤충 대형 피규어'];
/** 인천 상품을 주는 마지막 등수 */
export const INCHEON_PRIZE_LAST = 10;

/** 순위별 시상 (10/3~4 이틀 합산) — Jin 의 카톡 채널 안내 글 그대로. /guide 에 보여준다. */
export const RANKING_REWARDS: { rank: string; emoji: string; text: string }[] = [
  { rank: '1위', emoji: '🥇', text: '왕사슴벌레 암수 산란 사육세트 + 우승자 업적 뱃지 + 시즌1 우승자 버프 (시즌2에서 사용 가능) + 야외 곤충 채집 체험권 5회' },
  { rank: '2위', emoji: '🥈', text: '왕사슴벌레 or 장수풍뎅이 한 쌍 사육세트 + 준우승자 업적 뱃지 + 시즌1 준우승자 버프 (시즌2에서 사용 가능) + 야외 곤충 채집 체험권 3회' },
  { rank: '3~5위', emoji: '🥉', text: '사슴벌레 or 장수풍뎅이 한 마리 사육세트 (암수 선택) + 순위권 업적 뱃지 + 시즌1 순위권 버프 (시즌2에서 사용 가능) + 야외 곤충 채집 체험권 1회' },
  { rank: '6~10위', emoji: '🏅', text: '사슴벌레 or 장수풍뎅이 애벌레 사육세트 + 10위권 업적 뱃지 + 시즌1 10위권 버프 (시즌2에서 사용 가능)' },
  { rank: '11~30위', emoji: '🎖️', text: '곤충 젤리 + 아차상 업적 뱃지 + 시즌1 아차상 버프 (시즌2에서 사용 가능)' },
  { rank: '31~100위', emoji: '⭐', text: '100위권 업적 뱃지 + 시즌1 100위권 버프 (시즌2에서 사용 가능)' },
];

/**
 * 🎨 곤충 사생대회 (10/3 Jin) — 전체 참여자 중 예쁘고 멋지고 독특한 곤충 3명.
 * 운영자가 /admin/judge 에서 1~3위를 고른다 (하트는 참고). 뽑히면 '시즌1 미술인' 뱃지(lib/badges.ts beauty).
 */
export const DRAWING_CONTEST_REWARDS: { rank: string; emoji: string; text: string }[] = [
  { rank: '1등', emoji: '🥇', text: '수채화 세트 + 시즌1 미술인 업적' },
  { rank: '2등', emoji: '🥈', text: '색연필 세트 + 시즌1 미술인 업적' },
  { rank: '3등', emoji: '🥉', text: '그리기 세트 + 시즌1 미술인 업적' },
];

// 좋아하는 곤충 선택지. 목록에 없으면 '기타'를 눌러 직접 적을 수 있습니다.
// 🦖 12/9: 공룡 버전은 "제일 좋아하는 공룡은?" (FAVORITE_TITLE)
const FAVORITE_DINOS: string[] = [
  '티라노사우루스',
  '트리케라톱스',
  '스피노사우루스',
  '벨로키랍토르',
  '브라키오사우루스',
  '안킬로사우루스',
  '스테고사우루스',
  '파키케팔로사우루스',
  '알로사우루스',
  '기가노토사우루스',
];

const FAVORITE_INSECT_LIST: string[] = [
  '장수풍뎅이',
  '왕사슴벌레',
  '사슴벌레',
  '나비',
  '잠자리',
  '무당벌레',
  '개미',
  '메뚜기',
  '반딧불이',
  '매미',
];

export const FAVORITE_INSECTS: string[] = IS_DINO ? FAVORITE_DINOS : FAVORITE_INSECT_LIST;
export const FAVORITE_TITLE = IS_DINO ? '1. 제일 좋아하는 공룡은?' : '1. 제일 좋아하는 곤충은?';
/** 📍 장소 주제별 1번 질문 (12/13) */
export function favoritesFor(theme: Theme): string[] {
  return theme === 'dino' ? FAVORITE_DINOS : FAVORITE_INSECT_LIST;
}
export function favoriteTitleFor(theme: Theme): string {
  return theme === 'dino' ? '1. 제일 좋아하는 공룡은?' : '1. 제일 좋아하는 곤충은?';
}

export const OTHER_INSECT_KEY = '기타';

// 3번 질문이 "채집 체험 해보고 싶어?" → "같이 갈래?"로 바뀌면서 (2026-09-30 Jin)
// 답도 거기에 맞췄습니다. '이미 해봤어'는 "같이 갈래?"의 대답이 안 되기 때문입니다.
// 🔁 11/20 Jin: 짧게 + 아래에 카톡 채널 안내 한 줄 (COLLECTING_NOTE). 4번(게임 나오면 해볼래?)은 뺐다.
export const COLLECTING_QUESTION = '곤충채집 같이 갈래? 🌙';
// 12/25 Jin: 질문이 하나만 남을 때 문구
export const COLLECTING_QUESTION_SHORT = '사슴벌레, 장수풍뎅이 채집하러 갈래? 🪲';
export const COLLECTING_NOTE = '체험 공지를 위해 꼭 카카오톡 채널을 추가해줘 !!';
export const COLLECTING_OPTIONS: string[] = ['응, 같이 갈래!', '생각해볼게', '아니'];

export const GAME_OPTIONS: string[] = ['응, 재밌겠다!', '잘 모르겠어', '아니'];

export interface SurveyAnswers {
  favoriteInsect: string;
  wantsCollecting: string;
  /** 11/20 인천부터 안 물어봄 (옛 기록용) */
  wantsGame?: string;
}

export function prizeLabel(key: string | null | undefined): string {
  if (!key) return '';
  return [...DINO_PRIZES, ...INSECT_PRIZES, ...PAST_PRIZES].find((prize) => prize.key === key)?.label ?? key;
}

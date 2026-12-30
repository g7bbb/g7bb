// 🏆 대회별 결과 (12/13 Jin: "첫 대전 대회부터 각 대회 20위까지 + 내 QR 로 내 순위 + 각 대회 선물 링크 — 참가자들에게 링크로 보내서 순위대로 선물")
// 화면: /results. 순위 기준은 /final 과 같다 — 그 대회 기간 기록(rankingWindow) · 아이별 최고 점수 · 같은 점수 같은 등수 · 테스트 번호(900~) 빠짐.
import { supabase } from '@/lib/supabaseClient';
import { DAEJEON_EVENT, EVENTS, INCHEON_EVENT, BUSAN_EVENT, SONGDO_EVENT, CURRENT_EVENT, EVENT_END, type EventInfo } from '@/lib/event-config';
import { rankingWindow } from '@/lib/final-ranking';
import { loadTestPlayerIds } from '@/lib/test-world';
import { applyRankLimit } from '@/lib/rank-limit';

/** 대회 버튼 (왼쪽부터 오래된 대회) */
/**
 * place = 버튼·제목에 크게 쓰는 상세 이름 (12/14 Jin "부산대회 → 부산 벡스코 처럼").
 * ⚠️ 대전·인천 행사장 이름은 기록이 없어 행사 이름으로 둠 — Jin 이 장소를 주면 place 만 바꿀 것.
 */
export type ResultEvent = { ev: EventInfo; key: string; emoji: string; label: string; place: string; dates: string; online?: boolean };

/**
 * 🌐 온라인 배틀 (12/15 Jin: "카톡 채널 구독자·인스타 팔로워도 1인당 만원 — 대회별 순위에 온라인 배틀 한 칸, 실시간 순위,
 * 다른 지역에서 순위권에 들었어도 여기서 한 번 더 1등할 수 있게").
 * 기준 = 송도 행사가 끝난 시각(SONGDO_EVENT.to, 12/13 18시) **뒤**의 랭킹 도전 기록 전부 — 집에서 게임(W)·5만/10만원 아이가 집에서 한 것 모두.
 * 끝 시각 없음(계속 실시간). 아이별 최고 점수 · 테스트 번호·🛝 로라바운스 아이 빠짐 (다른 대회 순위와 같은 규칙).
 * 12/25 (main 에 올릴 때): 그 사이 일산 행사가 생겨서, 일산 행사 기간(ONLINE_SKIP) 기록은 뺀다 — 행사장 기록이 온라인 순위에 섞이지 않게.
 * ⚠️ 다음 오프라인 행사를 열면 그 기간도 ONLINE_SKIP 에 넣을 것.
 */
export const ONLINE_EVENT: EventInfo = {
  name: 'G7BB 온라인 배틀',
  short: '온라인',
  from: SONGDO_EVENT.to || EVENT_END,
};
/** 온라인 배틀 순위에서 뺄 오프라인 행사 기간 [from, to) */
export const ONLINE_SKIP: { from: string; to: string }[] = [{ from: CURRENT_EVENT.from, to: EVENT_END }];

/** 온라인 배틀 화면 설명 (12/15 Jin 말을 다듬음 · 마지막 줄은 Jin 문구 그대로) */
export const ONLINE_INTRO: string[] = [
  '행사장에 못 왔던 친구도 집에서 참여할 수 있어요!',
  '카카오톡 채널 · 인스타그램 친구 누구나 함께해요.',
  '다른 지역 대회에서 순위권에 들었어도 여기서 한 번 더 1등할 수 있어!',
];

/** 🌐 온라인 배틀 참가비 (12/26 Jin "오천 원 크게, 옆에 작게 빨간 경고식으로 카톡 채널 추가 안 한 가족은 만 원")
 *  ONLINE_INTRO 2번째 줄 바로 아래에 크게 나온다. */
export const ONLINE_FEE = {
  main: '5천 원',
  warn: '카톡 채널 추가 안 한 가족은 1만 원',
};

export const RESULT_EVENTS: ResultEvent[] = (
  [
    { ev: DAEJEON_EVENT, key: 'daejeon', emoji: '🐞', label: '대전', place: '대전 곤충박람회', dates: '10월 3~4일' },
    { ev: INCHEON_EVENT, key: 'incheon', emoji: '🏙️', label: '인천', place: '인천 G7BB 배틀', dates: '11월 21~22일' },
    { ev: BUSAN_EVENT, key: 'busan', emoji: '🌊', label: '부산', place: '부산 벡스코', dates: '12월 5~6일' },
    { ev: SONGDO_EVENT, key: 'songdo', emoji: '🦖', label: '송도', place: '인천 송도컨벤시아', dates: '12월 12~13일' },
  ] as ResultEvent[]
)
  .filter((x) => EVENTS.includes(x.ev))
  // 맨 끝 = 🌐 온라인 배틀 (대회 목록에서 두 칸 넓이로)
  .concat([{ ev: ONLINE_EVENT, key: 'online', emoji: '🌐', label: '온라인', place: '온라인 배틀', dates: '실시간', online: true }]);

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

/**
 * 👑 왕중왕전 날짜·시간 — 여기 한 곳만 고치면 /results · /home-game · /champion-prizes 가 다 바뀐다.
 * 12/15 Jin 28~31일 → 12/25 Jin 30·31일 이틀(토너먼트) → 12/29 Jin 31일 하루 → 12/30 Jin 2027년 1월 1·2·3일 사흘. 시간은 저녁 7시 그대로(8시로 바뀌면 CHAMPION_TIME 만).
 */
export const CHAMPION_DATE_FULL = '2027년 1월 1일(금) · 2일(토) · 3일(일)';
export const CHAMPION_DATE = '1월 1일(금) · 2일(토) · 3일(일)';
export const CHAMPION_TIME = '저녁 7시';

/** 📢 첫 화면 안내 (12/14 Jin) — ⚠️ 문구는 Claude 초안, Jin 확인. 날짜·시간은 위 CHAMPION_* */
export const RESULT_NOTICES: { emoji: string; title: string; lines: string[]; link?: { label: string; url: string } }[] = [
  {
    emoji: '👑',
    title: `왕중왕전 — ${CHAMPION_DATE_FULL}`,
    lines: [
      '대전 · 인천 · 부산 · 송도 대회에 참가한 친구라면 누구나!',
      `1월 1일(금)부터 3일(일)까지 사흘 동안 매일 ${CHAMPION_TIME}에 왕중왕전 토너먼트가 열려요.`,
      '이 기간에 한 번 더 접속해서 내 곤충으로 왕중왕에 도전할 수 있어요.',
      '참여 방법은 카카오톡 채널에서 안내해 드려요.',
    ],
  },
  {
    emoji: '🌙',
    title: '곤충본부 야외 채집 체험',
    lines: ['여름엔 야간 곤충채집, 봄·가을·겨울엔 애벌레 채집을 떠나요!', '일정과 신청 방법은 카카오톡 채널에서 확인해 주세요.'],
    link: { label: '🌿 곤충본부 소개 보기', url: 'https://pf.kakao.com/_fMPCG/114783238' },
  },
];

/**
 * 👑 26년 왕중왕전 상품 (12/15 Jin 문구 그대로, 띄어쓰기만 다듬음) — 화면 /champion-prizes.
 * /results 첫 화면 왕중왕전 안내 · /home-game 왕중왕전 칸의 "👑 왕중왕전 대박 상품!" 버튼으로 들어간다.
 */
// 문구 안 **굵게** = 화면에서 노란 굵은 글씨로 강조 (app/champion-prizes/page.tsx Highlight).
// 👑 "왕중왕전 궁금해?" 버튼이 여는 카카오톡 채널 왕중왕전 설명 글 — 비어 있으면 버튼이 안 보임 (Jin 이 링크 주면 넣기).
export const CHAMPION_INFO_URL = ''; // 12/25: 링크 아직 없음 → 버튼 숨김. 카톡 안내글 링크를 받으면 여기에만 넣으면 /results·/home-game 에 버튼이 나타남
export const CHAMPION_PRIZE_TITLE = '26년 왕중왕 상품';
export const CHAMPION_PRIZE_COMMON = '10위까지 공통 상품: 27년 시즌 **캐릭터 버프** & 카드 동반 행사장 방문 시 **할인**';
export const CHAMPION_PRIZES: { rank: string; emoji: string; text: string }[] = [
  { rank: '1위', emoji: '🥇', text: '곤충본부 **1년 멤버십** (**체험 무제한** 이용권) & 구글 기프트카드 **10만원**' },
  { rank: '2위', emoji: '🥈', text: '구글 기프트카드 **10만원** & 야외 곤충채집 체험권 **1회**' },
  { rank: '3위', emoji: '🥉', text: '**과학생태 관련 서적 세트** & 야외 곤충채집 체험권 **1회**' },
  { rank: '4위', emoji: '🏅', text: '야외 곤충채집 체험권 **3회**' },
  { rank: '5위', emoji: '🏅', text: '**왕사슴벌레 사육세트** & 야외 곤충채집 체험권 **1회**' },
  { rank: '6위', emoji: '🎖️', text: '야외 곤충채집 체험권 **1회**' },
  { rank: '7위', emoji: '🎖️', text: '야외 곤충채집 체험권 **1회**' },
  { rank: '8위', emoji: '🎖️', text: '**사슴벌레 OR 장수풍뎅이 유충** (선택 가능)' },
  { rank: '9위', emoji: '🎖️', text: '곤충용 **발효톱밥**' },
  { rank: '10위', emoji: '🎖️', text: '**곤충젤리**' },
];
export const CHAMPION_PRIZE_REST = { rank: '11~20위', emoji: '🎟️', text: '야외 곤충채집 체험권 **50% 할인권**' };

/** 🎁 대회별 순위 상품 (Jin 안내 글 그대로). 비어 있으면 "카카오톡 채널로 문의" 만 보인다. */
/** 12/14 Jin: 모든 대회 순위권 상품을 하나로 통일 (상품 안내 그림 그대로) */
export const UNIFIED_PRIZES: { rank: string; emoji: string; text: string }[] = [
  { rank: '1위', emoji: '🥇', text: '5회 야외채집 체험권 + 왕사슴벌레 산란세트' },
  { rank: '2위', emoji: '🥈', text: '3회 야외채집 체험권 + 사슴벌레 암수세트' },
  { rank: '3~5위', emoji: '🥉', text: '1회 야외채집 체험권 + 사슴벌레' },
  { rank: '6~10위', emoji: '🏅', text: '**곤충젤리**' },
];
export const EVENT_PRIZES: Record<string, { rows: { rank: string; emoji: string; text: string }[]; note?: string }> = {
  daejeon: { rows: UNIFIED_PRIZES },
  incheon: { rows: UNIFIED_PRIZES },
  busan: { rows: UNIFIED_PRIZES },
  songdo: { rows: UNIFIED_PRIZES },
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
  const rows: { player_id: string; insect_id: string; score: number; created_at?: string }[] = [];
  for (let page = 0; page < 30; page++) {
    let q = supabase.from('battles').select('player_id, insect_id, score, created_at').gte('created_at', win.from);
    if (win.to) q = q.lt('created_at', win.to);
    const { data, error } = await q.order('score', { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    rows.push(...((data || []) as any));
    if (!data || data.length < 1000) break;
  }
  const testIds = await loadTestPlayerIds().catch(() => new Set<string>());
  const best = new Map<string, { score: number; insect_id: string }>();
  // 🔒 순위 제한 묶음은 최대 4장만 (lib/rank-limit.ts)
  (await applyRankLimit(rows)).forEach((b) => {
    if (testIds.has(b.player_id)) return;
    if (ev === ONLINE_EVENT && b.created_at) {
      const t = new Date(b.created_at).getTime();
      if (ONLINE_SKIP.some((w) => t >= new Date(w.from).getTime() && t < new Date(w.to).getTime())) return;
    }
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

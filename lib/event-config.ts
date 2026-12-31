// 🏙️ 행사(시즌) 나누기 (2026-11-20, 인천 행사 준비)
//
// 대전 행사 기록은 **지우지 않는다** (2만원 아이들에게 "캐릭터 보존" 을 약속했다).
// 대신 랭킹·배틀 상대·순위판·TOP3·승리 팁·갤러리·심사는 **이번 행사 시작 날짜 이후** 기록만 본다.
// 그래야 인천 아이들이 레벨 높은 대전 1~3위를 상대로 시작하지 않는다.
//
// 다음 행사 때는 CURRENT_EVENT 의 이름·날짜만 바꾸고, 지금 것을 PAST_EVENT 로 옮기면 된다. (12/4 부산: 대전·인천·부산 3개)
// 날짜는 UTC 로 적는다 (한국 시간 0시 = 전날 15:00Z).

export interface EventInfo {
  /** 화면에 쓰는 정식 이름 */
  name: string;
  /** 짧은 이름 (뱃지·작은 글씨) */
  short: string;
  /** 행사장 이름 — 셀피 카드 왼쪽 위 (12/6 Jin "레벨 대신 부산벡스코처럼"). 없으면 short */
  venue?: string;
  /** 이 시각부터의 기록 (ISO, UTC) */
  from: string;
  /** 이 시각 전까지의 기록 (없으면 지금까지) */
  to?: string;
}

/** 대전 (10/3~4) — 첫 행사 */
export const DAEJEON_EVENT: EventInfo = {
  name: '2026 대전 곤충박람회',
  short: '대전',
  from: '2026-10-02T15:00:00Z', // 10/3 0시 (한국)
  to: '2026-10-05T15:00:00Z', // 10/6 0시 (한국)
};

/** 인천 (11/21~22) */
export const INCHEON_EVENT: EventInfo = {
  name: '2026 인천 G7BB 배틀',
  short: '인천',
  from: '2026-11-20T15:00:00Z', // 11/21 0시 (한국)
  to: '2026-11-22T15:00:00Z', // 11/23 0시 (한국)
};

/** 🌊 부산 벡스코 (12/5~6, 2026-12-04 Jin 정식 이름). 끝 = 그때 최종 랭킹 기준 시각(12/6 18시 한국) 그대로 → 부산 아이가 보는 부산 최종 순위가 안 바뀐다. */
export const BUSAN_EVENT: EventInfo = {
  name: '2026 벡스코 파동행사 G7BB 퀴즈배틀',
  short: '부산',
  venue: '부산 벡스코',
  from: '2026-12-04T15:00:00Z', // 12/5 0시 (한국)
  to: '2026-12-06T09:00:00Z', // 12/6 18시 (한국)
};

/** 🦖 인천 송도컨벤시아 1홀 (12/12~13) — 이름 "2026 제4회 공룡·파충류 박람회 in 송도" (12/10 Jin 확정). 끝 = 그때 최종 랭킹 기준 시각(12/13 18시 한국) 그대로. */
export const SONGDO_EVENT: EventInfo = {
  name: '2026 제4회 공룡·파충류 박람회 in 송도',
  short: '송도',
  venue: '인천 송도컨벤시아',
  from: '2026-12-11T15:00:00Z', // 12/12 0시 (한국)
  to: '2026-12-13T09:00:00Z', // 12/13 18시 (한국)
};

/** 🦕 일산 킨텍스 (12/25~27). 끝 = 그때 최종 랭킹 기준 시각(12/27 18시 한국) 그대로 → 일산 최종 순위가 안 바뀐다. */
export const ILSAN_EVENT: EventInfo = {
  name: '일산 킨텍스 공룡 파충류 박람회',
  short: '일산',
  venue: '일산 킨텍스',
  from: '2026-12-24T15:00:00Z', // 12/25 0시 (한국)
  to: '2026-12-27T09:00:00Z', // 12/27 18시 (한국)
};

/** 지난 행사 — 순위표 옆 "지난 ○○ 행사 TOP 10" 에 쓴다 (수원부터 = 일산) */
export const PAST_EVENT: EventInfo = ILSAN_EVENT;

/**
 * 이번 행사 = 🦖 수원 공룡 파충류 박람회 (12/31 Jin "일단은", 1/9 토 ~ 10 일). Vercel 환경변수 `NEXT_PUBLIC_EVENT_NAME` · `NEXT_PUBLIC_SEASON_FROM` 이 있으면 그게 이긴다.
 * ⚠️ 행사장(건물) 이름은 아직 못 받음 → venue 비움 = 셀피 카드 왼쪽 위 '수원'. 받으면 venue 한 줄.
 * 다음 행사 때: 지금 것을 위처럼 따로 빼서(to 넣고) PAST_EVENT·EVENTS 에 넣고, 여기 이름·날짜만 바꾸면 된다.
 */
export const CURRENT_EVENT: EventInfo = {
  name: process.env.NEXT_PUBLIC_EVENT_NAME || '수원 공룡 파충류 박람회',
  short: '수원',
  from: process.env.NEXT_PUBLIC_SEASON_FROM || '2027-01-08T15:00:00Z', // 1/9 0시 (한국)
};

/**
 * 🏁 이번 행사가 끝나는 시각 (12/5 Jin: "행사가 끝나면 카드·미니포스터 QR 로 들어온 사람에게 최종 랭킹을").
 * 이 시각부터 종이·카드·엽서·포스터 QR(/start?t=…)로 오면 먼저 🏆 최종 랭킹 TOP 20(/final)을 보여준다 ("내 곤충으로 들어가기" 버튼은 남김).
 * 최종 랭킹은 이 시각 **전** 기록만 센다 → 행사 뒤에 누가 더 배틀해도 순위가 안 바뀐다.
 * Vercel 환경변수 `NEXT_PUBLIC_EVENT_END` 가 있으면 그게 이긴다. (지금: 수원 1/10 18시 한국 = 09:00Z, 어림)
 */
export const EVENT_END = process.env.NEXT_PUBLIC_EVENT_END || '2027-01-10T09:00:00Z'; // 수원 1/10(일) 18시 (한국) — ⚠️ 어림, 끝나는 시각 Jin 확인 필요
/** QR → 최종 랭킹으로 보내는 기간 (끝난 뒤 1주일, 12/5 Jin) — 그 뒤엔 /final 도 닫히고 QR 은 평소처럼 */
export const FINAL_REDIRECT_DAYS = 7;
/** 최종 랭킹을 볼 수 있는 마지막 시각 */
export function finalRankingCloseAt(): Date {
  return new Date(Date.parse(EVENT_END) + FINAL_REDIRECT_DAYS * 86_400_000);
}
/** 지금 QR 을 최종 랭킹으로 보낼 때인가 */
export function finalRankingOpen(now = Date.now()): boolean {
  const end = Date.parse(EVENT_END);
  if (!Number.isFinite(end)) return false;
  return now >= end && now < end + FINAL_REDIRECT_DAYS * 86_400_000;
}

/** 시작 순서대로 — 곤충을 만든 시각이 어느 행사인지 찾을 때 (그 행사 시작 ~ 다음 행사 시작 전) */
export const EVENTS: EventInfo[] = [DAEJEON_EVENT, INCHEON_EVENT, BUSAN_EVENT, SONGDO_EVENT, ILSAN_EVENT, CURRENT_EVENT];

/** 이번 행사 기록만 쓰는 기준 시각 (supabase `.gte('created_at', SEASON_FROM)`) */
export const SEASON_FROM = CURRENT_EVENT.from;

/** 이 시각(created_at)의 행사 — 그 시각 전에 시작한 행사 중 가장 늦은 것 (대전 아이=대전, 인천 아이=인천). 뱃지·포스터·엽서 꼬리에 쓴다. */
export function eventFor(createdAt: string | null | undefined): EventInfo {
  if (!createdAt) return CURRENT_EVENT;
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return CURRENT_EVENT;
  let hit = EVENTS[0];
  for (const ev of EVENTS) if (t >= Date.parse(ev.from)) hit = ev;
  return hit;
}

/** 이 시각(created_at)이 이번 행사 안인가 */
export function inSeason(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && t >= Date.parse(SEASON_FROM);
}

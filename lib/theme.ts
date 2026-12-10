// 🦖 게임 주제 (2026-12-09 Jin: "송도 파충류 행사는 공룡 위주 → 곤충 관련된 건 모두 공룡으로")
//
// 뼈대(QR·카드·배틀·퀴즈)는 그대로 두고, 주제에 묶인 값(종류 목록·이름·그림 규칙·상품)만 바꿔 끼운다.
// 곤충 버전은 브랜치 `insect-ver-2026-12` 에 통째로 저장돼 있고,
// 이 코드에서도 Vercel 환경변수 NEXT_PUBLIC_THEME=insect 로 곤충 버전으로 돌아갈 수 있다.
//
// 기본값은 공룡. ("곤충"·"공룡" 둘 다 받침 ㅇ 으로 끝나서 뒤에 붙는 조사(을·이·은)는 같다.)

export type Theme = 'insect' | 'dino';

export const THEME: Theme = process.env.NEXT_PUBLIC_THEME === 'insect' ? 'insect' : 'dino';
export const IS_DINO = THEME === 'dino';

/** 화면에 쓰는 이름: "공룡" / "곤충" */
export const CREATURE = IS_DINO ? '공룡' : '곤충';
/** 주제 이모지 */
export const CREATURE_EMOJI = IS_DINO ? '🦖' : '🐞';

// 🦖🐞 12/10 Jin: "모든 모드에서 공룡·곤충을 고를 수 있게 — 만들기 화면 기본은 공룡, 곤충을 누르면 곤충 모드"
// → 만들기 화면(/upload)과 AI 그림 서버(convert-insect)는 위 THEME 대신 **아이가 고른 주제**를 쓴다.
//   다른 화면(첫 화면·설문 등)의 글자는 그대로 THEME(기본) 을 따른다.
export const THEMES: Theme[] = ['dino', 'insect'];
export const THEME_LABEL: Record<Theme, string> = { dino: '🦖 공룡', insect: '🐞 곤충' };
export function creatureOf(theme: Theme): string {
  return theme === 'dino' ? '공룡' : '곤충';
}
export function creatureEmojiOf(theme: Theme): string {
  return theme === 'dino' ? '🦖' : '🐞';
}
/** 요청·임시 저장에서 온 값 → 주제 (모르는 값이면 기본) */
export function asTheme(value: unknown): Theme {
  return value === 'insect' || value === 'dino' ? value : THEME;
}

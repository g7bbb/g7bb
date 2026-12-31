// 🐣🦖 어린이모드 / 보통모드 (12/31 Jin, 수원 준비)
// "3~5세 아이가 오면 부모가 다 해야 해서 불편 → 어린이모드(6세 이하) = 선택·글쓰기 최소, 보통모드(7세 이상) = 기존 그대로, 언제든 서로 바꾸기"
//
// 저장: players.survey.playMode ('kid' | 'normal', 원래 있던 jsonb → 마이그레이션 없음). 없으면 보통모드(옛 아이).
// 랭킹·선물은 두 모드 똑같이 (12/31 Jin "랭킹에 들어가고 선물까지 주는 게 우리 정체성").
import { supabase } from '@/lib/supabaseClient';
import type { Player } from '@/lib/types';

export type PlayMode = 'kid' | 'normal';

export const PLAY_MODES: { key: PlayMode; emoji: string; label: string; age: string; lines: [string, string] }[] = [
  { key: 'kid', emoji: '🐣', label: '어린이모드', age: '6세 이하', lines: ['고르기만 하면 끝!', '글쓰기는 거의 없어'] },
  { key: 'normal', emoji: '🦖', label: '보통모드', age: '7세 이상', lines: ['내 마음대로 자세히 만들기', '(프롬프트로 캐릭터 생성)'] },
];

/** Jin 문구 그대로 */
export const MODE_NOTE = '부모님과 같이 끝까지 하고 싶은 분은 보통모드를 선택해서 진행해도 됩니다!';
export const MODE_NOTE_2 = '어렵다면 언제든 어린이모드로 바꿀 수 있어요';

export function playModeOf(player: Pick<Player, 'survey'> | null | undefined): PlayMode {
  return (player?.survey as any)?.playMode === 'kid' ? 'kid' : 'normal';
}

/** 모드 바꾸기 — 다른 기록(게임·퀴즈)은 최신 값 그대로 두고 이 칸만. 실패해도 화면은 바뀐 채로 둔다. */
export async function savePlayMode(playerId: string, mode: PlayMode): Promise<Player | null> {
  try {
    const { data } = await supabase.from('players').select('*').eq('id', playerId).maybeSingle();
    if (!data) return null;
    const survey = { ...((data as any).survey ?? {}), playMode: mode };
    const { error } = await supabase.from('players').update({ survey }).eq('id', playerId);
    return error ? null : ({ ...(data as Player), survey } as Player);
  } catch {
    return null;
  }
}

/**
 * ⚖️ 어린이모드는 글을 읽어야 하는 퀴즈가 없다 → 퀴즈로 얻는 힘을 **보통 아이 평균만큼** 그냥 준다 (안 그러면 랭킹에서 늘 진다).
 * 보통: 퀴즈 3개, 맞힌 만큼 레벨 +1 · 점수 +5% (+ 마지막 퀴즈를 맞추면 한 판 더).
 * 어린이: 태어날 때 레벨 +1 · 랭킹 점수는 퀴즈 2개 맞힌 것과 같게(+10%). 한 판 더는 없음 → 큰 아이가 일부러 어린이모드로 와도 이득이 없다.
 */
export const KID_START_LEVELS = 1;
export const KID_QUIZ_RIGHT = 2;

const NAME_A = ['용감한', '번개', '반짝', '씩씩한', '무지개', '튼튼한', '슈퍼', '행복한', '빛나는', '날쌘', '멋진', '꼬마', '황금', '우주', '신나는', '힘센'];
const NAME_B = ['콩이', '두두', '뿔뿔', '나나', '티티', '뭉치', '탱이', '별이', '쿵쿵', '코코', '루루', '초코', '방울', '토리', '몽이', '하하'];
/** 🎲 글자를 못 쓰는 아이용 이름 */
export function randomKidName(except = ''): string {
  for (let i = 0; i < 9; i++) {
    const n = `${NAME_A[Math.floor(Math.random() * NAME_A.length)]} ${NAME_B[Math.floor(Math.random() * NAME_B.length)]}`;
    if (n !== except) return n;
  }
  return `${NAME_A[0]} ${NAME_B[0]}`;
}

// 🧠 곤충 주제 퀴즈 (2026-12-04 Jin, 부산 "G7BB 퀴즈배틀"부터)
//
// 뼈대·주제 분리 원칙: 퀴즈 화면(app/quiz/entry-quiz.tsx)은 어느 주제에나 쓰고, **문제는 주제별 파일**에 둔다.
// 공룡·어류… 버전을 만들면 lib/quiz/dino.ts 처럼 같은 모양으로 하나 더 만들면 된다.
// ⚠️ 정답·설명은 Jin(또는 전문 선생님)이 검수한 것만 쓴다. 설명 문장(explain)은 Claude 초안 — Jin 확인 필요.

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  /** 정답 번호 (0부터) */
  answer: number;
  /** 답을 고른 뒤 보여주는 한두 줄 */
  explain: string;
  /** 특정 오답을 골랐을 때 덧붙이는 말 (선택) */
  wrongNote?: Record<number, string>;
}

/** 🚪 처음 시작할 때 푸는 퀴즈 — "곤충을 조금이라도 아는지" 알아보기 (Jin 문항 그대로) */
export const ENTRY_QUIZ: QuizQuestion[] = [
  {
    id: 'what-is-insect',
    question: '곤충이란 뭘까??',
    options: ['머리·가슴·배로 나뉘어지고 다리가 6개인 귀요미', '지네', '거미'],
    answer: 0,
    explain: '곤충은 몸이 머리·가슴·배 3부분으로 나뉘고 다리가 6개야! 지네는 다리가 아주 많고, 거미는 다리가 8개라서 곤충이 아니야.',
    wrongNote: { 2: '거미는 몸이 2부분(머리가슴·배)이고 다리가 8개야. 곤충이랑 비슷해 보이지만 다른 친구야!' },
  },
  {
    id: 'stag-vs-rhino',
    question: '사슴벌레와 장수풍뎅이는 뭐가 달라?',
    options: ['눈 갯수가 달라', '다리 갯수가 달라', '턱이랑 뿔이 있는게 달라'],
    answer: 2,
    explain: '사슴벌레는 집게 같은 큰 턱, 장수풍뎅이는 머리에 멋진 뿔이 있어! (둘 다 다리는 6개야)',
  },
];

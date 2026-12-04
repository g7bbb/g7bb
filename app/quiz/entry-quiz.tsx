'use client';

// 🧠 처음 시작할 때 푸는 퀴즈 (2026-12-04 Jin: "처음 시작할 때 파악하는 퀴즈를 먼저 내고 시작할 거야. 이건 공통")
// 화면 틀은 어느 주제에나 같고, 문제는 lib/quiz/<주제>.ts 에서 받는다.
// 한 문제씩: 고르면 바로 ⭕/❌ + 설명 → "다음" → 마지막에 "N개 맞혔어!" → 시작.
// 틀려도 막지 않는다 (아이가 곤충을 얼마나 아는지 알아보는 용도). 결과는 부른 쪽이 players.survey.quiz 에 적는다.

import { useState } from 'react';
import type { QuizQuestion } from '@/lib/quiz/insect';
import { playSound, unlockAudio } from '@/lib/sfx';

export interface EntryQuizResult {
  /** 문제 id → 고른 번호 */
  answers: Record<string, number>;
  correct: number;
  total: number;
  at: string;
}

export default function EntryQuiz({ questions, onDone, who }: { questions: QuizQuestion[]; onDone: (r: EntryQuizResult) => void; who?: string }) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const q = questions[idx];
  const correct = Object.entries(answers).filter(([id, a]) => questions.find((x) => x.id === id)?.answer === a).length;

  function pick(i: number) {
    if (picked !== null) return;
    unlockAudio(['next']);
    setPicked(i);
    setAnswers((a) => ({ ...a, [q.id]: i }));
  }
  function next() {
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      setPicked(null);
    } else {
      setFinished(true);
    }
  }
  function start() {
    playSound('next');
    onDone({ answers, correct, total: questions.length, at: new Date().toISOString() });
  }

  if (finished) {
    const all = correct === questions.length;
    return (
      <main className="max-w-md mx-auto min-h-screen px-6 py-10 flex flex-col items-center justify-center gap-6 text-center" style={{ wordBreak: 'keep-all' }}>
        <p className="text-7xl">{all ? '🏆' : correct > 0 ? '👍' : '🐛'}</p>
        <h1 className="text-3xl font-black">
          {questions.length}문제 중 <span className="text-amber-300">{correct}개</span> 맞혔어!
        </h1>
        <p className="text-lg text-slate-300">{all ? '곤충 박사구나! 이제 진짜 배틀하러 가자 ⚔️' : '괜찮아! 게임하면서 곤충을 더 알게 될 거야 🐞'}</p>
        <button onClick={start} className="w-full bg-emerald-500 text-slate-900 font-black text-xl py-5 rounded-2xl animate-pop">
          시작하기! →
        </button>
      </main>
    );
  }

  const answered = picked !== null;
  const right = answered && picked === q.answer;
  return (
    <main className="max-w-md mx-auto min-h-screen px-6 py-8 flex flex-col gap-5" style={{ wordBreak: 'keep-all' }}>
      <header className="text-center">
        <p className="text-sm font-bold text-amber-300">🧠 시작 퀴즈 {who ? `· ${who}` : ''}</p>
        <div className="mt-2 flex justify-center gap-2">
          {questions.map((x, i) => (
            <span key={x.id} className={`h-2.5 w-10 rounded-full ${i < idx || (i === idx && answered) ? 'bg-emerald-400' : i === idx ? 'bg-amber-300' : 'bg-slate-700'}`} />
          ))}
        </div>
        <p className="mt-4 text-slate-400 text-sm">
          {idx + 1} / {questions.length}
        </p>
        <h1 className="mt-1 text-[1.75rem] leading-tight font-black">Q{idx + 1}. {q.question}</h1>
      </header>

      <div className="flex flex-col gap-3">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer;
          const isPicked = i === picked;
          const tone = !answered
            ? 'bg-slate-800 hover:bg-slate-700 border-slate-700'
            : isAnswer
              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
              : isPicked
                ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                : 'bg-slate-900 border-slate-800 text-slate-500';
          return (
            <button
              key={i}
              onClick={() => pick(i)}
              disabled={answered}
              className={`text-left border-2 rounded-2xl px-4 py-4 text-lg font-bold flex items-start gap-3 ${tone}`}
            >
              <span className="shrink-0 w-8 h-8 rounded-full bg-slate-950/60 flex items-center justify-center text-base">
                {answered && isAnswer ? '⭕' : answered && isPicked ? '❌' : `${i + 1}`}
              </span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {answered && (
        <div className={`rounded-2xl p-4 animate-pop ${right ? 'bg-emerald-500/15 border border-emerald-400/60' : 'bg-amber-400/10 border border-amber-400/60'}`}>
          <p className={`text-2xl font-black ${right ? 'text-emerald-300' : 'text-amber-300'}`}>{right ? '⭕ 정답!' : '❌ 아쉬워!'}</p>
          {!right && q.wrongNote?.[picked!] && <p className="mt-2 text-slate-200">{q.wrongNote[picked!]}</p>}
          <p className="mt-2 text-slate-200">{q.explain}</p>
        </div>
      )}

      {answered && (
        <button onClick={next} className="bg-emerald-500 text-slate-900 font-black text-xl py-4 rounded-2xl">
          {idx + 1 < questions.length ? '다음 문제 →' : '결과 보기 →'}
        </button>
      )}
    </main>
  );
}

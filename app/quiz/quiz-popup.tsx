'use client';

// 🧠 한 문제 퀴즈 창 (12/4 Jin: 시작 · 1판 뒤 · 3판 뒤 마지막 퀴즈) — 화면 위에 띄운다.
// 고르면 바로 ⭕/❌ + 설명 → 버튼. 틀려도 막지 않는다.
// 🆙 맞추면 레벨 +1 (12/4 Jin). 마지막 퀴즈는 레벨 +1 에 한 판 더.
// intro = 이 아이의 맨 처음 퀴즈 → 문제 전에 안내 한 장 ("맞추면 레벨 +1 · 엄마 아빠한테 물어보면서 천천히")

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { QuizQuestion } from '@/lib/quiz/insect';
import type { QuizLogEntry, QuizStage } from '@/lib/quiz/record';
import { playSound, unlockAudio } from '@/lib/sfx';

/** ⏳ 한 문제 제한시간 (12/4 Jin: "5분이라 거의 상관없지만 시간이 흐르는 게 보이면 조금 더 긴장") — 숫자는 안 보여주고 줄어드는 바만 */
export const QUIZ_TIME_MS = 5 * 60_000;

const HEAD: Record<QuizStage, { title: string; sub: string }> = {
  start: { title: '🎓 시작 퀴즈!', sub: '맞추면 레벨 +1! 천천히 읽어봐' },
  mid: { title: '🎓 쉬어가는 퀴즈!', sub: '맞추면 레벨 +1! 다음 배틀 전에 한 문제' },
  final: { title: '🔥 마지막 퀴즈!', sub: '조금 어려워! 맞추면 레벨 +1 에 한 판 더!' },
};

export default function QuizPopup({
  question,
  stage,
  intro = false,
  onDone,
}: {
  question: QuizQuestion;
  stage: QuizStage;
  intro?: boolean;
  onDone: (entry: QuizLogEntry) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [showIntro, setShowIntro] = useState(intro);
  // 배틀 화면은 흔들림(transform) 때문에 안쪽 z-index 가 갇힌다 → body 에 바로 붙여 늘 맨 위에
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const answered = picked !== null;
  const right = answered && picked === question.answer;
  /** picked === -1 = 시간이 다 돼서 못 고름 (틀린 걸로 친다) */
  const timedOut = picked === -1;
  // ⏳ 안내 장을 넘긴 뒤부터 5분. 다 되면 틀린 걸로 하고 정답·설명을 보여준다.
  const timing = !showIntro && !answered;
  useEffect(() => {
    if (!timing) return;
    const id = window.setTimeout(() => {
      setPicked((p) => (p === null ? -1 : p));
      playSound('lose');
    }, QUIZ_TIME_MS);
    return () => window.clearTimeout(id);
  }, [timing]);
  const head = HEAD[stage];

  function pick(i: number) {
    if (answered) return;
    unlockAudio(['next', 'lose', 'levelUp']);
    setPicked(i);
    playSound(i === question.answer ? 'levelUp' : 'lose');
  }
  function done() {
    playSound('next');
    onDone({ id: question.id, stage, picked: picked!, correct: right, at: new Date().toISOString() });
  }

  const doneLabel =
    stage === 'final'
      ? right
        ? '🎁 한 판 더 하러 가기!'
        : '확인했어 →'
      : stage === 'start'
        ? '좋아, 시작하자! →'
        : '다음 배틀 하러 가기! ⚔️';

  if (!mounted) return null;
  return createPortal(
    <div data-quiz data-quiz-open={timing ? '' : undefined} className="fixed inset-0 z-[95] bg-slate-950 overflow-y-auto" style={{ wordBreak: 'keep-all' }}>
      {showIntro ? (
        // 📣 맨 처음 퀴즈 전 안내 (12/4 Jin)
        <div className="max-w-md mx-auto min-h-full px-6 py-8 flex flex-col justify-center items-center gap-5 text-center">
          <p className="text-7xl">🎓</p>
          <h2 className="text-[1.75rem] leading-tight font-black text-amber-300">이제 곤충 퀴즈가 나와!</h2>
          <div className="w-full rounded-3xl border-2 border-amber-300 bg-amber-300/10 px-5 py-5 animate-pop">
            <p className="text-2xl font-black text-white">퀴즈를 맞추면</p>
            <p className="mt-1 text-[2rem] leading-tight font-black text-amber-300">🆙 레벨이 1씩 올라!</p>
            <p className="mt-1 text-xl font-black text-violet-300">🏆 랭킹 점수도 더 받아!</p>
            <p className="mt-3 text-lg font-black text-white">레벨이 높아야 다른 곤충들을 밀어내고</p>
            <p className="text-xl font-black text-orange-300">🏆 높은 순위를 차지할 수 있어!!!</p>
          </div>
          <div className="w-full rounded-2xl bg-slate-800 px-5 py-4">
            <p className="text-lg font-bold text-slate-100">어렵진 않으니까</p>
            <p className="mt-1 text-xl font-black text-pink-300">👩‍👦 주변에 엄마 아빠가 있으면 꼭 물어보면서</p>
            <p className="mt-1 text-xl font-black text-emerald-300">천천히 해! 🐢</p>
          </div>
          <button
            onClick={() => {
              unlockAudio(['next', 'lose', 'levelUp']);
              playSound('next');
              setShowIntro(false);
            }}
            className="w-full bg-emerald-500 text-slate-900 font-black text-2xl py-5 rounded-2xl"
          >
            퀴즈 풀기! →
          </button>
        </div>
      ) : (
        <div className="max-w-md mx-auto min-h-full px-5 py-6 flex flex-col justify-center gap-4">
          <header className="text-center">
            <p className={`text-2xl font-black ${stage === 'final' ? 'text-orange-300' : 'text-amber-300'}`}>{head.title}</p>
            <p className="mt-1 text-sm text-slate-300">{head.sub}</p>
            <h2 className="mt-4 text-[1.6rem] leading-tight font-black">{question.question}</h2>
          </header>

          <div className="flex flex-col gap-3">
            {question.options.map((opt, i) => {
              const isAnswer = i === question.answer;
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

          {/* ⏳ 줄어드는 시간 바 — 숫자 없이 (12/4 Jin). 답을 고르면 그 자리에서 멈춘다. */}
          {!showIntro && (
            <div className="flex items-center gap-2" aria-label="남은 시간">
              <span className={`text-lg ${answered ? '' : 'quiz-hourglass'}`}>⏳</span>
              <div className="relative h-3.5 flex-1 overflow-hidden rounded-full bg-slate-800 border border-slate-700">
                <div
                  className="quiz-timer-fill absolute inset-0 overflow-hidden rounded-full"
                  style={{ animationDuration: `${QUIZ_TIME_MS}ms`, animationPlayState: answered ? 'paused' : 'running' }}
                >
                  {/* 빛은 남은 칸 안에서만 흐른다 */}
                  {!answered && <div className="quiz-timer-shine absolute inset-y-0 w-1/4" />}
                </div>
              </div>
            </div>
          )}

          {answered && (
            <div className={`rounded-2xl p-4 animate-pop ${right ? 'bg-emerald-500/15 border border-emerald-400/60' : 'bg-amber-400/10 border border-amber-400/60'}`}>
              <p className={`text-2xl font-black ${right ? 'text-emerald-300' : 'text-amber-300'}`}>
                {right
                  ? '⭕ 정답!'
                  : timedOut
                    ? `⏰ 시간이 다 됐어!${stage === 'final' ? ' 이번 게임은 여기까지' : ''}`
                    : stage === 'final'
                      ? '❌ 아쉬워! 이번 게임은 여기까지'
                      : '❌ 아쉬워!'}
              </p>
              {right && (
                <p className="mt-1 text-xl font-black text-amber-300">
                  🆙 레벨 +1! · 🏆 랭킹 점수 +5%{stage === 'final' ? ' · 한 판 더!! 🎁' : ''}
                </p>
              )}
              {right && (
                <p className="mt-1 text-base font-bold text-orange-200">레벨이 높아야 다른 곤충들을 밀어내고 높은 순위를 차지할 수 있어!!! 🏆</p>
              )}
              {!right && question.wrongNote?.[picked!] && <p className="mt-2 text-slate-200">{question.wrongNote[picked!]}</p>}
              <p className="mt-2 text-slate-200">{question.explain}</p>
            </div>
          )}

          {answered && (
            <button
              onClick={done}
              className={`font-black text-xl py-4 rounded-2xl ${stage === 'final' && right ? 'btn-sparkle bg-amber-400 text-slate-900' : 'bg-emerald-500 text-slate-900'}`}
            >
              {doneLabel}
            </button>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}

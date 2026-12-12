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
import { CREATURE } from '@/lib/theme';

/** ⏳ 한 문제 제한시간 (12/4 Jin: "5분이라 거의 상관없지만 시간이 흐르는 게 보이면 조금 더 긴장") — 숫자는 안 보여주고 줄어드는 바만 */
export const QUIZ_TIME_MS = 5 * 60_000;

/**
 * 🌿 퀴즈 바탕 = 초록. 단계가 높아질수록 짙어진다 (12/4 Jin "너무 검은 배경, 초록 계열로 · 단계가 높을수록 짙게").
 * 시작(밝은 초록) → 쉬어가는(숲 초록) → 마지막(깊은 숲). 맨 처음 안내 장은 시작 색.
 */
const STAGE_BG: Record<QuizStage, string> = {
  start: 'linear-gradient(180deg, #22c55e 0%, #16a34a 45%, #15803d 100%)',
  mid: 'linear-gradient(180deg, #16a34a 0%, #15803d 45%, #166534 100%)',
  final: 'linear-gradient(180deg, #166534 0%, #14532d 45%, #052e16 100%)',
};

/** 🎨 보기 3개마다 다른 색 (12/4 Jin "문항 색과 글씨색도 조금 다르면 재미있을 것") — 하늘 · 노랑 · 분홍 */
const OPTION_TONES = [
  { card: 'bg-sky-100 border-sky-300 text-sky-950', dot: 'bg-sky-500 text-white' },
  { card: 'bg-amber-100 border-amber-300 text-amber-950', dot: 'bg-amber-500 text-white' },
  { card: 'bg-pink-100 border-pink-300 text-pink-950', dot: 'bg-pink-500 text-white' },
];

/** 정답일 때 반짝이 자리 (가장자리 위주 — 글씨를 안 가리게) */
const QUIZ_SPARKLES = ['6%,6%', '88%,9%', '4%,34%', '92%,40%', '7%,62%', '90%,70%', '14%,90%', '80%,92%', '50%,3%'];

const HEAD: Record<QuizStage, { title: string; sub: string }> = {
  start: { title: '🎓 시작 퀴즈!', sub: '맞추면 레벨 +1! 천천히 읽어봐' },
  mid: { title: '🎓 쉬어가는 퀴즈!', sub: '맞추면 레벨 +1! 다음 배틀 전에 한 문제' },
  final: { title: '🔥 마지막 퀴즈!', sub: '조금 어려워! 맞추면 레벨 +1 에 한 판 더!' },
};

export default function QuizPopup({
  question,
  stage,
  intro = false,
  reward = 'level',
  onDone,
}: {
  question: QuizQuestion;
  stage: QuizStage;
  intro?: boolean;
  /** 'boost' = 🏫 체험용: 맞추면 레벨 대신 ⚔️ 공격력 / 🛡️ 수비력 +1 을 아이가 고른다 (12/13 Jin) */
  reward?: 'level' | 'boost';
  onDone: (entry: QuizLogEntry) => void;
}) {
  const boostMode = reward === 'boost';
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
  const head = boostMode ? { ...HEAD[stage], sub: '맞추면 ⚔️ 공격력이나 🛡️ 수비력 +1! 천천히 읽어봐' } : HEAD[stage];

  function pick(i: number) {
    if (answered) return;
    unlockAudio(['next', 'lose', 'levelUp']);
    setPicked(i);
    playSound(i === question.answer ? 'levelUp' : 'lose');
  }
  function done(boost?: 'atk' | 'def') {
    playSound('next');
    onDone({ id: question.id, stage, picked: picked!, correct: right, at: new Date().toISOString(), ...(boost ? { boost } : {}) });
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
    <div data-quiz data-quiz-open={timing ? '' : undefined} className="fixed inset-0 z-[95] overflow-y-auto overflow-x-hidden text-white" style={{ wordBreak: 'keep-all', background: STAGE_BG[showIntro ? 'start' : stage] }}>
      {/* 🌟 정답이면 골드·다이아 카드처럼 뒤에서 빛이 돈다 (12/4 Jin "골드카드 실버카드 뒤에서 빛나는 것처럼") — 마지막 퀴즈는 더 크게.
          🔅 같은 날 "너무 반짝여, 30% 줄여줘" → 햇살·반짝이 70%, 후광도 30% 약하게 (globals.css quiz-aura-*) */}
      {right && (
        <div className="fixed inset-0 overflow-hidden pointer-events-none" style={{ opacity: 0.7 }} aria-hidden>
          <div className="bonus-rays" style={{ top: '38%' }} />
          {QUIZ_SPARKLES.map((p, i) => (
            <span
              key={p}
              className={`bonus-sparkle absolute ${stage === 'final' ? 'text-4xl' : 'text-3xl'}`}
              style={{ left: p.split(',')[0], top: p.split(',')[1], animationDelay: `${i * 0.2}s` }}
            >
              {i % 3 === 1 ? '⭐' : '✨'}
            </span>
          ))}
        </div>
      )}
      {showIntro ? (
        // 📣 맨 처음 퀴즈 전 안내 (12/4 Jin)
        <div className="max-w-md mx-auto min-h-full px-6 py-8 flex flex-col justify-center items-center gap-5 text-center">
          <p className="text-7xl">🎓</p>
          <h2 className="text-[1.75rem] leading-tight font-black text-yellow-200 drop-shadow">이제 {CREATURE} 퀴즈가 나와!</h2>
          <div className="w-full rounded-3xl border-2 border-yellow-200 bg-black/25 px-5 py-5 animate-pop">
            <p className="text-2xl font-black text-white">퀴즈를 맞추면</p>
            {boostMode ? (
              <>
                <p className="mt-1 text-[1.75rem] leading-tight font-black text-amber-300">⚔️ 공격력이나 🛡️ 수비력</p>
                <p className="text-[2rem] leading-tight font-black text-amber-300">+1 올려줄게!</p>
                <p className="mt-3 text-lg font-black text-white">둘 중에 하나를 네가 골라!</p>
                <p className="text-xl font-black text-orange-300">🏆 토너먼트에서 더 강해져!!</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-[2rem] leading-tight font-black text-amber-300">🆙 레벨이 1씩 올라!</p>
                <p className="mt-1 text-xl font-black text-sky-200">🏆 랭킹 점수도 더 받아!</p>
                <p className="mt-3 text-lg font-black text-white">레벨이 높아야 다른 {CREATURE}들을 밀어내고</p>
                <p className="text-xl font-black text-orange-300">🏆 높은 순위를 차지할 수 있어!!!</p>
              </>
            )}
          </div>
          <div className="w-full rounded-2xl bg-black/25 px-5 py-4">
            <p className="text-lg font-bold text-white">어렵진 않으니까</p>
            <p className="mt-1 text-xl font-black text-pink-200">👩‍👦 주변에 엄마 아빠가 있으면 꼭 물어보면서</p>
            <p className="mt-1 text-xl font-black text-lime-200">천천히 해! 🐢</p>
          </div>
          <button
            onClick={() => {
              unlockAudio(['next', 'lose', 'levelUp']);
              playSound('next');
              setShowIntro(false);
            }}
            className="w-full bg-yellow-300 text-green-950 font-black text-2xl py-5 rounded-2xl shadow-lg"
          >
            퀴즈 풀기! →
          </button>
        </div>
      ) : (
        <div className="relative max-w-md mx-auto min-h-full px-5 py-6 flex flex-col justify-center gap-4">
          <header className="text-center">
            <p className={`text-2xl font-black drop-shadow ${stage === 'final' ? 'text-orange-300' : 'text-yellow-200'}`}>{head.title}</p>
            <p className="mt-1 text-sm text-white/85">{head.sub}</p>
            <h2 className="mt-4 text-[1.6rem] leading-tight font-black drop-shadow">{question.question}</h2>
          </header>

          <div className="flex flex-col gap-3">
            {question.options.map((opt, i) => {
              const isAnswer = i === question.answer;
              const isPicked = i === picked;
              const look = OPTION_TONES[i % OPTION_TONES.length];
              const tone = !answered
                ? `${look.card} shadow-md active:scale-[0.98] transition-transform`
                : isAnswer
                  ? 'bg-emerald-300 border-white text-emerald-950 shadow-lg ring-4 ring-white/60'
                  : isPicked
                    ? 'bg-rose-300 border-rose-500 text-rose-950'
                    : `${look.card} opacity-40`;
              const dot = !answered ? look.dot : isAnswer || isPicked ? 'bg-white' : look.dot;
              // 맞춘 보기는 겉 상자에 후광을 단다 (버튼 자체에 달면 빛줄기가 버튼 바탕 위로 그려진다)
              const glow = right && isAnswer ? `aura ${stage === 'final' ? 'aura-diamond' : 'aura-gold'} rounded-2xl quiz-right-pop` : '';
              return (
                <div key={i} className={glow}>
                <button
                  onClick={() => pick(i)}
                  disabled={answered}
                  className={`w-full text-left border-2 rounded-2xl px-4 py-4 text-lg font-bold flex items-start gap-3 ${tone}`}
                >
                  <span className={`shrink-0 w-8 h-8 rounded-full font-black flex items-center justify-center text-base ${dot}`}>
                    {answered && isAnswer ? '⭕' : answered && isPicked ? '❌' : `${i + 1}`}
                  </span>
                  <span>{opt}</span>
                </button>
                </div>
              );
            })}
          </div>

          {/* ⏳ 줄어드는 시간 바 — 숫자 없이 (12/4 Jin). 답을 고르면 그 자리에서 멈춘다. */}
          {!showIntro && (
            <div className="flex items-center gap-2" aria-label="남은 시간">
              <span className={`text-lg ${answered ? '' : 'quiz-hourglass'}`}>⏳</span>
              <div className="relative h-3.5 flex-1 overflow-hidden rounded-full bg-black/30 border border-white/25">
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
            <div className={`rounded-2xl p-4 animate-pop bg-black/30 border-2 ${right ? 'border-yellow-200 quiz-right-box' : 'border-amber-300'}`}>
              <p className={`text-2xl font-black ${right ? '' : 'text-amber-300'}`}>
                {right
                  ? <>⭕ <span className="bonus-title text-[1.9rem]">정답!</span></>
                  : timedOut
                    ? `⏰ 시간이 다 됐어!${stage === 'final' ? ' 이번 게임은 여기까지' : ''}`
                    : stage === 'final'
                      ? '❌ 아쉬워! 이번 게임은 여기까지'
                      : '❌ 아쉬워!'}
              </p>
              {right && boostMode && (
                <p className="mt-1 text-xl font-black text-yellow-200">🎁 ⚔️ 공격력이나 🛡️ 수비력 중에 하나를 +1 올려줄게! 아래에서 골라!</p>
              )}
              {right && !boostMode && (
                <p className="mt-1 text-xl font-black text-yellow-200">
                  🆙 레벨 +1! · 🏆 랭킹 점수 +5%{stage === 'final' ? ' · 한 판 더!! 🎁' : ''}
                </p>
              )}
              {right && !boostMode && (
                <p className="mt-1 text-base font-bold text-orange-200">레벨이 높아야 다른 {CREATURE}들을 밀어내고 높은 순위를 차지할 수 있어!!! 🏆</p>
              )}
              {!right && question.wrongNote?.[picked!] && <p className="mt-2 text-white">{question.wrongNote[picked!]}</p>}
              <p className="mt-2 text-white">{question.explain}</p>
            </div>
          )}

          {answered && right && boostMode && (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => done('atk')} className="btn-sparkle bg-rose-400 text-slate-900 font-black text-xl py-4 rounded-2xl shadow-lg">
                ⚔️ 공격력 +1
                <span className="block text-sm font-bold">세게 때려!</span>
              </button>
              <button onClick={() => done('def')} className="btn-sparkle bg-sky-300 text-slate-900 font-black text-xl py-4 rounded-2xl shadow-lg">
                🛡️ 수비력 +1
                <span className="block text-sm font-bold">덜 아파!</span>
              </button>
            </div>
          )}
          {answered && !(right && boostMode) && (
            <button
              onClick={() => done()}
              className={`font-black text-xl py-4 rounded-2xl ${stage === 'final' && right ? 'btn-sparkle bg-amber-400 text-slate-900' : 'bg-yellow-300 text-green-950 shadow-lg'}`}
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

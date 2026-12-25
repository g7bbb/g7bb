'use client';

import { THEME, creatureEmojiOf, creatureOf, type Theme } from '@/lib/theme';
import { useState } from 'react';
import { bodyPartsFor } from '@/lib/insect-stats';
import { ENVIRONMENTS } from '@/lib/environments';
import { STAT_TYPES, USE_STAT_TYPES } from '@/lib/stat-types';

interface Slide {
  emoji: string;
  title: string;
  description: string;
  /** 설명 아래 한 줄 더 (노란 글씨로 강조) */
  note?: string;
  visual?: React.ReactNode;
}

// 🔁 11/20 Jin (인천): 7장 → 4장. "종이에 그려" 는 뺐다 (그림을 다 그리고 QR 을 찍어야 여기 온다).
// 🦖🐞 12/10: 고른 주제 글자로
function slidesFor(theme: Theme): Slide[] {
  const CREATURE = creatureOf(theme);
  const BODY_PARTS = bodyPartsFor(theme);
  return [
  {
    emoji: '✏️',
    title: `${CREATURE} 종류 · 사는 곳 · 나이를 골라!`,
    description: `어떤 ${CREATURE}인지, 어디서 살던 ${CREATURE}인지,\n얼마나 자란 ${CREATURE}인지 골라줘.`,
    visual: (
      <div className="grid grid-cols-3 gap-2 w-full">
        {ENVIRONMENTS.map((e) => (
          <div key={e.key} className="bg-slate-800 rounded-xl py-2 text-xs font-semibold">
            {e.emoji} {e.label}
          </div>
        ))}
      </div>
    ),
  },
  // ⚔️🛡️🧠🍀 12/25: 숫자 고르기 대신 타입 4개 (lib/stat-types.ts) — USE_STAT_TYPES 가 false 면 예전 장
  USE_STAT_TYPES
    ? {
        emoji: '🔀',
        title: '타입을 하나 골라!',
        description: '공격형 · 방어형 · 지능형 · 럭키가이형!\n타입끼리 서로 이기고 지는 상성이 있어!',
        note: '⚔️ → 🧠 → 🍀 → 🛡️ → ⚔️ (화살표 쪽이 이겨!)',
        visual: (
          <div className="grid grid-cols-2 gap-2 w-full">
            {STAT_TYPES.map((t) => (
              <div key={t.key} className="bg-slate-800 rounded-xl py-2 text-sm font-bold">
                {t.emoji} {t.label}
              </div>
            ))}
          </div>
        ),
      }
    : {
    emoji: '💪',
    title: '몸의 힘: 1~5점!',
    description: '점수가 높을수록 크고 멋지게 그려져!',
    note: '전부 5점이면 오히려 약해질 수 있어!',
    visual: (
      <div className="flex flex-col gap-2 w-full">
        {BODY_PARTS.slice(0, 3).map((part, i) => (
          <div key={part.key} className="bg-slate-800 rounded-xl px-3 py-2 text-left">
            <div className="text-xs mb-1">{part.label}</div>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((v) => (
                <div
                  key={v}
                  className={`flex-1 h-4 rounded ${
                    v <= 5 - i ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    ),
  },
  {
    emoji: '📸',
    title: '그림을 찍으면 변신!',
    description: `진짜 같은 ${CREATURE}으로 변신하면\n바로 배틀하러 가자! ⚔️`,
  },
  {
    emoji: '🏅',
    title: '뱃지를 모아봐!',
    description: '뱃지를 모을수록\n멋진 선물을 받을 수 있어!!',
    visual: (
      <div className="flex justify-center gap-2 text-3xl">
        <span>🥇</span>
        <span>✨</span>
        <span>💨</span>
        <span>👑</span>
        <span>🎡</span>
      </div>
    ),
  },
  ];
}

export default function HowTo({ onClose, theme = THEME }: { onClose: () => void; theme?: Theme }) {
  const SLIDES = slidesFor(theme);
  const CREATURE = creatureOf(theme);
  const CREATURE_EMOJI = creatureEmojiOf(theme);
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  return (
    // 10/3 Jin: "설명 중 뒤로 넘어가기 버튼이 없어, 건너뛰기밖에" — 장이 길면 아래 버튼이 화면 밖으로 밀려났다.
    // → 가운데만 스크롤되고, 아래 이전/다음 버튼은 항상 화면 안에 붙어 있게. 위에도 ← 이전.
    <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col h-[100dvh]">
      <div className="flex justify-between items-center p-3 shrink-0">
        {index > 0 ? (
          <button onClick={() => setIndex(index - 1)} className="text-slate-200 font-bold text-base px-3 py-1.5 rounded-xl bg-slate-800">
            ← 이전
          </button>
        ) : (
          <span />
        )}
        <span className="text-sm text-slate-400 font-bold">
          {index + 1} / {SLIDES.length}
        </span>
        <button onClick={onClose} className="text-slate-400 text-sm px-3 py-1">
          건너뛰기 ✕
        </button>
      </div>

      {/* 10/3 Jin: "모두 거기서 누르려고 노력중이더라" → 설명 칸이라는 걸 장마다 크게 알려준다 */}
      {/* 11/20 Jin: "다들 잘 못 보더라" → 노란 바탕 · 빨간 큰 글씨(1.5배, 폰에선 두 줄) */}
      <div className="mx-4 shrink-0 rounded-2xl border-4 border-amber-200 bg-amber-400 px-4 py-3 text-center shadow-lg shadow-amber-500/30" style={{ wordBreak: 'keep-all' }}>
        <p className="text-[min(2.8rem,11.1vw)] leading-tight font-black text-red-700">📖 이건 설명 칸이야!!</p>
        <p className="mt-1 text-lg font-bold text-slate-900">잘 읽어보고 아래 <b className="underline">다음 →</b> 을 눌러!</p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="min-h-full flex flex-col items-center justify-center gap-4 px-8 py-4 text-center" style={{ wordBreak: 'keep-all' }}>
        <div key={`emoji-${index}`} className="text-7xl animate-pop">
          {slide.emoji}
        </div>
        <h2 key={`title-${index}`} className="text-2xl font-bold animate-slide-up">
          {slide.title}
        </h2>
        <p key={`desc-${index}`} className="text-slate-300 whitespace-pre-line animate-slide-up">
          {slide.description}
        </p>
        {slide.note && (
          <p key={`note-${index}`} className="text-amber-300 font-bold text-sm animate-slide-up" style={{ wordBreak: 'keep-all' }}>
            ⚠️ {slide.note}
          </p>
        )}
        {slide.visual && (
          <div key={`visual-${index}`} className="relative w-full max-w-xs animate-slide-up">
            <p className="mb-1 text-xs font-bold text-slate-400">👀 예시 그림 (누르는 곳 아님)</p>
            <div className="pointer-events-none select-none opacity-70 border-2 border-dashed border-slate-600 rounded-2xl p-2">
              {slide.visual}
            </div>
          </div>
        )}
      </div>

      </div>

      <div className="shrink-0 flex flex-col gap-3 pl-6 pr-[4.5rem] pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-slate-800 bg-slate-950">
        <div className="flex justify-center gap-2">
          {SLIDES.map((_, i) => (
            <div
              key={i}
              className={`h-2 rounded-full transition-all ${
                i === index ? 'w-6 bg-emerald-400' : 'w-2 bg-slate-700'
              }`}
            />
          ))}
        </div>

        <div className="flex gap-3">
          {index > 0 && (
            <button
              onClick={() => setIndex(index - 1)}
              className="flex-1 bg-slate-800 text-slate-200 font-bold py-4 rounded-2xl text-lg"
            >
              이전
            </button>
          )}
          <button
            onClick={() => (isLast ? onClose() : setIndex(index + 1))}
            className="flex-[2] bg-emerald-500 text-slate-900 font-bold py-4 rounded-2xl text-lg"
          >
            {isLast ? `${CREATURE} 만들러 가기! ${CREATURE_EMOJI}` : '다음 →'}
          </button>
        </div>
      </div>
    </div>
  );
}

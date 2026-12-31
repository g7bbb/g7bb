'use client';

import { MODE_NOTE, MODE_NOTE_2, PLAY_MODES, type PlayMode } from '@/lib/play-mode';

/** 🐣🦖 처음에 모드 고르기 (12/31 Jin) */
export function ModeSelect({ onPick, hello }: { onPick: (m: PlayMode) => void; hello?: string }) {
  return (
    <main className="max-w-md mx-auto min-h-[100dvh] px-5 py-6 flex flex-col gap-4" style={{ wordBreak: 'keep-all' }}>
      <div className="text-center">
        {hello && <p className="font-bold text-emerald-300">{hello}</p>}
        <h1 className="card-font-title mt-1 text-[2rem] leading-tight">어떤 모드로 할까?</h1>
      </div>
      {PLAY_MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          onClick={() => onPick(m.key)}
          className={`flex-1 max-h-64 min-h-[9.5rem] rounded-3xl px-4 py-5 flex items-center gap-3 text-left active:scale-[0.98] transition ${
            m.key === 'kid' ? 'bg-amber-200 text-amber-950' : 'bg-emerald-400 text-emerald-950'
          }`}
        >
          <span className="text-[3.7rem] leading-none">{m.emoji}</span>
          <span className="flex flex-col gap-1">
            <span className="card-font-title text-[2rem] leading-tight">{m.label}</span>
            <span className="text-lg font-black">{m.age}</span>
            <span className="text-[0.92rem] font-bold leading-snug tracking-tight">
              {m.lines[0]}
              <br />
              {m.lines[1]}
            </span>
          </span>
        </button>
      ))}
      <div className="rounded-2xl border-2 border-amber-400 bg-amber-400/10 px-4 py-4 font-bold leading-relaxed text-amber-50">
        {MODE_NOTE}
        <br />
        <span className="font-black text-yellow-300">{MODE_NOTE_2}</span>
      </div>
    </main>
  );
}

/** 언제든 바꾸는 작은 버튼 두 개 (화면 오른쪽 위) */
export function ModeToggle({ mode, onChange }: { mode: PlayMode; onChange: (m: PlayMode) => void }) {
  return (
    <div className="inline-flex shrink-0 rounded-full bg-slate-950 border border-slate-600 p-0.5" role="group" aria-label="모드 바꾸기">
      {PLAY_MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          aria-pressed={mode === m.key}
          onClick={() => mode !== m.key && onChange(m.key)}
          className={`rounded-full px-3 py-2 text-sm font-black whitespace-nowrap ${
            mode === m.key ? (m.key === 'kid' ? 'bg-amber-200 text-amber-950' : 'bg-emerald-400 text-emerald-950') : 'text-slate-300'
          }`}
        >
          {m.emoji} {m.key === 'kid' ? '어린이' : '보통'}
        </button>
      ))}
    </div>
  );
}

/** 🐣 어린이모드 4단계 막대 */
export function KidSteps({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="flex gap-2" role="img" aria-label={`4단계 중 ${step}단계`}>
      {[1, 2, 3, 4].map((n) => (
        <span key={n} className={`h-3 flex-1 rounded-full ${n <= step ? 'bg-amber-300' : 'bg-slate-700'}`} />
      ))}
    </div>
  );
}

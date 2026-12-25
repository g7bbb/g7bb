'use client';

import { STAT_TYPES, StatTypeKey, statTypeOf, typeWeakTo } from '@/lib/stat-types';
import { THEME, creatureOf, type Theme } from '@/lib/theme';
import StatRadar, { type RadarStats } from './stat-radar';

// ⚔️🛡️🧠🍀 능력치 타입 고르기 (12/25 Jin) — 부위 7칸 1~5점 대신 버튼 4개 중 하나.
// 누르면 위 밸런스 도형이 그 타입 모양으로 바뀌고, 아래에 타입 설명을 크게 보여준다.
export default function StatTypePicker({
  value,
  onPick,
  stats,
  base,
  theme = THEME,
}: {
  value: StatTypeKey | null;
  onPick: (key: StatTypeKey) => void;
  stats: RadarStats;
  base: RadarStats;
  theme?: Theme;
}) {
  const picked = statTypeOf(value);
  const beats = picked ? statTypeOf(picked.beats) : null;
  const weak = picked ? typeWeakTo(picked.key) : null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base font-black text-orange-300">🔀 타입을 하나 골라줘!</p>

      <div className="sticky top-1 z-20">
        <StatRadar theme={theme} stats={stats} base={base} variant="type" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        {STAT_TYPES.map((t) => {
          const on = value === t.key;
          return (
            <button
              key={t.key}
              type="button"
              data-stat-type={t.key}
              onClick={() => onPick(t.key)}
              className={`rounded-2xl px-2 py-3 font-black transition ${
                on
                  ? 'bg-orange-500 text-slate-950 ring-4 ring-orange-200 scale-[1.03]'
                  : 'bg-slate-800 text-slate-100 border-2 border-slate-600'
              }`}
            >
              <span className="block text-3xl leading-none">{t.emoji}</span>
              <span className="block text-lg mt-1">{t.label}</span>
              <span className={`block text-xs font-bold mt-0.5 ${on ? 'text-slate-900' : 'text-slate-400'}`}>{t.short}</span>
            </button>
          );
        })}
      </div>

      {picked ? (
        <div className="rounded-2xl border-2 border-orange-400 bg-orange-950/60 px-4 py-3 text-center" style={{ wordBreak: 'keep-all' }}>
          <p className="text-2xl font-black text-orange-300">
            {picked.emoji} {picked.label}
          </p>
          <p className="mt-1 text-xl font-bold leading-snug text-slate-50">{picked.desc}</p>
          {beats && weak && (
            <p className="mt-2 text-base font-bold leading-snug">
              <span className="text-emerald-300">
                💪 {beats.emoji}{beats.label}을 이겨! ({picked.beatsWhy})
              </span>
              <br />
              <span className="text-rose-300">
                😰 {weak.emoji}{weak.label}한테는 약해!
              </span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-center text-base font-bold text-slate-300" style={{ wordBreak: 'keep-all' }}>
          👆 버튼을 누르면 내 {creatureOf(theme)}의 힘이 바뀌어!
          <br />
          ⚔️ → 🧠 → 🍀 → 🛡️ → ⚔️ (화살표 쪽이 이겨)
        </p>
      )}
    </div>
  );
}

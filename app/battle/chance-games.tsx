'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { TimingTier } from '@/lib/special-moves';
import { playTap } from '@/lib/sfx';
import { sapReadyMs } from '@/lib/pace';
import {
  RHYTHM_FALL_MS,
  RHYTHM_GOOD_MS,
  RHYTHM_LANES,
  RHYTHM_NOTES,
  SAP_MIN_GAP_MS,
  SAP_MS,
  SAP_READY_MS,
  SAP_TAPS,
  makeRhythmChart,
  rhythmEndMs,
  rhythmHitScore,
  rhythmTier,
  sapTier,
} from '@/lib/chance-games';

// 🎮 필살기 미니게임 ②③ (2026-11-28 Jin, 부산). 규칙·숫자는 lib/chance-games.ts.
// ① 타이밍 고리는 app/battle/page.tsx 에 원래 있던 그대로.
//
// 그림은 CSS 가 그리고(음표 떨어지기·시간 막대) JS 는 "언제 눌렀나" 만 본다 — 고리와 같은 이유(폰에서 버벅이면 게임이 안 됨).
// 시간은 화면에 실제로 그려진 뒤(requestAnimationFrame 두 번)부터 잰다 — 이것도 고리와 같은 이유.

function afterPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

// ── 🎵 리듬 게이지 ─────────────────────────────────────────
/** 판정선 높이 (위에서 %). globals.css 의 `rhythm-fall`(-10% → 105%, 1.25배 시간) 과 짝 — 0.8 지점이 82%. */
const RHYTHM_LINE_PCT = 82;
const LANE_COLORS = ['from-sky-300 to-sky-500', 'from-amber-200 to-amber-400', 'from-pink-300 to-pink-500'];
/** 🦖 내려오는 음표 안 그림 (12/6 Jin "사슴 말고 공룡으로" — 전엔 기술 이모지라 사슴벌레가 🦌 사슴으로 보였다) */
const RHYTHM_NOTE = '🦖';

export function RhythmGame({ onDone }: { emoji?: string; onDone: (tier: TimingTier | null) => void }) {
  const chart = useMemo(() => makeRhythmChart(), []);
  const start = useRef(0);
  const ready = useRef(false);
  const done = useRef(false);
  const anyPress = useRef(false);
  const scores = useRef<number[]>(chart.map(() => -1));
  const [hits, setHits] = useState<Record<number, number>>({});
  const [gauge, setGauge] = useState(0);
  const [flash, setFlash] = useState<{ lane: number; id: number } | null>(null);
  const [pops, setPops] = useState<{ id: number; lane: number; score: number }[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  function finish() {
    if (done.current) return;
    done.current = true;
    const total = scores.current.reduce((s, v) => s + Math.max(0, v), 0) / RHYTHM_NOTES;
    // 한 번도 안 눌렀으면 필살기를 안 쓴 것 (고리를 안 누른 것과 같게). 눌렀으면 다 놓쳐도 필살기는 나간다.
    onDoneRef.current(anyPress.current ? rhythmTier(total) : null);
  }

  useEffect(() => {
    let timer = 0;
    void afterPaint().then(() => {
      start.current = performance.now();
      ready.current = true;
      timer = window.setTimeout(finish, rhythmEndMs(chart));
    });
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function press(lane: number) {
    if (!ready.current || done.current) return;
    const t = performance.now() - start.current;
    anyPress.current = true;
    setFlash({ lane, id: t });
    // 이 줄에서 아직 안 친 음표 중 판정선에 제일 가까운 것
    let best = -1;
    let bestOff = Infinity;
    chart.forEach((n, i) => {
      if (n.lane !== lane || scores.current[i] >= 0) return;
      const off = Math.abs(t - n.at);
      if (off <= RHYTHM_GOOD_MS && off < bestOff) {
        best = i;
        bestOff = off;
      }
    });
    if (best < 0) return; // 엉뚱한 때 눌러도 벌점 없음 (아이용)
    const score = rhythmHitScore(bestOff);
    scores.current[best] = score;
    setHits((h) => ({ ...h, [best]: score }));
    setGauge(scores.current.reduce((s, v) => s + Math.max(0, v), 0) / RHYTHM_NOTES);
    setPops((p) => [...p.slice(-4), { id: t, lane, score }]);
    playTap(score === 1 ? 1300 : 850);
    if (scores.current.every((v) => v >= 0)) window.setTimeout(finish, 350);
  }

  return (
    <div className="w-full select-none">
      <div className="relative h-64 rounded-2xl overflow-hidden bg-slate-900/90 border border-white/10 grid grid-cols-3">
        {Array.from({ length: RHYTHM_LANES }, (_, lane) => (
          <button
            key={lane}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              press(lane);
            }}
            className={`relative h-full touch-manipulation ${lane > 0 ? 'border-l border-white/10' : ''} ${
              flash?.lane === lane ? 'bg-white/10' : ''
            }`}
            aria-label={`${lane + 1}번 줄`}
          >
            {/* 판정선 위의 과녁 */}
            <span
              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-[72%] h-8 rounded-full border-2 border-white/70 bg-white/5"
              style={{ top: `${RHYTHM_LINE_PCT}%` }}
            />
            {pops
              .filter((p) => p.lane === lane)
              .map((p) => (
                <span
                  key={p.id}
                  className={`absolute left-1/2 -translate-x-1/2 animate-pop text-lg font-black whitespace-nowrap ${
                    p.score === 1 ? 'text-amber-300' : 'text-sky-300'
                  }`}
                  style={{ top: `${RHYTHM_LINE_PCT - 22}%` }}
                >
                  {p.score === 1 ? '✨딱!' : '👍'}
                </span>
              ))}
          </button>
        ))}
        {/* 판정선 */}
        <span
          className="pointer-events-none absolute inset-x-0 h-1 bg-amber-300 shadow-[0_0_14px_rgba(252,211,77,0.9)]"
          style={{ top: `${RHYTHM_LINE_PCT}%` }}
        />
        {/* 내려오는 음표 — CSS 가 그린다. 시작부터 n.at 에 판정선에 닿는다. */}
        {chart.map((n, i) => (
          <span
            key={i}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[22%] h-10 rounded-full bg-gradient-to-b ${LANE_COLORS[n.lane]} shadow-lg flex items-center justify-center text-2xl rhythm-note ${
              hits[i] !== undefined ? 'opacity-0 transition-opacity duration-150' : ''
            }`}
            style={{
              left: `${(n.lane + 0.5) * (100 / RHYTHM_LANES)}%`,
              animationDuration: `${RHYTHM_FALL_MS * 1.25}ms`,
              animationDelay: `${n.at - RHYTHM_FALL_MS}ms`,
            }}
          >
            {RHYTHM_NOTE}
          </span>
        ))}
      </div>
      {/* 게이지 — 가득 차면 필살기가 세진다 */}
      <div className="mt-2 flex items-center gap-2">
        <span className="text-xs font-black text-amber-300 shrink-0">⚡ 게이지</span>
        <div className="relative flex-1 h-3 rounded-full bg-slate-700 overflow-hidden">
          <div className="h-full bg-gradient-to-r from-amber-300 to-rose-400 transition-all duration-200" style={{ width: `${Math.round(gauge * 100)}%` }} />
          {[30, 58, 82].map((m) => (
            <span key={m} className="absolute top-0 bottom-0 w-px bg-white/60" style={{ left: `${m}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── 🍯 수액 연타 ───────────────────────────────────────────
/**
 * 누르는 자리 그림 (12/4 Jin "꿀단지도 좋지만 나무에서 수액이 나오는 화면이 좋겠어") —
 * 'tree' = 참나무 줄기 사진(public/minigame/sap-tree.jpg, Jin 사진 위아래 뒤집음) 위로 누를수록 금빛 수액이 차오르고 흘러내림 · 'honey' = 원래 꿀단지.
 * ⚠️ 지금 사진은 Jin 이 "다른 걸로 줄게" 한 임시 사진 — 바꿀 땐 파일만 갈아끼우고, 상처 자리가 다르면 SAP_WOUND 만.
 */
/** 'egg' = 🥚 공룡 알 깨우기 (12/11 Jin "공룡 버전은 수액 말고, 연타하면 공룡이 깨어나는 거") — 공룡 아이에게만 (battle page 가 isDinoSpecies 로 고름) */
export type SapLook = 'tree' | 'honey' | 'egg';
export const SAP_LOOK: SapLook = 'tree'; // 12/4 Jin "나무로 바꿔서 하자"
/** 사진에서 수액이 나오는 자리 (가로·세로 %) */
const SAP_WOUND = { x: 50, y: 22 };

export function SapGame({ attack, onDone, look = SAP_LOOK }: { attack: boolean; onDone: (tier: TimingTier | null) => void; look?: SapLook }) {
  const [phase, setPhase] = useState<'ready' | 'go' | 'end'>('ready');
  const [taps, setTaps] = useState(0);
  const tapsRef = useRef(0);
  const last = useRef(0);
  const goRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    // 🐢 집에서 게임은 줄이기 전처럼 읽을 시간 1.4초 (lib/pace.ts) — 누르는 4초는 그대로
    const sapReady = sapReadyMs(SAP_READY_MS); // 🐌 무제한 ×1.2 (12/27)
    const t1 = window.setTimeout(() => {
      void afterPaint().then(() => {
        goRef.current = true;
        setPhase('go');
      });
    }, sapReady);
    const t2 = window.setTimeout(() => {
      goRef.current = false;
      setPhase('end');
      onDoneRef.current(tapsRef.current > 0 ? sapTier(tapsRef.current) : null); // 한 번도 안 누르면 필살기를 안 쓴 것
    }, sapReady + SAP_MS + 60);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  function press() {
    if (!goRef.current) return;
    const now = performance.now();
    if (now - last.current < SAP_MIN_GAP_MS) return;
    last.current = now;
    tapsRef.current += 1;
    setTaps(tapsRef.current);
    playTap(500 + Math.min(tapsRef.current, 30) * 25);
  }

  const power = Math.min(1, taps / SAP_TAPS.perfect);
  // 보여주기용 HP: 공격이면 상대 HP 가 깎이고, 수비면 내 HP 가 찬다 (진짜 승패는 등급으로 계산)
  const hp = attack ? Math.round(100 - power * 60) : Math.round(40 + power * 60);
  const hatched = taps >= SAP_TAPS.perfect; // 🥚 퍼펙트 = 공룡이 깨어남
  const marks = [SAP_TAPS.good, SAP_TAPS.great, SAP_TAPS.perfect].map((v) => Math.round((v / SAP_TAPS.perfect) * 100));

  return (
    <div className="w-full select-none">
      {/* 시간 막대 */}
      <div className="h-2 rounded-full bg-slate-700 overflow-hidden">
        {phase !== 'ready' && <div className="h-full bg-emerald-400 sap-timer" style={{ animationDuration: `${SAP_MS}ms` }} />}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className={`text-sm font-black shrink-0 ${attack ? 'text-rose-300' : 'text-emerald-300'}`}>
          {attack ? '💥 상대 HP' : '💚 내 HP'}
        </span>
        <div className="flex-1 h-3 rounded-full bg-slate-700 overflow-hidden">
          <div className={`h-full transition-all duration-150 ${attack ? 'bg-rose-500' : 'bg-emerald-400'}`} style={{ width: `${hp}%` }} />
        </div>
      </div>

      {/* 📣 12/5 Jin: 처음에 크게 — 몇 번 누르면 작아지고 아래 "마구마구 눌러!!" 만 */}
      {/* 자리는 늘 같은 높이 — 글씨가 바뀌어도 나무가 손가락 밑에서 움직이지 않게 */}
      <p className="sap-shout mt-3 flex min-h-[5.8rem] items-center justify-center text-center text-[2.3rem] font-black leading-tight text-amber-300" style={{ wordBreak: 'keep-all' }}>
        {look === 'egg' && hatched ? (
          <span>
            🦖 깨어났다!!!!
            <br />더 눌러서 힘내!
          </span>
        ) : taps < 3 ? (
          look === 'egg' ? (
            <span>
              🥚 공룡을 깨우려면
              <br />막 눌러야해!!!!
            </span>
          ) : (
            <span>
              🍯 수액을 먹으려면
              <br />막 눌러야해!!!!
            </span>
          )
        ) : (
          <span>🔥 더더더 눌러!!!!</span>
        )}
      </p>

      {look === 'egg' ? (
        <EggButton taps={taps} power={power} hatched={hatched} showCount={phase === 'go'} onPress={press} />
      ) : look === 'tree' ? (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            press();
          }}
          className="relative mx-auto mt-3 block h-[15.6rem] w-[15.6rem] touch-manipulation"
          aria-label="수액 연타"
        >
          {/* 🌳 나무 줄기 — 누를 때마다 톡 튐 */}
          <span
            key={taps}
            className={`absolute inset-0 overflow-hidden rounded-[2rem] border-4 border-amber-500/80 bg-cover bg-center shadow-[0_0_32px_rgba(245,158,11,0.55)] ${
              taps > 0 ? 'sap-bump' : 'animate-pulse'
            }`}
            style={{ backgroundImage: 'url(/minigame/sap-tree.jpg)' }}
          />
          <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]">
            {/* 🍯 상처에서 번지는 수액 — 누를수록 커지고 진해짐 (12/5 Jin "더 찐하게": 처음부터 진하게 + 꿀빛 줄기) */}
            <span
              className="sap-glow absolute rounded-[50%] transition-all duration-150"
              style={{
                left: `${SAP_WOUND.x}%`,
                top: `${SAP_WOUND.y}%`,
                width: `${26 + power * 22}%`,
                height: `${16 + power * 38}%`,
                opacity: 0.75 + power * 0.25,
              }}
            />
            {/* 상처에서 아래로 흘러내린 수액 줄기 — 누를수록 길어짐 */}
            <span
              className="sap-run absolute transition-all duration-150"
              style={{ left: `${SAP_WOUND.x}%`, top: `${SAP_WOUND.y + 8}%`, height: `${10 + power * 62}%` }}
            />
            {/* 💧 흘러내리는 수액 방울 (최근 6번 누른 만큼) */}
            {[taps, taps - 1, taps - 2, taps - 3, taps - 4, taps - 5]
              .filter((n) => n > 0)
              .map((n) => (
                <span
                  key={n}
                  className="sap-drip absolute rounded-full"
                  style={{ left: `${SAP_WOUND.x - 14 + ((n * 37) % 28)}%`, top: `${SAP_WOUND.y + 6}%` }}
                />
              ))}
          </span>
          {phase === 'go' && (
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/85 px-3 py-0.5 text-2xl font-black text-white tabular-nums">
              {taps}
            </span>
          )}
        </button>
      ) : (
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          press();
        }}
        className="relative mx-auto mt-3 flex h-48 w-48 items-center justify-center rounded-full touch-manipulation"
        aria-label="수액 연타"
      >
        <span
          key={taps}
          className={`absolute inset-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fde68a,#f59e0b_55%,#92400e)] shadow-[0_0_40px_rgba(245,158,11,0.7)] ${
            taps > 0 ? 'sap-bump' : 'animate-pulse'
          }`}
        />
        <span className="relative text-7xl drop-shadow-lg">🍯</span>
        {phase === 'go' && (
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/80 px-3 py-0.5 text-2xl font-black text-white tabular-nums">
            {taps}
          </span>
        )}
      </button>
      )}

      <p className="mt-2 text-center text-2xl font-black">
        {phase === 'ready' ? (
          <span className="text-slate-200 animate-pulse">준비… {look === 'egg' ? '🥚' : look === 'tree' ? '🌳' : '🍯'}</span>
        ) : phase === 'go' ? (
          <span className="text-amber-300">마구마구 눌러!!</span>
        ) : (
          <span className="text-slate-300">끝!</span>
        )}
      </p>
      {/* 파워 막대 — 굿·퍼펙트 눈금 */}
      <div className="relative mt-1 h-3 rounded-full bg-slate-700 overflow-hidden">
        <div className="h-full bg-gradient-to-r from-amber-300 to-orange-500 transition-all duration-150" style={{ width: `${power * 100}%` }} />
        {marks.map((m) => (
          <span key={m} className="absolute top-0 bottom-0 w-px bg-white/70" style={{ left: `${Math.min(99.5, m)}%` }} />
        ))}
      </div>
      <p className="mt-0.5 flex justify-between text-[0.8rem] font-bold text-slate-300">
        <span>천천히</span>
        <span>👍 굿</span>
        <span>✨ 퍼펙트</span>
      </p>
    </div>
  );
}

// ── 🥚 공룡 알 깨우기 (12/11 Jin) ─────────────────────────────
// 흙 둥지에 묻힌 공룡 알을 연타 → 누를 때마다 알이 흔들리고 껍질 조각이 튀고, 금이 점점 길어지며 안에서 빛이 샌다.
// 굿(10번)·그레이트(19번)에서 금이 가지를 치고, 퍼펙트(28번)에서 윗껍질이 튀어 날아가며 아기 공룡이 쑥 올라온다.
// 등급·숫자는 수액과 똑같다(SAP_TAPS) — 그림만 다르다. 그림 파일 없이 SVG + 이모지.
const EGG_PATH = 'M100 18 C150 18 176 108 176 150 C176 202 142 232 100 232 C58 232 24 202 24 150 C24 108 50 18 100 18 Z';
/** 금 가는 자리 (알 가운데를 가로지르는 지그재그) — 윗껍질/아랫껍질을 이 선으로 나눈다 */
const EGG_CRACK = [
  [20, 128], [44, 112], [62, 134], [82, 108], [102, 132], [120, 106], [140, 130], [158, 110], [180, 126],
];
const EGG_CRACK_D = 'M' + EGG_CRACK.map(([x, y]) => `${x} ${y}`).join(' L');
const EGG_TOP_CLIP = `0,0 200,0 200,${EGG_CRACK[EGG_CRACK.length - 1][1]} ` + [...EGG_CRACK].reverse().map(([x, y]) => `${x},${y}`).join(' ') + ` 0,${EGG_CRACK[0][1]}`;
const EGG_BOTTOM_CLIP = `0,${EGG_CRACK[0][1]} ` + EGG_CRACK.map(([x, y]) => `${x},${y}`).join(' ') + ` 200,${EGG_CRACK[EGG_CRACK.length - 1][1]} 200,240 0,240`;
/** 굿·그레이트에서 생기는 잔금 */
const EGG_BRANCH_GOOD = 'M82 108 L76 88 L84 72 M120 106 L128 90';
const EGG_BRANCH_GREAT = 'M62 134 L56 156 L66 172 M140 130 L148 152 L140 168 M102 132 L104 150';

function EggShell({ part, uid }: { part: 'top' | 'bottom'; uid: string }) {
  const clipId = `${uid}-${part}`;
  const gradId = `${uid}-g-${part}`;
  return (
    <svg viewBox="0 0 200 240" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
      <defs>
        <clipPath id={clipId}>
          <polygon points={part === 'top' ? EGG_TOP_CLIP : EGG_BOTTOM_CLIP} />
        </clipPath>
        <radialGradient id={gradId} cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="55%" stopColor="#f5deb3" />
          <stop offset="100%" stopColor="#b08850" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <path d={EGG_PATH} fill={`url(#${gradId})`} stroke="#7c5a2e" strokeWidth="3" />
        {/* 공룡 알 점박이 */}
        <ellipse cx="70" cy="70" rx="11" ry="8" fill="#65a30d" opacity="0.55" />
        <ellipse cx="128" cy="58" rx="8" ry="6" fill="#65a30d" opacity="0.5" />
        <ellipse cx="146" cy="96" rx="12" ry="9" fill="#4d7c0f" opacity="0.5" />
        <ellipse cx="58" cy="170" rx="13" ry="9" fill="#4d7c0f" opacity="0.5" />
        <ellipse cx="120" cy="190" rx="10" ry="8" fill="#65a30d" opacity="0.55" />
        <ellipse cx="150" cy="160" rx="7" ry="6" fill="#65a30d" opacity="0.5" />
        <ellipse cx="96" cy="150" rx="6" ry="5" fill="#4d7c0f" opacity="0.45" />
        {/* 윗부분 반짝 */}
        <ellipse cx="72" cy="52" rx="14" ry="22" fill="#ffffff" opacity="0.35" transform="rotate(-20 72 52)" />
      </g>
    </svg>
  );
}

function EggButton({ taps, power, hatched, showCount, onPress }: { taps: number; power: number; hatched: boolean; showCount: boolean; onPress: () => void }) {
  const uid = 'egg' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const good = taps >= SAP_TAPS.good;
  const great = taps >= SAP_TAPS.great;
  // 누를 때마다 흔들림 — 애니메이션 이름을 a/b 로 번갈아 바꾸면 다시 처음부터 돈다 (key 로 다시 그리면 깨어나는 연출이 끊김)
  const shake = taps === 0 ? 'egg-idle' : taps % 2 ? 'egg-shake-a' : 'egg-shake-b';
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      className="relative mx-auto mt-3 block h-[15.6rem] w-[15.6rem] touch-manipulation"
      aria-label="공룡 알 연타"
    >
      {/* 🌋 바탕 — 화산 하늘 + 흙바닥 */}
      <span className="absolute inset-0 overflow-hidden rounded-[2rem] border-4 border-lime-500/80 bg-[linear-gradient(180deg,#1e1b4b_0%,#7c2d12_58%,#57351b_60%,#3f2a14_100%)] shadow-[0_0_32px_rgba(132,204,22,0.45)]">
        {/* 저 멀리 화산 */}
        <span className="absolute bottom-[40%] left-[6%] h-0 w-0 border-x-[2.4rem] border-b-[3.2rem] border-x-transparent border-b-[#3b1d0e] opacity-80" />
        <span className="absolute bottom-[40%] right-[4%] h-0 w-0 border-x-[1.8rem] border-b-[2.4rem] border-x-transparent border-b-[#2a150a] opacity-80" />
        {/* 흙 둥지 */}
        <span className="absolute bottom-[6%] left-1/2 h-[26%] w-[78%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse_at_50%_30%,#a16207,#713f12_60%,#422006)]" />
        {/* 깨어나면 뒤에서 빛이 퍼짐 */}
        {hatched && <span className="egg-burst absolute left-1/2 top-[42%] h-[90%] w-[90%] -translate-x-1/2 -translate-y-1/2 rounded-full" />}
      </span>

      {/* 🥚 알 (흔들림은 알 전체에) */}
      <span className={`absolute left-1/2 top-[8%] h-[72%] w-[60%] -translate-x-1/2 ${hatched ? '' : shake}`} style={{ transformOrigin: '50% 92%' }}>
        {/* 금 사이로 새어 나오는 빛 (안쪽 공룡이 꿈틀) */}
        <span
          className="egg-inner-glow absolute left-1/2 top-[50%] h-[36%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ opacity: hatched ? 0 : power * 0.9 }}
        />
        {/* 🦖 아기 공룡 — 아랫껍질 뒤에서 올라온다 */}
        {hatched && (
          <span className="egg-dino-rise absolute left-1/2 top-[6%] -translate-x-1/2 text-[5.2rem] leading-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
            <span className={`inline-block ${taps % 2 ? 'egg-dino-bump-a' : 'egg-dino-bump-b'}`}>🦖</span>
          </span>
        )}
        {/* 윗껍질 — 깨어나면 튀어 날아감 */}
        <span className={`absolute inset-0 ${hatched ? 'egg-top-off' : ''}`}>
          <EggShell part="top" uid={uid} />
        </span>
        {/* 아랫껍질 — 공룡보다 앞 */}
        <span className="absolute inset-0">
          <EggShell part="bottom" uid={uid} />
        </span>
        {/* 금 — 누를수록 길어지고, 굿·그레이트에서 가지를 친다 */}
        {!hatched && (
          <svg viewBox="0 0 200 240" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <path d={EGG_CRACK_D} pathLength={100} fill="none" stroke="#fde047" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray="100" strokeDashoffset={100 - power * 100} opacity={0.25 + power * 0.6} className="transition-all duration-150" />
            <path d={EGG_CRACK_D} pathLength={100} fill="none" stroke="#3f2a14" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray="100" strokeDashoffset={100 - power * 100} className="transition-all duration-150" />
            {good && <path d={EGG_BRANCH_GOOD} fill="none" stroke="#3f2a14" strokeWidth="3" strokeLinecap="round" className="egg-crack-in" />}
            {great && <path d={EGG_BRANCH_GREAT} fill="none" stroke="#3f2a14" strokeWidth="3" strokeLinecap="round" className="egg-crack-in" />}
          </svg>
        )}
      </span>

      {/* 💥 튀는 껍질 조각 (최근 5번 누른 만큼) */}
      <span className="pointer-events-none absolute inset-0">
        {[taps, taps - 1, taps - 2, taps - 3, taps - 4]
          .filter((n) => n > 0)
          .map((n) => (
            <span
              key={n}
              className="egg-chip absolute"
              style={{
                left: `${44 + ((n * 23) % 14)}%`,
                top: '44%',
                ['--dx' as string]: `${(n % 2 ? 1 : -1) * (30 + ((n * 17) % 40))}px`,
                ['--dy' as string]: `${-40 - ((n * 13) % 40)}px`,
              }}
            />
          ))}
      </span>

      {showCount && (
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/85 px-3 py-0.5 text-2xl font-black text-white tabular-nums">
          {taps}
        </span>
      )}
    </button>
  );
}

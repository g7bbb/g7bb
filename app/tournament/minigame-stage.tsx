'use client';

import { useEffect, useRef, useState } from 'react';
import { Insect } from '@/lib/types';
import { serverNow } from '@/lib/tournament';
import { MG_COUNT, MG_END, MG_FULL, MG_GO, MG_LEN, MG_MIN_GAP, MG_RESOLVE, MG_RULE, MINIGAMES, MinigameKind } from '@/lib/duel-minigames';
import { audioContext, playSound, playTap, unlockAudio } from '@/lib/sfx';
import { setBgmTrack, startBgm } from '@/lib/bgm';
import { TitleMedal } from '@/app/card/title-badge';
import type { DuelOutcome } from './duel-stage';

// 🎮 토너먼트 미니게임 한 판 — 큰 화면(screen)·배틀 태블릿(me='a'|'b')이 같이 쓴다 (12/13 Jin).
// 시간표(lib/duel-minigames.ts)를 서버 시각으로 따라가서 세 기기가 같은 순간에 같은 장면을 본다.
//   대기(그림자) → "G7BB 미니게임!!" → 3·2·1 → 규칙 한 장 → 8초 동안 마구 누르기 → 누가 이겼을까 → 결과 + 🏅 칭호
// 누른 횟수는 태블릿이 세서 onTaps 로 넘기고(부모가 신호에 적음), 큰 화면은 신호에서 읽은 liveTaps 로 막대를 채운다.

type Phase = 'wait' | 'title' | 'count' | 'rule' | 'play' | 'resolve' | 'result';
type Word = { id: number; x: number; y: number; text: string };

export default function MinigameStage({
  kind,
  a,
  b,
  srcA,
  srcB,
  joinedA,
  joinedB,
  startAt,
  outcome,
  me,
  onTaps,
  liveTaps,
  label,
}: {
  kind: MinigameKind;
  a: Insect | null;
  b: Insect | null;
  srcA?: string;
  srcB?: string;
  joinedA: boolean;
  joinedB: boolean;
  startAt?: number;
  outcome: DuelOutcome | null;
  me?: 'a' | 'b';
  /** 누른 횟수 (아이 기기만). done = 시간이 끝나서 마지막 숫자 */
  onTaps?: (taps: number, done: boolean) => void;
  liveTaps?: { a: number; b: number };
  label?: string;
}) {
  const g = MINIGAMES[kind];
  const screen = !me;
  const [phase, setPhase] = useState<Phase>('wait');
  const phaseRef = useRef<Phase>('wait');
  const [count, setCount] = useState(3);
  const [myTaps, setMyTaps] = useState(0);
  const tapsRef = useRef(0);
  const lastTap = useRef(0);
  const doneSent = useRef(false);
  const [words, setWords] = useState<Word[]>([]);
  const wordId = useRef(0);
  const onTapsRef = useRef(onTaps);
  onTapsRef.current = onTaps;
  const [resultStep, setResultStep] = useState(0);

  // 시간표 따라가기
  useEffect(() => {
    tapsRef.current = 0;
    setMyTaps(0);
    doneSent.current = false;
    if (!startAt) {
      phaseRef.current = 'wait';
      setPhase('wait');
      return;
    }
    let raf = 0;
    const tick = () => {
      const e = serverNow() - startAt;
      const p: Phase = e < 0 ? 'wait' : e < MG_COUNT ? 'title' : e < MG_RULE ? 'count' : e < MG_GO ? 'rule' : e < MG_END ? 'play' : 'resolve';
      if (p === 'count') setCount(Math.max(1, 3 - Math.floor((e - MG_COUNT) / 1000)));
      // 시간이 끝나면 마지막 숫자를 한 번 알린다 (아이 기기)
      if (me && e >= MG_END && !doneSent.current) {
        doneSent.current = true;
        onTapsRef.current?.(tapsRef.current, true);
      }
      if (p !== phaseRef.current && phaseRef.current !== 'result') {
        phaseRef.current = p;
        setPhase(p);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAt]);

  // 결과 연출
  const outKey = outcome ? `${outcome.winner}:${outcome.tapsA}:${outcome.tapsB}` : '';
  useEffect(() => {
    if (!outcome || !startAt) return;
    const wait = Math.max(0, startAt + MG_RESOLVE - serverNow());
    const ts = [
      window.setTimeout(() => {
        phaseRef.current = 'result';
        setPhase('result');
        setResultStep(0);
      }, wait),
      window.setTimeout(() => setResultStep(1), wait + 900),
      window.setTimeout(() => setResultStep(2), wait + 2200),
    ];
    return () => ts.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outKey, startAt]);

  // 🔊 큰 화면 = 음악·시작·승리 / 아이 = 내 연타·이겼다/졌다
  useEffect(() => {
    if (screen && phase === 'title') {
      startBgm();
      setBgmTrack('battle');
      playSound('next');
    }
    if (screen && phase === 'play') playSound('next');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, screen]);
  useEffect(() => {
    if (phase !== 'result' || resultStep !== 1 || !outcome) return;
    if (screen) playSound('win');
    else if (me) playSound(outcome.winner === me ? 'win' : 'lose', 200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, resultStep]);
  const [soundLocked, setSoundLocked] = useState(false);
  useEffect(() => {
    const check = () => setSoundLocked(audioContext()?.state !== 'running');
    check();
    const id = window.setInterval(check, 1000);
    const unlock = () => {
      unlockAudio(['next', 'win', 'lose']);
      if (screen) startBgm();
      window.setTimeout(check, 200);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [screen]);

  function tap(ev: React.PointerEvent<HTMLElement>) {
    if (!me || phaseRef.current !== 'play') return;
    const now = performance.now();
    if (now - lastTap.current < MG_MIN_GAP) return;
    lastTap.current = now;
    tapsRef.current += 1;
    setMyTaps(tapsRef.current);
    onTapsRef.current?.(tapsRef.current, false);
    if (tapsRef.current % 2 === 0) playTap(kind === 'sap' ? 900 : 420);
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const id = ++wordId.current;
    setWords((w) => [...w.slice(-7), { id, x: ((ev.clientX - r.left) / r.width) * 100, y: ((ev.clientY - r.top) / r.height) * 100, text: g.tapWord }]);
    window.setTimeout(() => setWords((w) => w.filter((x) => x.id !== id)), 750);
  }

  const tapsOf = (side: 'a' | 'b') => {
    if (outcome && (phase === 'result' || phase === 'resolve')) return (side === 'a' ? outcome.tapsA : outcome.tapsB) ?? 0;
    if (me === side) return myTaps;
    return (side === 'a' ? liveTaps?.a : liveTaps?.b) ?? 0;
  };
  const insOf = (side: 'a' | 'b') => (side === 'a' ? a : b);
  const srcOf = (side: 'a' | 'b') => (side === 'a' ? srcA : srcB);
  const joinedOf = (side: 'a' | 'b') => (side === 'a' ? joinedA : joinedB);
  const winner = phase === 'result' && outcome ? outcome.winner : null;
  const playing = phase === 'play' || phase === 'resolve' || phase === 'result';

  // ── 한 선수 칸 (그림 · 게임 그림 · 누른 횟수) ──
  const lane = (side: 'a' | 'b', big: boolean) => {
    const ins = insOf(side);
    const taps = tapsOf(side);
    const progress = Math.min(1, taps / MG_FULL);
    const isMe = me === side;
    const lost = winner && winner !== side;
    const won = winner === side;
    const inner = (
      <div className={`relative w-full overflow-hidden rounded-[2vmin] border-4 ${won ? 'border-amber-300 aura-gold' : side === 'a' ? 'border-rose-400/70' : 'border-sky-400/70'} ${lost ? 'opacity-60 grayscale' : ''}`}
        style={{ height: big ? 'min(58vh, 92vw)' : 'min(38vh, 36vw)' }}
      >
        {kind === 'sap' ? <SapScene progress={progress} taps={taps} /> : <OakScene progress={progress} taps={taps} />}
        {/* 내 곤충 (아래 가운데, 누를 때마다 들썩) */}
        <div className="absolute left-1/2 bottom-[4%] -translate-x-1/2 flex flex-col items-center">
          <div key={taps} className={`relative rounded-full overflow-hidden border-4 border-white/80 bg-slate-800 shadow-xl ${taps ? 'mg-bump' : ''}`}
            style={{ width: big ? 'min(24vh, 36vw)' : 'min(16vh, 14vw)', height: big ? 'min(24vh, 36vw)' : 'min(16vh, 14vw)' }}
          >
            {srcOf(side) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={srcOf(side)} alt="" className={`w-full h-full object-cover ${joinedOf(side) ? '' : 'duel-shadow'}`} />
            )}
          </div>
          <p className="mt-[0.6vmin] max-w-full truncate rounded-lg bg-black/60 px-2 text-[2.6vmin] font-black">{ins?.nickname ?? '…'}</p>
        </div>
        {/* 누른 횟수 */}
        {playing && (
          <div className="absolute right-[4%] top-[4%] rounded-2xl bg-black/65 px-[1.6vmin] py-[0.6vmin] text-center">
            <p className="text-[1.8vmin] font-black text-slate-300">{kind === 'sap' ? '먹은 수액' : '쪼갠 횟수'}</p>
            <p className={`font-black text-white leading-none ${big ? 'text-[9vmin]' : 'text-[6vmin]'}`}>{taps}</p>
          </div>
        )}
        {won && <span className="absolute left-1/2 top-[2%] -translate-x-1/2 text-[7vmin] animate-pop">👑</span>}
        {big &&
          words.map((w) => (
            <span key={w.id} className="mg-word text-[6vmin]" style={{ left: `${w.x}%`, top: `${w.y}%`, color: kind === 'sap' ? '#fde68a' : '#fef3c7' }}>
              {w.text}
            </span>
          ))}
        {big && phase === 'play' && (
          <div className="absolute inset-x-0 top-[38%] flex justify-center pointer-events-none">
            {taps < 3 && <p className="rounded-2xl bg-black/60 px-4 py-2 text-[5vmin] font-black text-amber-300 animate-pulse">👆 마구마구 눌러!!</p>}
          </div>
        )}
      </div>
    );
    if (big && isMe)
      return (
        <button key={side} onPointerDown={tap} className="relative w-full touch-manipulation select-none" style={{ touchAction: 'manipulation' }}>
          {inner}
        </button>
      );
    return (
      <div key={side} className="relative w-full">
        {inner}
      </div>
    );
  };

  const oppSide: 'a' | 'b' = me === 'a' ? 'b' : 'a';
  const winIns = winner ? insOf(winner) : null;

  return (
    <div className="relative w-full flex flex-col items-center gap-[1.4vmin]" style={{ wordBreak: 'keep-all' }}>
      {label && (
        <p className="text-[2.8vmin] font-black text-amber-200">
          {label} · {g.emoji} 미니게임
        </p>
      )}

      {/* 남은 시간 */}
      {phase === 'play' && startAt && (
        <div className="w-[min(90vw,120vh)] h-[1.8vmin] rounded-full bg-slate-800 overflow-hidden">
          <div
            key={startAt}
            className="mg-timer h-full bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-500"
            style={{ animationDuration: `${MG_LEN}ms`, animationDelay: `${Math.min(0, startAt + MG_GO - serverNow())}ms` }}
          />
        </div>
      )}

      {me ? (
        <>
          {/* 상대 막대 (작게) */}
          <div className="w-[min(94vw,120vh)] flex items-center gap-[1.4vmin] rounded-2xl bg-slate-900 border border-slate-700 px-[1.6vmin] py-[1vmin]">
            <span className="text-[2.4vmin] font-black text-slate-300 truncate max-w-[30vw]">상대 {insOf(oppSide)?.nickname ?? ''}</span>
            <div className="flex-1 h-[2.4vmin] rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-sky-400 transition-all duration-500" style={{ width: `${Math.min(100, (tapsOf(oppSide) / MG_FULL) * 100)}%` }} />
            </div>
            <span className="text-[3vmin] font-black w-[8vmin] text-right">{joinedOf(oppSide) ? tapsOf(oppSide) : '…'}</span>
          </div>
          <div className="w-[min(94vw,120vh)]">{lane(me, true)}</div>
        </>
      ) : (
        <div className="flex items-stretch justify-center gap-[3vw] w-[min(92vw,150vh)]">
          <div className="flex-1 flex flex-col items-center gap-[0.6vmin]">
            <p className="text-[2.6vmin] font-black text-rose-300">🔴 왼쪽</p>
            {lane('a', false)}
          </div>
          <p className={`self-center text-[8vmin] font-black text-amber-300 ${phase === 'rule' ? 'animate-vs-slam' : ''}`}>VS</p>
          <div className="flex-1 flex flex-col items-center gap-[0.6vmin]">
            <p className="text-[2.6vmin] font-black text-sky-300">🔵 오른쪽</p>
            {lane('b', false)}
          </div>
        </div>
      )}

      {phase === 'wait' && (
        <p className="text-[3.2vmin] font-black text-slate-200 text-center">
          {g.emoji} 이번 판은 <span className="text-amber-300">미니게임 · {g.name}</span>!{' '}
          {joinedA && joinedB ? '🔥 둘 다 들어왔어! 곧 시작해!' : '📷 두 선수가 자기 QR 로 들어오면 시작해!'}
        </p>
      )}
      {phase === 'resolve' && !outcome && <p className="text-[3.6vmin] font-black text-slate-200">🤔 누가 이겼을까…</p>}

      {/* 덮개: 시작 · 3·2·1 · 규칙 */}
      {(phase === 'title' || phase === 'count' || phase === 'rule') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 pointer-events-none px-[4vw]">
          {phase === 'title' ? (
            <p key="t" className="attract-gold text-[11vmin] font-black animate-vs-slam text-center leading-tight">
              🎮 미니게임!!
              <br />
              {g.emoji} {g.name}
            </p>
          ) : phase === 'count' ? (
            <p key={count} className="text-[30vmin] font-black text-white animate-vs-slam drop-shadow-[0_0_30px_rgba(251,191,36,0.9)]">
              {count}
            </p>
          ) : (
            <div key="r" className="flex flex-col items-center gap-[2vmin] text-center animate-pop">
              <p className="text-[16vmin] leading-none">{g.emoji}</p>
              <p className="text-[6vmin] font-black text-amber-300">{g.name}</p>
              <p className="text-[4vmin] font-black text-white max-w-[80vw]">{g.rule}</p>
              <p className="text-[3vmin] font-bold text-slate-300">이기면 카드에 🏅 &quot;{g.title}&quot; 배지!</p>
            </div>
          )}
        </div>
      )}

      {phase === 'result' && winIns && outcome && (
        <div className="flex flex-col items-center gap-[1vmin] animate-pop text-center px-4">
          <p className="attract-gold text-[7vmin] font-black leading-tight">🏆 {winIns.nickname} 승리!</p>
          <p className="text-[3vmin] font-black text-white">{outcome.reason}</p>
          {me && <p className="text-[3.6vmin] font-black">{outcome.winner === me ? '🎉 이겼어!! 수액에 한 발 더 가까이!' : '😢 아쉽다! 그래도 엄청 빨랐어!'}</p>}
          {resultStep >= 2 && (
            <div className="mt-[0.6vmin] flex items-center gap-[2vmin] rounded-2xl border-2 border-amber-300/70 bg-amber-400/10 px-[3vmin] py-[1.4vmin] animate-pop">
              <TitleMedal kind={kind} size={64} />
              <div className="text-left">
                <p className="text-[2.6vmin] font-black text-amber-200">🏅 칭호 획득!</p>
                <p className="text-[3.4vmin] font-black text-white">
                  {winIns.nickname} → &quot;{g.title}&quot;
                </p>
                <p className="text-[2.2vmin] font-bold text-slate-300">내 카드에 배지가 붙었어!</p>
              </div>
            </div>
          )}
        </div>
      )}

      {soundLocked && (
        <p className="fixed bottom-[2vmin] left-1/2 -translate-x-1/2 z-50 rounded-full bg-amber-400 px-[3vmin] py-[1vmin] text-[2.6vmin] font-black text-slate-900 animate-pulse whitespace-nowrap pointer-events-none">
          🔊 화면을 한 번 눌러줘! (소리 켜기)
        </p>
      )}
    </div>
  );
}

/** 🍯 참나무 줄기 사진 + 아래에서 차오르는 수액 */
function SapScene({ progress, taps }: { progress: number; taps: number }) {
  return (
    <div className="absolute inset-0 bg-[#3b2414]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/minigame/sap-tree.jpg" alt="" className="absolute inset-0 w-full h-full object-cover opacity-80" />
      <div
        className="absolute inset-x-0 bottom-0 transition-[height] duration-200"
        style={{
          height: `${Math.round(progress * 100)}%`,
          background: 'linear-gradient(to top, rgba(180,83,9,0.95), rgba(245,158,11,0.85) 70%, rgba(253,230,138,0.7))',
          boxShadow: '0 -6px 18px rgba(251,191,36,0.6)',
        }}
      />
      {/* 수액 방울 */}
      {taps > 0 && (
        <span key={taps} className="mg-chip text-[5vmin]" style={{ left: `${30 + (taps * 37) % 40}%`, top: '18%', ['--chip-x' as any]: `${((taps % 3) - 1) * 30}px` }}>
          💧
        </span>
      )}
      <span className="absolute left-[4%] top-[4%] rounded-lg bg-black/55 px-2 text-[2.2vmin] font-black text-amber-200">🍯 수액 {Math.round(progress * 100)}%</span>
    </div>
  );
}

// 참나무 금 (가운데에서 바깥으로) — 진행에 따라 하나씩
const CRACKS = [
  'M100 60 L88 40 L80 22',
  'M100 60 L114 44 L120 20',
  'M100 60 L84 70 L62 76',
  'M100 60 L118 72 L140 78',
  'M100 60 L96 82 L90 104',
  'M88 40 L70 36 L52 30',
  'M114 44 L132 40 L150 34',
  'M84 70 L72 90 L60 102',
  'M118 72 L128 92 L136 104',
  'M100 60 L100 30 L104 12',
];

/** 🪓 참나무 통나무 — 누를수록 금이 가고, 다 차면 쩍 갈라짐 */
function OakScene({ progress, taps }: { progress: number; taps: number }) {
  const n = Math.min(CRACKS.length, Math.floor(progress * CRACKS.length + 0.0001));
  const split = progress >= 1;
  return (
    <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #14532d 0%, #166534 45%, #3f2a14 46%, #2b1a0b 100%)' }}>
      <svg viewBox="0 0 200 120" className="absolute left-1/2 top-[10%] w-[86%] -translate-x-1/2" style={{ overflow: 'visible' }}>
        <defs>
          <linearGradient id="oakbark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8b5a2b" />
            <stop offset="0.5" stopColor="#6b4220" />
            <stop offset="1" stopColor="#3f2611" />
          </linearGradient>
        </defs>
        <g style={{ transform: split ? 'translateX(-14px) rotate(-6deg)' : undefined, transition: 'transform 0.3s', transformOrigin: '60px 60px' }}>
          <path d="M20 22 H100 V98 H20 Q8 60 20 22 Z" fill="url(#oakbark)" stroke="#2b1a0b" strokeWidth="2" />
        </g>
        <g style={{ transform: split ? 'translateX(14px) rotate(6deg)' : undefined, transition: 'transform 0.3s', transformOrigin: '140px 60px' }}>
          <path d="M100 22 H172 V98 H100 Z" fill="url(#oakbark)" stroke="#2b1a0b" strokeWidth="2" />
          {/* 나이테 끝면 */}
          <ellipse cx="172" cy="60" rx="14" ry="38" fill="#d6a868" stroke="#2b1a0b" strokeWidth="2" />
          <ellipse cx="172" cy="60" rx="9" ry="25" fill="none" stroke="#a87638" strokeWidth="1.5" />
          <ellipse cx="172" cy="60" rx="4" ry="12" fill="none" stroke="#a87638" strokeWidth="1.5" />
        </g>
        {/* 나무 결 */}
        {[34, 48, 72, 86].map((y) => (
          <path key={y} d={`M24 ${y} Q60 ${y - 3} 98 ${y} T170 ${y}`} stroke="#4a2f15" strokeWidth="1" fill="none" opacity="0.6" />
        ))}
        {!split &&
          CRACKS.slice(0, n).map((d, i) => (
            <path key={i} d={d} stroke="#fde68a" strokeWidth={2.4} fill="none" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 3px rgba(253,230,138,0.9))' }} />
          ))}
      </svg>
      {taps > 0 && (
        <span key={taps} className="mg-chip text-[4.5vmin]" style={{ left: `${40 + (taps * 23) % 20}%`, top: '28%', ['--chip-x' as any]: `${(taps % 2 ? 1 : -1) * (30 + (taps % 4) * 12)}px` }}>
          🪵
        </span>
      )}
      {split && <p className="absolute inset-x-0 top-[40%] text-center text-[6vmin] font-black text-amber-200 animate-pop drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">💥 쩍! 쪼갰다!</p>}
      <span className="absolute left-[4%] top-[4%] rounded-lg bg-black/55 px-2 text-[2.2vmin] font-black text-amber-200">🪓 {Math.round(progress * 100)}%</span>
    </div>
  );
}

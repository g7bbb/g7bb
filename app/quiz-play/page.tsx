'use client';

// 🎓 퀴즈모드 (12/31 Jin "퀴즈만 풀거나 미니게임만 할 수 있는 모드") — 배틀·랭킹과 따로 노는 곳.
// 1만원은 시작하면 이번 게임이 퀴즈모드로 확정(배틀 못 함), 무제한은 자유. 레벨·점수는 안 바뀐다. 미니게임은 배틀 필살기와 같은 것.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { getCurrentPlayer } from '@/lib/session';
import { isDinoSpecies } from '@/lib/species';
import { QUIZ_EASY, QUIZ_HARD, QUIZ_MORE, pickQuiz, type QuizQuestion } from '@/lib/quiz/insect';
import { seenQuizIds } from '@/lib/quiz/record';
import { finishPlay, playAccess, startPlay } from '@/lib/game-state';
import { playModeOf } from '@/lib/play-mode';
import { playPerfect, playSound, playTap, unlockAudio } from '@/lib/sfx';
import { PERFECT_AT_MS, judgeTiming, type TimingTier } from '@/lib/special-moves';
import { RhythmGame, SapGame } from '@/app/battle/chance-games';
import type { Player } from '@/lib/types';

type View = 'hub' | 'quiz' | 'games';
/** 한 번 = 배틀 1게임(3~4분)과 비슷하게 (12/31 Jin): 퀴즈 10문제 · 미니게임 10판 */
const COUNT = 10;
type GameKind = 'sap' | 'rhythm' | 'ring';

export default function QuizPlayPage() {
  const router = useRouter();
  const [player, setPlayer] = useState<Player | null>(null);
  const [dino, setDino] = useState(true);
  const [view, setView] = useState<View>('hub');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getCurrentPlayer().then(async (p) => {
      if (!p) return router.replace('/start');
      if (playAccess(p, 'quiz') === 'no') return router.replace('/card'); // 다른 놀이를 골랐거나 다 했음
      setPlayer(p);
      const { data } = await supabase.from('insects').select('species').eq('player_id', p.id).order('created_at', { ascending: false }).limit(1);
      setDino(isDinoSpecies(data?.[0]?.species));
    });
  }, [router]);

  if (!player) return <main className="min-h-screen flex items-center justify-center text-slate-400">불러오는 중...</main>;
  const access = playAccess(player, 'quiz');
  const kid = playModeOf(player) === 'kid';

  async function go(v: 'quiz' | 'games') {
    unlockAudio(['win', 'lose', 'levelUp']);
    setBusy(true);
    setError('');
    try {
      setPlayer(await startPlay(player!.id, 'quiz')); // 1만원은 여기서 퀴즈모드로 확정
      setView(v);
    } catch (err: any) {
      setError(err.message || '지금은 안 돼. 조금 있다 다시 눌러줘!');
    } finally {
      setBusy(false);
    }
  }
  const done = () => void finishPlay(player.id, 'quiz').then((p) => p && setPlayer(p));

  const big = 'flex-1 max-h-60 min-h-[10rem] rounded-3xl flex flex-col items-center justify-center gap-2 active:scale-[0.98] transition disabled:opacity-60';
  return (
    <main className="max-w-md mx-auto min-h-[100dvh] px-5 py-6 flex flex-col gap-4" style={{ wordBreak: 'keep-all' }}>
      {view === 'hub' && (
        <>
          <h1 className="card-font-title text-center text-3xl">🎓 퀴즈모드</h1>
          <p className="text-center font-bold text-amber-200">
            {access === 'new' ? '누르면 시작! 시작하면 다른 놀이로 못 바꿔' : '하고 싶은 것만 골라서 해!'}
          </p>
          <button type="button" disabled={busy} onClick={() => void go('quiz')} className={`${big} bg-sky-300 text-sky-950`}>
            <span className="text-6xl leading-none">🎓</span>
            <span className="card-font-title text-3xl">퀴즈만 풀기</span>
            <span className="font-bold">곤충·공룡 문제 {COUNT}개</span>
          </button>
          <button type="button" disabled={busy} onClick={() => void go('games')} className={`${big} bg-orange-300 text-orange-950`}>
            <span className="text-6xl leading-none">🎮</span>
            <span className="card-font-title text-3xl">미니게임만 하기</span>
            <span className="font-bold">{dino ? '알 깨우기' : '수액 먹기'} · 리듬 · 타이밍 {COUNT}판</span>
          </button>
          {error && <p className="text-center font-bold text-rose-300">{error}</p>}
          <Back onClick={() => router.push('/card')}>{access === 'new' || access === 'free' ? '다른 놀이 고르기' : '내 카드 보기'}</Back>
        </>
      )}
      {view === 'quiz' && <FreeQuiz player={player} kid={kid} onDone={done} onExit={() => router.push('/card')} />}
      {view === 'games' && <MiniGames dino={dino} kid={kid} onDone={done} onExit={() => router.push('/card')} />}
    </main>
  );
}

function Back({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="w-full rounded-2xl bg-slate-700 py-4 text-lg font-black">
      ← {children}
    </button>
  );
}

const freeSeen = (p: Player): string[] => {
  const v = (p.survey as any)?.quiz?.free;
  return Array.isArray(v) ? v : [];
};

/** 안 풀어 본 문제부터 10개. 보통모드는 마지막 2개가 어려운 문제 */
function drawQuiz(player: Player, kid: boolean): QuizQuestion[] {
  const seen = [...seenQuizIds(player), ...freeSeen(player)];
  const out: QuizQuestion[] = [];
  for (let i = 0; i < COUNT; i++) {
    const pool = !kid && i >= COUNT - 2 ? QUIZ_HARD : [...QUIZ_EASY, ...QUIZ_MORE];
    out.push(pickQuiz(pool.filter((q) => !out.includes(q)), seen));
  }
  return out;
}

/** 푼 문제를 적어 둔다 (다음에 안 겹치게). 실패해도 그대로 */
async function saveSeen(playerId: string, ids: string[]) {
  try {
    const { data } = await supabase.from('players').select('survey').eq('id', playerId).maybeSingle();
    const survey: any = (data as any)?.survey ?? {};
    const free = [...(Array.isArray(survey.quiz?.free) ? survey.quiz.free : []), ...ids].slice(-80);
    await supabase.from('players').update({ survey: { ...survey, quiz: { ...(survey.quiz ?? {}), free } } }).eq('id', playerId);
  } catch {
    /* 다음에 겹칠 뿐 */
  }
}

/** 어디까지 했는지 (10칸) */
function Progress({ at, marks }: { at: number; marks: string[] }) {
  return (
    <div className="grid grid-cols-10 gap-1" role="img" aria-label={`${COUNT}개 중 ${Math.min(at + 1, COUNT)}번째`}>
      {Array.from({ length: COUNT }, (_, i) => (
        <span key={i} className={`h-3 rounded-full ${marks[i] ?? (i === at ? 'bg-white' : 'bg-slate-700')}`} />
      ))}
    </div>
  );
}

function Finish({ emoji, title, text, onExit }: { emoji: string; title: string; text: string; onExit: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
      <p className="text-8xl">{emoji}</p>
      <p className="card-font-title text-4xl leading-tight">{title}</p>
      <p className="text-lg font-bold text-slate-200">{text}</p>
      <Back onClick={onExit}>내 카드로 가기</Back>
    </div>
  );
}

function FreeQuiz({ player, kid, onDone, onExit }: { player: Player; kid: boolean; onDone: () => void; onExit: () => void }) {
  const [qs] = useState(() => drawQuiz(player, kid)); // 시작 버튼을 누른 뒤에만 그려지므로 무작위여도 괜찮다
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [marks, setMarks] = useState<boolean[]>([]);
  const right = marks.filter(Boolean).length;
  const ended = i >= COUNT;
  useEffect(() => {
    if (!ended) return;
    playSound('win');
    void saveSeen(player.id, qs.map((q) => q.id)).then(onDone); // 같은 줄(survey)이라 차례로
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);
  if (ended) {
    return (
      <Finish
        emoji={right >= 9 ? '🏆' : right >= 6 ? '🎉' : '👏'}
        title={`${COUNT}문제 중 ${right}개 정답!`}
        text={right >= 9 ? '와, 박사님이다!' : right >= 6 ? '정말 많이 아는구나!' : '새로운 걸 많이 배웠어!'}
        onExit={onExit}
      />
    );
  }
  const q = qs[i];
  const done = picked !== null;
  const ok = picked === q.answer;
  const tone = ['bg-sky-100 text-sky-950', 'bg-amber-100 text-amber-950', 'bg-pink-100 text-pink-950'];
  return (
    <>
      <Progress at={i} marks={marks.map((m) => (m ? 'bg-emerald-400' : 'bg-rose-400'))} />
      <p className="text-center font-black text-sky-300">
        문제 {i + 1} / {COUNT}
      </p>
      <h1 className="text-center text-2xl font-black leading-snug">{q.question}</h1>
      <div className="flex flex-col gap-3">
        {q.options.map((o, k) => (
          <button
            key={o}
            type="button"
            disabled={done}
            onClick={() => {
              unlockAudio(['levelUp', 'lose']);
              setPicked(k);
              setMarks((m) => [...m, k === q.answer]);
              playSound(k === q.answer ? 'levelUp' : 'lose');
            }}
            className={`rounded-2xl px-4 py-5 text-xl font-black ${
              !done ? tone[k % 3] : k === q.answer ? 'bg-emerald-400 text-emerald-950' : k === picked ? 'bg-rose-400 text-rose-950' : 'bg-slate-700 text-slate-400'
            }`}
          >
            {o}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {done && (
          <div className="rounded-2xl bg-slate-800 px-4 py-4 text-center">
            <p className={`text-2xl font-black ${ok ? 'text-emerald-300' : 'text-amber-300'}`}>{ok ? '⭕ 정답!' : '아깝다! 초록색이 정답이야'}</p>
            <p className="mt-2 font-bold leading-relaxed">{q.explain}</p>
          </div>
        )}
      </div>
      <div className="flex-1" />
      {done ? (
        <button
          type="button"
          onClick={() => {
            setPicked(null);
            setI(i + 1);
          }}
          className="w-full rounded-2xl bg-sky-300 text-sky-950 py-5 text-xl font-black"
        >
          {i + 1 === COUNT ? '결과 보기 →' : '다음 문제 →'}
        </button>
      ) : null}
    </>
  );
}

/** 등급 → 별 */
const STARS: Record<string, number> = { perfect: 3, great: 2, good: 2, ok: 1 };
const CHEER = ['다음엔 할 수 있어!', '좋아! 해냈어!', '굿! 잘했어!', '퍼펙트!!'];

/** 🎮 세 게임을 섞어서 10판. 어린이모드는 마구 누르기를 더 자주 */
function MiniGames({ dino, kid, onDone, onExit }: { dino: boolean; kid: boolean; onDone: () => void; onExit: () => void }) {
  const order: GameKind[] = kid ? ['sap', 'ring', 'sap', 'rhythm', 'sap', 'ring', 'sap', 'rhythm', 'ring', 'sap'] : ['sap', 'ring', 'rhythm', 'ring', 'sap', 'rhythm', 'ring', 'sap', 'rhythm', 'sap'];
  const [i, setI] = useState(0);
  const [stars, setStars] = useState<number[]>([]);
  const [phase, setPhase] = useState<'ready' | 'play' | 'result'>('ready');
  const total = stars.reduce((a, b) => a + b, 0);
  const ended = i >= COUNT;
  useEffect(() => {
    if (!ended) return;
    playSound('win');
    onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);
  if (ended) {
    return <Finish emoji={total >= 24 ? '🏆' : '🎉'} title={`별 ${total}개!`} text={`${COUNT}판을 다 했어! 최고 기록은 별 ${COUNT * 3}개야`} onExit={onExit} />;
  }
  const kind = order[i];
  const info = {
    sap: { e: dino ? '🥚' : '🍯', t: dino ? '공룡 알 깨우기' : '수액 먹기', d: '마구마구 눌러!' },
    rhythm: { e: '🎵', t: '리듬 맞추기', d: '노란 선에 닿을 때 그 줄을 눌러!' },
    ring: { e: '⏱', t: '타이밍 맞추기', d: '동그라미가 딱 겹칠 때 눌러!' },
  }[kind];
  function finish(t: TimingTier | null) {
    if (t?.key === 'perfect') playPerfect();
    // 깨어난 공룡·판정 글자를 잠깐 보고 나서
    window.setTimeout(() => {
      setStars((s) => [...s, t ? STARS[t.key] ?? 1 : 0]);
      setPhase('result');
    }, 900);
  }
  const got = stars[i] ?? 0;
  const btn = 'w-full rounded-2xl bg-orange-300 text-orange-950 py-5 text-2xl font-black';
  return (
    <>
      <Progress at={i} marks={stars.map((s) => ['bg-slate-500', 'bg-amber-700', 'bg-amber-400', 'bg-yellow-200'][s])} />
      <p className="text-center font-black text-orange-200">
        {i + 1} / {COUNT}판 · ⭐ {total}
      </p>
      {phase === 'ready' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
          <p className="text-8xl">{info.e}</p>
          <p className="card-font-title text-4xl">{info.t}</p>
          <p className="text-xl font-bold">{info.d}</p>
          <button type="button" className={btn} onClick={() => setPhase('play')}>
            ▶ 시작!
          </button>
        </div>
      )}
      {phase === 'play' && (
        <div className="flex-1 flex flex-col justify-center">
          {kind === 'sap' ? <SapGame attack look={dino ? 'egg' : undefined} onDone={finish} /> : kind === 'rhythm' ? <RhythmGame onDone={finish} /> : <RingGame onDone={finish} />}
        </div>
      )}
      {phase === 'result' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center">
          <p className="text-7xl" role="img" aria-label={`별 ${got}개`}>
            {'⭐'.repeat(got) || '💪'}
          </p>
          <p className="card-font-title text-4xl">{CHEER[got]}</p>
          <button
            type="button"
            className={btn}
            onClick={() => {
              setI(i + 1);
              setPhase('ready');
            }}
          >
            {i + 1 === COUNT ? '별 모두 세기 →' : '다음 판 →'}
          </button>
        </div>
      )}
    </>
  );
}

/** ⏱ 줄어드는 동그라미가 노란 동그라미와 딱 겹칠 때 누르기 (배틀과 같은 시간·판정) */
function RingGame({ onDone }: { onDone: (t: TimingTier | null) => void }) {
  const start = useRef(0);
  const done = useRef(false);
  const [go, setGo] = useState(false);
  const [tier, setTier] = useState<TimingTier | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    let raf = 0;
    const t = window.setTimeout(() => {
      setGo(true);
      raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => (start.current = performance.now()))));
    }, 900);
    const end = window.setTimeout(() => {
      if (done.current) return;
      done.current = true;
      doneRef.current(null);
    }, 900 + PERFECT_AT_MS * 2 + 60);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(end);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <button
      type="button"
      onPointerDown={() => {
        if (done.current || !start.current) return;
        done.current = true;
        const t = judgeTiming(performance.now() - start.current);
        setTier(t);
        if (t.key !== 'perfect') playTap(700);
        doneRef.current(t);
      }}
      className="w-full rounded-3xl bg-slate-800 min-h-[24rem] flex flex-col items-center justify-center gap-8 select-none"
      style={{ touchAction: 'manipulation' }}
    >
      <span className="text-2xl font-black text-amber-300">{tier ? `${tier.emoji} ${tier.label}` : go ? '딱 겹칠 때 눌러!' : '준비...'}</span>
      <span className="relative block h-40 w-40">
        <span className="absolute inset-0 rounded-full border-[8px] border-amber-300 bg-amber-300/10" />
        {go && !tier && <span className="ring-shrink absolute inset-0 rounded-full border-[8px] border-white" style={{ animationDuration: `${PERFECT_AT_MS * 2}ms` }} />}
      </span>
    </button>
  );
}

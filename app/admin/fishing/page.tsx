'use client';

// 🎣 곤충낚시 타이머 (12/24 Jin "로라바운스에서 처음 진행 — 사람 추가하고 시작 누르면 5분, 최대 10명, 끝나면 종료")
// 서버·데이터 0 — 이 기기 localStorage 에만 (새로고침·화면 꺼짐에도 시간은 이어서 흐름, 시작 시각을 적어두니까).
// 시간이 다 되면 그 줄이 빨갛게 깜빡 + 띵 소리·진동 → 직원이 [종료] 를 누르면 그 자리가 빈다.
import { useEffect, useState } from 'react';
import AdminGate from '../admin-gate';
import { audioContext, playPerfect, unlockAudio } from '@/lib/sfx';

const MAX = 10;
const DEFAULT_MIN = 5;
const LS = 'g7bb-fishing-timer';

interface Fisher {
  id: string;
  name: string;
  /** 시작한 시각 (ms), 아직 안 했으면 null */
  startedAt: number | null;
  /** 몇 분짜리 */
  min: number;
  /** 끝 알림을 이미 울렸나 */
  rang?: boolean;
}

function load(): Fisher[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(LS) || '[]');
    return Array.isArray(v) ? v.slice(0, MAX) : [];
  } catch {
    return [];
  }
}
function save(list: Fisher[]) {
  try {
    window.localStorage.setItem(LS, JSON.stringify(list));
  } catch {
    // 못 적어도 화면은 그대로
  }
}
function leftMs(f: Fisher, now: number): number | null {
  return f.startedAt === null ? null : f.startedAt + f.min * 60_000 - now;
}
function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
// 12/24 Jin "낚시가 끝나면 카운팅 · 곤충을 총 몇 마리 가져갔는지 — 왕사·넓사·장풍, 한 번 누르면 1씩"
// 오늘(한국 날짜) 숫자만 이 기기에 — 날짜가 바뀌면 0 부터.
const COUNT_LS = 'g7bb-fishing-count';
const CATCH = [
  { key: 'wang', label: '왕사', full: '왕사슴벌레', emoji: '🪲' },
  { key: 'neolp', label: '넓사', full: '넓적사슴벌레', emoji: '🪲' },
  { key: 'jang', label: '장풍', full: '장수풍뎅이', emoji: '🦏' },
] as const;
type CatchKey = (typeof CATCH)[number]['key'];
interface Counts {
  day: string;
  done: number;
  catch: Record<CatchKey, number>;
}
function today(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}
function emptyCounts(): Counts {
  return { day: today(), done: 0, catch: { wang: 0, neolp: 0, jang: 0 } };
}
function loadCounts(): Counts {
  try {
    const v = JSON.parse(window.localStorage.getItem(COUNT_LS) || 'null');
    if (!v || v.day !== today()) return emptyCounts();
    const c = emptyCounts();
    c.done = Math.max(0, Number(v.done) || 0);
    for (const k of CATCH) c.catch[k.key] = Math.max(0, Number(v.catch?.[k.key]) || 0);
    return c;
  } catch {
    return emptyCounts();
  }
}
// 12/25 Jin "안에 들어간 곤충도 카운팅 — 지금 몇 마리가 들어가 있는지": 낚시터 안에 지금 있는 곤충 (종류별).
// 곤충은 밤새 그대로 있으니 날짜가 바뀌어도 0 으로 안 돌림. 가져간 곤충을 +1 하면 안에서 1 빠짐(➖ 로 되돌리면 다시 들어감).
const INSIDE_LS = 'g7bb-fishing-inside';
type Inside = Record<CatchKey, number>;
function emptyInside(): Inside {
  return { wang: 0, neolp: 0, jang: 0 };
}
function loadInside(): Inside {
  try {
    const v = JSON.parse(window.localStorage.getItem(INSIDE_LS) || 'null');
    const c = emptyInside();
    for (const k of CATCH) c[k.key] = Math.max(0, Number(v?.[k.key]) || 0);
    return c;
  } catch {
    return emptyInside();
  }
}
function saveInside(c: Inside) {
  try {
    window.localStorage.setItem(INSIDE_LS, JSON.stringify(c));
  } catch {
    // 못 적어도 화면은 그대로
  }
}
function saveCounts(c: Counts) {
  try {
    window.localStorage.setItem(COUNT_LS, JSON.stringify(c));
  } catch {
    // 못 적어도 화면은 그대로
  }
}

// 🎺 "빠라밤!" (12/24 Jin "타이머가 다 되면 빠라밤 하고 알림소리") — 파일 없이 브라우저가 나팔 소리를 만든다.
// 빠(G4 짧게) · 라(C5 짧게) · 밤!(C5·E5·G5·C6 화음 길게). 키즈카페가 시끄러워서 두 번.
function fanfare(ac: AudioContext, at: number) {
  const out = ac.createGain();
  out.gain.value = 0.45;
  out.connect(ac.destination);
  const tone = (freq: number, start: number, len: number, vol: number) => {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, start);
    lp.frequency.linearRampToValueAtTime(3200, start + 0.05);
    lp.frequency.exponentialRampToValueAtTime(1400, start + len);
    lp.Q.value = 1.2;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.02);
    g.gain.setValueAtTime(vol * 0.85, start + Math.max(0.03, len - 0.12));
    g.gain.exponentialRampToValueAtTime(0.0001, start + len);
    lp.connect(g);
    g.connect(out);
    for (const detune of [-7, 7]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(lp);
      o.start(start);
      o.stop(start + len + 0.05);
    }
  };
  tone(392.0, at, 0.13, 0.5); // 빠
  tone(523.25, at + 0.16, 0.13, 0.5); // 라
  for (const f of [523.25, 659.25, 783.99, 1046.5]) tone(f, at + 0.34, 0.95, 0.32); // 밤!
}

function ring() {
  try {
    const ac = audioContext();
    if (ac) {
      void ac.resume();
      const t = ac.currentTime + 0.03;
      fanfare(ac, t);
      fanfare(ac, t + 1.5);
    } else {
      playPerfect();
    }
  } catch {
    // 소리는 없어도 된다
  }
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
  } catch {
    // 진동 없는 기기
  }
}

function FishingTimer() {
  const [list, setList] = useState<Fisher[]>([]);
  const [name, setName] = useState('');
  const [now, setNow] = useState(Date.now());
  const [min, setMin] = useState(DEFAULT_MIN);
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [inside, setInside] = useState<Inside>(emptyInside);

  useEffect(() => {
    setList(load());
    setCounts(loadCounts());
    setInside(loadInside());
  }, []);
  function bumpInside(k: CatchKey, d: number) {
    setInside((prev) => {
      const next = { ...prev, [k]: Math.max(0, prev[k] + d) };
      saveInside(next);
      return next;
    });
  }
  function setInsideTo(k: CatchKey, label: string) {
    const v = window.prompt(`지금 안에 ${label} 몇 마리 있어? (숫자만)`, String(inside[k]));
    if (v === null) return;
    const n = Math.floor(Number(v.replace(/[^0-9]/g, '')));
    if (!Number.isFinite(n) || n < 0) return;
    bumpInside(k, n - inside[k]);
  }
  // 자정이 지나면 오늘 숫자 0 부터
  useEffect(() => {
    if (counts.day !== today()) changeCounts(() => emptyCounts());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  function changeCounts(fn: (c: Counts) => Counts) {
    setCounts((prev) => {
      const base = prev.day === today() ? prev : emptyCounts();
      const next = fn({ ...base, catch: { ...base.catch } });
      saveCounts(next);
      return next;
    });
  }
  function bumpCatch(k: CatchKey, d: number) {
    // 가져가면 안에서 빠지고, 잘못 눌러 ➖ 하면 다시 안으로 (안 숫자는 0 밑으로 안 감)
    if (d < 0 && counts.catch[k] <= 0) return;
    changeCounts((c) => ({ ...c, catch: { ...c.catch, [k]: Math.max(0, c.catch[k] + d) } }));
    bumpInside(k, -d);
  }
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  // 화면이 꺼지지 않게 (안 되는 기기는 그냥 넘어감)
  useEffect(() => {
    let lock: any = null;
    const ask = () => (navigator as any).wakeLock?.request('screen').then((l: any) => (lock = l)).catch(() => undefined);
    ask();
    const onVis = () => document.visibilityState === 'visible' && ask();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release?.().catch?.(() => undefined);
    };
  }, []);

  // ⏰ 끝난 사람 알림 (한 번만)
  useEffect(() => {
    const done = list.filter((f) => !f.rang && (leftMs(f, now) ?? 1) <= 0);
    if (!done.length) return;
    ring();
    update(list.map((f) => (done.includes(f) ? { ...f, rang: true } : f)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  function update(next: Fisher[]) {
    setList(next);
    save(next);
  }
  function wake() {
    unlockAudio();
    try {
      void audioContext()?.resume();
    } catch {
      // 소리는 없어도 된다
    }
  }
  function add() {
    if (list.length >= MAX) return;
    wake();
    const used = new Set(list.map((f) => f.name));
    let n = list.length + 1;
    while (used.has(`${n}번 친구`)) n++;
    const nm = name.trim().slice(0, 10) || `${n}번 친구`;
    update([...list, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: nm, startedAt: null, min }]);
    setName('');
  }
  function start(id: string) {
    wake();
    update(list.map((f) => (f.id === id ? { ...f, startedAt: Date.now(), rang: false } : f)));
  }
  function addMinute(id: string) {
    update(list.map((f) => (f.id === id ? { ...f, min: f.min + 1, rang: false } : f)));
  }
  function end(f: Fisher) {
    const left = leftMs(f, now);
    if (left !== null && left > 0 && !window.confirm(`${f.name} 아직 ${mmss(left)} 남았어. 종료할까?`)) return;
    // 시작한 친구만 '낚시 마친 친구' 로 센다 (시작 안 하고 지운 건 안 셈)
    if (f.startedAt !== null) changeCounts((c) => ({ ...c, done: c.done + 1 }));
    update(list.filter((x) => x.id !== f.id));
  }
  function endAll() {
    if (!list.length || !window.confirm('전부 종료할까? (목록이 비워져)')) return;
    const started = list.filter((f) => f.startedAt !== null).length;
    if (started) changeCounts((c) => ({ ...c, done: c.done + started }));
    update([]);
  }

  const full = list.length >= MAX;
  const running = list.filter((f) => f.startedAt !== null && (leftMs(f, now) ?? 0) > 0).length;
  const over = list.filter((f) => (leftMs(f, now) ?? 1) <= 0).length;

  return (
    // 12/24 Jin "아래로만 길어지면 보기 힘들어 — 모니터로 띄워놓을 거라 한 줄에 4~5개" → 넓은 화면은 칸으로 (1280px~ 한 줄 5개 = 10명이 딱 2줄), 폰은 예전처럼 한 줄씩
    <main className="max-w-xl md:max-w-[1800px] mx-auto min-h-screen flex flex-col gap-3 px-4 md:px-6 py-6" style={{ wordBreak: 'keep-all' }}>
      <h1 className="text-2xl md:text-4xl font-black text-center">🎣 곤충낚시 타이머</h1>
      <p className="text-center text-sm md:text-lg text-slate-400">
        👥 {list.length}/{MAX}명 · 🟢 하는 중 {running} · {over ? <b className="text-rose-400">⏰ 끝남 {over}</b> : '⏰ 끝남 0'}
      </p>

      <div className="w-full max-w-xl md:max-w-3xl mx-auto rounded-2xl bg-slate-800 p-3 flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            maxLength={10}
            placeholder={full ? '10명 꽉 찼어' : '이름 (안 써도 돼)'}
            disabled={full}
            className="min-w-0 flex-1 rounded-xl bg-slate-900 border border-slate-600 px-3 py-3 text-lg font-bold disabled:opacity-50"
          />
          <button onClick={add} disabled={full} className="shrink-0 rounded-xl bg-emerald-500 text-slate-900 px-4 py-3 text-lg font-black disabled:opacity-40">
            ➕ 추가
          </button>
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <span>⏱ 시간</span>
          {[3, 5, 7, 10].map((m) => (
            <button
              key={m}
              onClick={() => setMin(m)}
              className={`rounded-lg px-3 py-1.5 font-black border-2 ${min === m ? 'bg-amber-400 text-slate-900 border-amber-200' : 'bg-slate-900 border-slate-600'}`}
            >
              {m}분
            </button>
          ))}
        </div>
      </div>

      {/* 📊 오늘 숫자 — 낚시 마친 친구 · 가져간 곤충 (누르면 +1, ➖ 는 잘못 눌렀을 때) */}
      <div className="w-full max-w-xl md:max-w-[1800px] mx-auto grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-3">
        <div className="rounded-2xl bg-sky-900/60 border-2 border-sky-400/60 px-3 py-2 md:py-3 flex flex-col items-center justify-center text-center">
          <span className="text-sm md:text-lg font-bold text-sky-200">🎣 오늘 낚시 마친 친구</span>
          <span className="text-4xl md:text-6xl font-black tabular-nums leading-tight">
            {counts.done}
            <span className="text-lg md:text-2xl ml-1">명</span>
          </span>
          <button
            onClick={() => window.confirm('낚시 마친 친구 수를 1 줄일까?') && changeCounts((c) => ({ ...c, done: Math.max(0, c.done - 1) }))}
            className="mt-1 rounded-lg bg-slate-800/80 px-2 py-0.5 text-xs md:text-sm font-bold text-slate-300"
          >
            ➖ 1 빼기
          </button>
        </div>
        {CATCH.map((k) => (
          <div key={k.key} className="relative">
            <button
              onClick={() => bumpCatch(k.key, 1)}
              className="w-full h-full rounded-2xl bg-amber-500/20 border-2 border-amber-400/70 px-3 pt-2 pb-3 md:py-3 flex flex-col items-center justify-center text-center active:scale-95 transition-transform"
            >
              <span className="text-lg md:text-2xl font-black text-amber-200">
                {k.emoji} {k.label}
              </span>
              <span className="text-4xl md:text-6xl font-black tabular-nums leading-tight">{counts.catch[k.key]}</span>
              <span className="text-xs md:text-sm font-bold text-amber-200/80">👆 누르면 +1</span>
            </button>
            <button
              onClick={() => bumpCatch(k.key, -1)}
              aria-label={`${k.full} 1 빼기`}
              className="absolute top-1.5 right-1.5 rounded-lg bg-slate-900/80 border border-slate-600 w-8 h-8 md:w-10 md:h-10 text-sm md:text-base font-black"
            >
              ➖
            </button>
          </div>
        ))}
        <div className="col-span-2 md:col-span-1 rounded-2xl bg-emerald-900/50 border-2 border-emerald-400/60 px-3 py-2 md:py-3 flex flex-col items-center justify-center text-center">
          <span className="text-sm md:text-lg font-bold text-emerald-200">🐞 오늘 가져간 곤충</span>
          <span className="text-4xl md:text-6xl font-black tabular-nums leading-tight">
            {CATCH.reduce((n, k) => n + counts.catch[k.key], 0)}
            <span className="text-lg md:text-2xl ml-1">마리</span>
          </span>
        </div>
      </div>

      {/* 🪣 지금 낚시터 안에 있는 곤충 — 넣을 때 ➕, 숫자를 누르면 직접 고치기. 가져간 곤충을 누르면 저절로 빠짐 */}
      <div className="w-full max-w-xl md:max-w-[1800px] mx-auto grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
        {CATCH.map((k) => (
          <div key={k.key} className="rounded-2xl bg-cyan-900/40 border-2 border-cyan-400/60 px-3 py-2 md:py-3 flex flex-col items-center justify-center text-center">
            <span className="text-sm md:text-lg font-bold text-cyan-200">
              🪣 안에 있는 {k.label}
            </span>
            <button
              onClick={() => setInsideTo(k.key, k.full)}
              aria-label={`안에 있는 ${k.full} 숫자 고치기`}
              className="text-4xl md:text-6xl font-black tabular-nums leading-tight"
            >
              {inside[k.key]}
              <span className="text-lg md:text-2xl ml-1">마리</span>
            </button>
            <div className="mt-1 flex gap-1.5">
              <button
                onClick={() => bumpInside(k.key, 1)}
                className="rounded-lg bg-cyan-500 text-slate-900 px-3 py-1 md:px-4 md:py-1.5 text-sm md:text-base font-black active:scale-95"
              >
                ➕ 넣기
              </button>
              <button
                onClick={() => bumpInside(k.key, -1)}
                aria-label={`안에 있는 ${k.full} 1 빼기`}
                className="rounded-lg bg-slate-900/80 border border-slate-600 px-3 py-1 md:py-1.5 text-sm md:text-base font-black"
              >
                ➖
              </button>
            </div>
          </div>
        ))}
        <div className="col-span-2 md:col-span-1 rounded-2xl bg-cyan-700/40 border-2 border-cyan-300/80 px-3 py-2 md:py-3 flex flex-col items-center justify-center text-center">
          <span className="text-sm md:text-lg font-bold text-cyan-100">🪣 지금 안에 있는 곤충</span>
          <span className="text-4xl md:text-6xl font-black tabular-nums leading-tight">
            {CATCH.reduce((n, k) => n + inside[k.key], 0)}
            <span className="text-lg md:text-2xl ml-1">마리</span>
          </span>
          <span className="text-xs md:text-sm font-bold text-cyan-200/80">숫자를 누르면 직접 고칠 수 있어</span>
        </div>
      </div>

      {list.length === 0 && <p className="text-center text-slate-400 py-8">➕ 추가를 눌러 낚시하는 친구를 넣어줘</p>}

      <div className="grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-3 lg:grid-cols-4 xl:grid-cols-5">
        {list.map((f, i) => {
          const left = leftMs(f, now);
          const done = left !== null && left <= 0;
          const ratio = left === null ? 1 : Math.max(0, Math.min(1, left / (f.min * 60_000)));
          const warn = left !== null && !done && left <= 60_000;
          return (
            <div
              key={f.id}
              className={`relative overflow-hidden rounded-2xl border-2 px-3 py-3 flex items-center gap-3 md:flex-col md:items-stretch md:gap-2 md:px-4 md:pt-4 md:pb-5 ${
                done ? 'border-rose-400 bg-rose-600/40 animate-pulse' : warn ? 'border-amber-400 bg-slate-800' : 'border-slate-600 bg-slate-800'
              }`}
            >
              {left !== null && !done && (
                <div className={`absolute left-0 bottom-0 h-1.5 ${warn ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${ratio * 100}%` }} />
              )}
              <div className="min-w-0 flex-1 flex items-center gap-3 md:flex-col md:items-stretch md:gap-1">
              <p className="min-w-0 flex items-center gap-3 md:gap-2 md:justify-center">
                <span className="shrink-0 w-7 md:w-auto text-center text-lg md:text-xl font-black text-slate-400">{i + 1}</span>
                <span className="hidden md:inline min-w-0 text-2xl font-black truncate">{f.name}</span>
              </p>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-black truncate md:hidden">{f.name}</p>
                <p className={`text-3xl md:text-[clamp(2.75rem,4.4vw,5.5rem)] md:text-center font-black tabular-nums leading-tight ${done ? 'text-white' : warn ? 'text-amber-300' : left === null ? 'text-slate-500' : 'text-emerald-300'}`}>
                  {done ? '⏰ 끝!' : left === null ? `${f.min}:00` : mmss(left)}
                </p>
              </div>
              </div>
              <div className="shrink-0 flex gap-2">
              {left === null ? (
                <button onClick={() => start(f.id)} className="shrink-0 md:flex-1 rounded-xl bg-emerald-500 text-slate-900 px-4 py-3 text-lg font-black">
                  ▶️ 시작
                </button>
              ) : (
                !done && (
                  <button onClick={() => addMinute(f.id)} className="shrink-0 md:flex-1 rounded-xl bg-slate-700 px-2.5 py-3 text-sm md:text-lg font-black">
                    +1분
                  </button>
                )
              )}
              <button onClick={() => end(f)} className={`shrink-0 md:flex-1 rounded-xl px-4 py-3 text-lg font-black ${done ? 'bg-white text-rose-600' : 'bg-slate-700'}`}>
                ⏹ 종료
              </button>
              </div>
            </div>
          );
        })}
      </div>

      {list.length > 0 && (
        <button onClick={endAll} className="mt-2 self-center rounded-xl bg-slate-800 border border-slate-600 px-4 py-2 text-sm font-bold text-slate-300">
          🧹 전부 종료
        </button>
      )}
      <p className="text-center text-xs text-slate-500">
        시간·숫자는 이 기기에만 저장돼 (새로고침해도 이어서). 숫자는 날짜가 바뀌면 0 부터(🪣 안에 있는 곤충은 그대로). 끝나면 띵 소리·진동 — 처음 한 번 화면을 눌러야 소리가 나.
      </p>
      <button
        onClick={() => window.confirm('오늘 숫자(낚시 마친 친구·가져간 곤충)를 전부 0 으로 할까?') && changeCounts(() => emptyCounts())}
        className="self-center rounded-lg px-3 py-1 text-xs font-bold text-slate-500 underline"
      >
        🔄 오늘 숫자 0 으로
      </button>
    </main>
  );
}

export default function FishingPage() {
  return (
    <AdminGate title="곤충낚시 타이머">
      <FishingTimer />
    </AdminGate>
  );
}

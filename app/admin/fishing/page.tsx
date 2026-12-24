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
function ring() {
  try {
    playPerfect();
    window.setTimeout(() => playPerfect(), 450);
    window.setTimeout(() => playPerfect(), 900);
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

  useEffect(() => setList(load()), []);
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
    update(list.filter((x) => x.id !== f.id));
  }
  function endAll() {
    if (!list.length || !window.confirm('전부 종료할까? (목록이 비워져)')) return;
    update([]);
  }

  const full = list.length >= MAX;
  const running = list.filter((f) => f.startedAt !== null && (leftMs(f, now) ?? 0) > 0).length;
  const over = list.filter((f) => (leftMs(f, now) ?? 1) <= 0).length;

  return (
    <main className="max-w-xl mx-auto min-h-screen flex flex-col gap-3 px-4 py-6" style={{ wordBreak: 'keep-all' }}>
      <h1 className="text-2xl font-black text-center">🎣 곤충낚시 타이머</h1>
      <p className="text-center text-sm text-slate-400">
        👥 {list.length}/{MAX}명 · 🟢 하는 중 {running} · {over ? <b className="text-rose-400">⏰ 끝남 {over}</b> : '⏰ 끝남 0'}
      </p>

      <div className="rounded-2xl bg-slate-800 p-3 flex flex-col gap-2">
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

      {list.length === 0 && <p className="text-center text-slate-400 py-8">➕ 추가를 눌러 낚시하는 친구를 넣어줘</p>}

      <div className="flex flex-col gap-2">
        {list.map((f, i) => {
          const left = leftMs(f, now);
          const done = left !== null && left <= 0;
          const ratio = left === null ? 1 : Math.max(0, Math.min(1, left / (f.min * 60_000)));
          const warn = left !== null && !done && left <= 60_000;
          return (
            <div
              key={f.id}
              className={`relative overflow-hidden rounded-2xl border-2 px-3 py-3 flex items-center gap-3 ${
                done ? 'border-rose-400 bg-rose-600/40 animate-pulse' : warn ? 'border-amber-400 bg-slate-800' : 'border-slate-600 bg-slate-800'
              }`}
            >
              {left !== null && !done && (
                <div className={`absolute left-0 bottom-0 h-1.5 ${warn ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${ratio * 100}%` }} />
              )}
              <span className="shrink-0 w-7 text-center text-lg font-black text-slate-400">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-black truncate">{f.name}</p>
                <p className={`text-3xl font-black tabular-nums leading-tight ${done ? 'text-white' : warn ? 'text-amber-300' : left === null ? 'text-slate-500' : 'text-emerald-300'}`}>
                  {done ? '⏰ 끝!' : left === null ? `${f.min}:00` : mmss(left)}
                </p>
              </div>
              {left === null ? (
                <button onClick={() => start(f.id)} className="shrink-0 rounded-xl bg-emerald-500 text-slate-900 px-4 py-3 text-lg font-black">
                  ▶️ 시작
                </button>
              ) : (
                !done && (
                  <button onClick={() => addMinute(f.id)} className="shrink-0 rounded-xl bg-slate-700 px-2.5 py-3 text-sm font-black">
                    +1분
                  </button>
                )
              )}
              <button onClick={() => end(f)} className={`shrink-0 rounded-xl px-4 py-3 text-lg font-black ${done ? 'bg-white text-rose-600' : 'bg-slate-700'}`}>
                ⏹ 종료
              </button>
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
        시간은 이 기기에만 저장돼 (새로고침해도 이어서 흘러). 끝나면 띵 소리·진동 — 처음 한 번 화면을 눌러야 소리가 나.
      </p>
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

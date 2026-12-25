'use client';

// 📦 전체 기록 백업 받기 (2026-12-24 Jin "AI 로 해킹하고 기록 지우는 사람이 많다는데")
// 아이·곤충·배틀·하트 기록을 JSON 파일 하나로 받아 둔다 — 무슨 일이 생겨도 이 파일로 순위·레벨·번호를 되살릴 수 있게.
// 곤충 **그림은 빼고** 받는다(한 장 0.5MB × 수천 장이라 너무 큼). 그림은 🖨️ 카드 출력 화면의 📦 ZIP 받기로.
// 읽기만 한다 — 서버·DB 는 아무것도 안 바뀜.
import { useEffect, useState } from 'react';
import AdminGate from '../admin-gate';
import { supabase } from '@/lib/supabaseClient';

const LAST = 'g7bb-backup-last';
const INSECT_COLS =
  'id, player_id, nickname, species, origin, age_stage, body_parts, mime_type, stats, level, xp, battle_count, mutations, judge_rank, created_at';
const TABLES: { name: 'players' | 'insects' | 'battles' | 'hearts'; label: string; cols: string; order: string }[] = [
  { name: 'players', label: '👦 아이', cols: '*', order: 'id' },
  { name: 'insects', label: '🐞 곤충 (그림 빼고)', cols: INSECT_COLS, order: 'id' },
  { name: 'battles', label: '⚔️ 배틀 기록', cols: '*', order: 'id' },
  { name: 'hearts', label: '❤️ 하트', cols: '*', order: 'created_at' },
];

function stamp(d = new Date()): string {
  const k = new Date(d.getTime() + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}_${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
}

async function loadAll(t: (typeof TABLES)[number], onPage: (n: number) => void): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(t.name).select(t.cols).order(t.order).range(from, from + 999);
    if (error) throw new Error(`${t.label}: ${error.message}`);
    out.push(...(data || []));
    onPage(out.length);
    if (!data || data.length < 1000) return out;
  }
}

function Backup() {
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [last, setLast] = useState('');

  useEffect(() => {
    try {
      setLast(window.localStorage.getItem(LAST) || '');
    } catch {
      // 기억 못 해도 괜찮음
    }
  }, []);

  async function run() {
    setBusy(true);
    setErr('');
    setMsg('');
    setCounts({});
    try {
      const data: Record<string, any[]> = {};
      for (const t of TABLES) {
        data[t.name] = await loadAll(t, (n) => setCounts((c) => ({ ...c, [t.name]: n })));
      }
      const file = { app: 'G7BB', kind: 'backup', at: new Date().toISOString(), note: '곤충 그림(image_base64)은 빠져 있음', ...data };
      const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `G7BB_backup_${stamp()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      const when = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
      try {
        window.localStorage.setItem(LAST, when);
      } catch {
        // 괜찮음
      }
      setLast(when);
      setMsg(`✅ 받았어! ${(blob.size / 1024 / 1024).toFixed(1)}MB · 다운로드 폴더에 ${a.download}`);
    } catch (e) {
      setErr(`못 받았어. 인터넷을 확인하고 다시 눌러줘.\n${e instanceof Error ? e.message : ''}`);
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <h1 className="text-2xl font-black">📦 전체 기록 백업 받기</h1>
      <div className="space-y-1 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-[0.95rem] leading-relaxed" style={{ wordBreak: 'keep-all' }}>
        <p>아이 번호·닉네임·참가권·곤충 레벨·능력치·배틀 점수·하트를 <b>파일 하나</b>로 받아 둬.</p>
        <p>누가 기록을 망가뜨려도 이 파일이 있으면 순위·레벨을 되살릴 수 있어.</p>
        <p className="text-amber-200">⏰ 행사 날 <b>아침·점심·끝날 때</b> 한 번씩 누르고, 받은 파일은 구글 드라이브나 카톡 나에게 보내기로 옮겨 둬.</p>
        <p className="text-slate-400">곤충 그림은 빠져 있어 (너무 커서). 그림은 🖨️ 카드 출력 화면의 📦 ZIP 받기로.</p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="w-full rounded-2xl bg-emerald-500 py-4 text-xl font-black text-slate-950 disabled:opacity-50"
      >
        {busy ? '받는 중…' : '📦 지금 백업 받기'}
      </button>
      <ul className="space-y-1 text-[0.95rem]">
        {TABLES.map((t) => (
          <li key={t.name} className="flex justify-between rounded-lg bg-slate-800/60 px-3 py-2">
            <span>{t.label}</span>
            <span className="font-bold">{counts[t.name] != null ? `${counts[t.name]}줄` : '—'}</span>
          </li>
        ))}
      </ul>
      {msg && <p className="rounded-lg bg-emerald-500/15 p-3 font-bold text-emerald-200">{msg}</p>}
      {err && <p className="whitespace-pre-line rounded-lg bg-red-500/15 p-3 font-bold text-red-200">{err}</p>}
      <p className="text-sm text-slate-400">이 기기에서 마지막으로 받은 때: {last || '아직 없음'}</p>
    </div>
  );
}

export default function BackupPage() {
  return (
    <AdminGate title="전체 기록 백업">
      <Backup />
    </AdminGate>
  );
}

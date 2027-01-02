'use client';

// 🧽 그림 속 글자 지우기 (12/25 Jin "글자 들어간 그림 다시 만들게 해줘 — 없는 버전을 서버에 올려줘")
// 12/25 그날 AI 가 지시문 문장("머리부터 꼬리·발끝까지…")을 그림 안에 글자로 그려 넣었다.
// ① 🔎 오늘 그림을 한 장씩 AI 에게 보여 글자가 있는지 찾고 ② 🧽 글자만 지운 그림을 만들고(곤충·배경 그대로)
// ③ ✅ 직원이 눈으로 보고 저장 → insects.image_base64 를 바꾸고 stats.imgRev 를 올림(순위판·영상 기기들이 새 그림을 다시 받음).
// 원본 사진은 저장 안 하므로 처음부터 다시 그리는 건 불가능 → 저장된 AI 그림에서 글자만 지운다.

import { useCallback, useEffect, useRef, useState } from 'react';
import AdminGate from '../admin-gate';
import { supabase } from '@/lib/supabaseClient';
import { readAdminCode } from '@/lib/ticket-pin-client';
import { shrinkForStorage } from '@/lib/shrink-image';

const FROM = '2026-12-24T15:00:00Z'; // 12/25 0시 (한국) — 글자 문제가 생긴 날
const CHECKED_LS = 'g7bb-cleantext-checked';

interface Row {
  id: string;
  nickname: string | null;
  species: string | null;
  created_at: string;
  ticket?: string | null;
}
type Check = { hasText: boolean; text: string };
interface Fix {
  busy?: boolean;
  error?: string;
  before?: string; // data URL
  after?: { image: string; mime: string };
  saved?: boolean;
}

function loadChecked(): Record<string, Check> {
  try {
    return JSON.parse(localStorage.getItem(CHECKED_LS) || '{}') || {};
  } catch {
    return {};
  }
}

async function thumb(src: string): Promise<string> {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      const k = 220 / Math.max(im.width, im.height);
      c.width = Math.round(im.width * k);
      c.height = Math.round(im.height * k);
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.7));
    };
    im.onerror = () => resolve('');
    im.src = src;
  });
}

async function fullImage(id: string): Promise<{ data: string; mime: string } | null> {
  const { data } = await supabase.from('insects').select('image_base64, mime_type').eq('id', id).limit(1);
  const r: any = data?.[0];
  if (!r?.image_base64) return null;
  return { data: String(r.image_base64).replace(/^data:[^,]*,/, ''), mime: r.mime_type || 'image/jpeg' };
}

async function api(body: object) {
  const res = await fetch('/api/clean-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: readAdminCode(), ...body }),
  });
  let j: any = {};
  try {
    j = await res.json();
  } catch {
    throw new Error(`서버 오류 (${res.status})`);
  }
  if (!res.ok) throw new Error(j.error || `오류 ${res.status}`);
  return j;
}

function CleanText() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [checked, setChecked] = useState<Record<string, Check>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState('');
  const [fixes, setFixes] = useState<Record<string, Fix>>({});
  const [showAll, setShowAll] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    setChecked(loadChecked());
    (async () => {
      const all: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from('insects')
          .select('id, nickname, species, created_at, player_id')
          .gte('created_at', FROM)
          .order('created_at', { ascending: false })
          .range(from, from + 999);
        if (error) break;
        all.push(...((data || []) as any));
        if (!data || data.length < 1000) break;
      }
      const pids = Array.from(new Set(all.map((r: any) => r.player_id).filter(Boolean)));
      const tickets = new Map<string, string>();
      for (let i = 0; i < pids.length; i += 100) {
        const { data } = await supabase.from('players').select('id, ticket_code').in('id', pids.slice(i, i + 100));
        (data || []).forEach((p: any) => tickets.set(p.id, p.ticket_code));
      }
      setRows(all.map((r: any) => ({ ...r, ticket: tickets.get(r.player_id) ?? null })));
    })();
  }, []);

  const setCheck = (id: string, c: Check) =>
    setChecked((m) => {
      const n = { ...m, [id]: c };
      try {
        localStorage.setItem(CHECKED_LS, JSON.stringify(n));
      } catch {}
      return n;
    });
  const setFix = (id: string, f: Partial<Fix>) => setFixes((m) => ({ ...m, [id]: { ...m[id], ...f } }));

  const scan = useCallback(
    async (again: boolean) => {
      if (!rows) return;
      stop.current = false;
      setScanning(true);
      const todo = rows.filter((r) => again || !checked[r.id]);
      let done = 0;
      let found = 0;
      const one = async (r: Row) => {
        if (stop.current) return;
        try {
          const img = await fullImage(r.id);
          if (!img) return;
          const t = await thumb(`data:${img.mime};base64,${img.data}`);
          if (t) setThumbs((m) => ({ ...m, [r.id]: t }));
          const res = await api({ action: 'check', imageBase64: img.data, mimeType: img.mime });
          setCheck(r.id, { hasText: !!res.hasText, text: res.text || '' });
          if (res.hasText) found++;
        } catch {
          // 다음에 다시 찾으면 됨
        } finally {
          done++;
          setProgress(`${done} / ${todo.length} 장 확인 · 글자 ${found}장`);
        }
      };
      for (let i = 0; i < todo.length && !stop.current; i += 3) await Promise.all(todo.slice(i, i + 3).map(one));
      setScanning(false);
    },
    [rows, checked]
  );

  const clean = useCallback(async (r: Row) => {
    setFix(r.id, { busy: true, error: undefined, saved: false });
    try {
      const img = await fullImage(r.id);
      if (!img) throw new Error('그림이 없어');
      const before = `data:${img.mime};base64,${img.data}`;
      setFix(r.id, { before });
      const res = await api({ action: 'clean', imageBase64: img.data, mimeType: img.mime });
      const small = await shrinkForStorage(res.imageBase64, res.mimeType);
      setFix(r.id, { busy: false, after: small });
    } catch (e: any) {
      setFix(r.id, { busy: false, error: e?.message || '실패' });
    }
  }, []);

  const save = useCallback(async (r: Row, f: Fix | undefined) => {
    if (!f?.after) return;
    setFix(r.id, { busy: true, error: undefined });
    try {
      const { data: cur, error: e1 } = await supabase.from('insects').select('stats').eq('id', r.id).limit(1);
      if (e1) throw e1;
      const stats = { ...((cur?.[0] as any)?.stats || {}), imgRev: Date.now() };
      const { data, error } = await supabase
        .from('insects')
        .update({ image_base64: f.after.image, mime_type: f.after.mime, stats })
        .eq('id', r.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('서버가 저장을 막았어 (0줄)');
      setFix(r.id, { busy: false, saved: true });
      setCheck(r.id, { hasText: false, text: '' });
      setThumbs((m) => ({ ...m }));
      void thumb(`data:${f.after.mime};base64,${f.after.image}`).then((t) => t && setThumbs((m) => ({ ...m, [r.id]: t })));
    } catch (e: any) {
      setFix(r.id, { busy: false, error: '저장 실패: ' + (e?.message || '') });
    }
  }, []);

  if (!rows) return <p className="text-slate-400">불러오는 중...</p>;

  const flagged = rows.filter((r) => checked[r.id]?.hasText || fixes[r.id]?.after || fixes[r.id]?.saved);
  const unchecked = rows.filter((r) => !checked[r.id]).length;
  const list = showAll ? rows : flagged;
  const ready = flagged.filter((r) => fixes[r.id]?.after && !fixes[r.id]?.saved);

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-slate-800 rounded-2xl p-4 text-sm leading-relaxed">
        <p className="font-bold text-base text-white">🧽 그림 속 글자 지우기</p>
        <p className="text-slate-300 mt-1">
          12/25 부터 만든 그림 <b className="text-white">{rows.length}장</b> · 확인 안 한 그림 {unchecked}장 · 글자 찾음{' '}
          <b className="text-amber-300">{rows.filter((r) => checked[r.id]?.hasText).length}장</b>
        </p>
        <p className="text-slate-400 mt-1">
          ① 🔎 찾기 → ② 🧽 글자 지우기 (곤충·배경은 그대로, 15초쯤) → ③ 눈으로 보고 ✅ 저장. 저장하면 아이 카드·순위판·영상에 새 그림이 나와 (TV 는 F5).
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          {scanning ? (
            <button onClick={() => (stop.current = true)} className="bg-rose-500 text-white font-bold px-4 py-2 rounded-xl">
              ⏹ 멈추기 · {progress}
            </button>
          ) : (
            <>
              <button onClick={() => void scan(false)} className="bg-amber-400 text-slate-900 font-black px-4 py-2 rounded-xl">
                🔎 글자 들어간 그림 찾기 ({unchecked}장)
              </button>
              <button onClick={() => void scan(true)} className="bg-slate-700 font-bold px-3 py-2 rounded-xl text-xs">
                전부 다시 찾기
              </button>
            </>
          )}
          {flagged.some((r) => !fixes[r.id]?.after && !fixes[r.id]?.saved && !fixes[r.id]?.busy) && (
            <button
              onClick={async () => {
                const todo = flagged.filter((r) => !fixes[r.id]?.after && !fixes[r.id]?.saved && !fixes[r.id]?.busy);
                for (let i = 0; i < todo.length; i += 2) await Promise.all(todo.slice(i, i + 2).map(clean));
              }}
              className="bg-sky-400 text-slate-900 font-black px-4 py-2 rounded-xl"
            >
              🧽 찾은 것 전부 글자 지우기
            </button>
          )}
          {ready.length > 0 && (
            <button onClick={async () => { for (const r of ready) await save(r, fixes[r.id]); }} className="bg-emerald-500 text-slate-900 font-black px-4 py-2 rounded-xl">
              ✅ 지운 것 {ready.length}장 전부 저장
            </button>
          )}
        </div>
        {progress && !scanning && <p className="text-xs text-slate-400 mt-2">{progress}</p>}
        <label className="flex items-center gap-2 mt-3 text-xs text-slate-300">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          모든 그림 보기 (AI 가 못 찾은 글자는 여기서 🧽 직접)
        </label>
      </div>

      {list.length === 0 && <p className="text-slate-400 text-sm">{unchecked > 0 ? '먼저 🔎 찾기를 눌러줘.' : '글자 들어간 그림이 없어! 🎉'}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((r) => {
          const c = checked[r.id];
          const f = fixes[r.id];
          return (
            <div key={r.id} className={`rounded-2xl p-3 ${f?.saved ? 'bg-emerald-900/40 border border-emerald-500' : c?.hasText ? 'bg-amber-900/30 border border-amber-500/60' : 'bg-slate-800'}`}>
              <p className="text-sm font-bold">
                {r.nickname || '(이름 없음)'} <span className="text-slate-400 font-normal">· {r.species} · {r.ticket?.replace(/^A-/, '') ?? '-'}</span>
              </p>
              {c?.hasText && c.text && <p className="text-[11px] text-amber-300 mt-0.5 break-all">글자: “{c.text}”</p>}
              <div className="grid grid-cols-2 gap-2 mt-2">
                <div>
                  <p className="text-[10px] text-slate-400">지금</p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {(f?.before || thumbs[r.id]) ? <img src={f?.before || thumbs[r.id]} alt="" className="w-full rounded-lg bg-black" /> : <div className="aspect-square rounded-lg bg-slate-900" />}
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">글자 지운 것</p>
                  {f?.after ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`data:${f.after.mime};base64,${f.after.image}`} alt="" className="w-full rounded-lg bg-black" />
                  ) : (
                    <div className="aspect-square rounded-lg bg-slate-900 flex items-center justify-center text-xs text-slate-500">{f?.busy ? '🧽 지우는 중...' : '-'}</div>
                  )}
                </div>
              </div>
              {f?.error && <p className="text-xs text-rose-300 mt-1">{f.error}</p>}
              <div className="flex gap-2 mt-2">
                {f?.saved ? (
                  <p className="text-sm font-bold text-emerald-300">✅ 서버에 저장했어</p>
                ) : (
                  <>
                    <button disabled={f?.busy} onClick={() => void clean(r)} className="flex-1 bg-sky-500 text-slate-900 font-bold py-2 rounded-xl text-sm disabled:opacity-50">
                      {f?.after ? '🔄 다시 지우기' : '🧽 글자 지우기'}
                    </button>
                    {f?.after && (
                      <button disabled={f?.busy} onClick={() => void save(r, f)} className="flex-1 bg-emerald-500 text-slate-900 font-black py-2 rounded-xl text-sm disabled:opacity-50">
                        ✅ 이걸로 저장
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AdminGate title="그림 속 글자 지우기">
      <CleanText />
    </AdminGate>
  );
}

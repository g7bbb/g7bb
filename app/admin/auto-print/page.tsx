'use client';

// 🖨️ 새 카드 자동 인쇄 (2026-12-05 Jin: "새로 만든 곤충카드가 서버에 올라가는 순간 셀피로 자동 인쇄 — 사람이 덜 필요하게")
//
// - 8초마다 새 곤충만 가볍게 확인 (그림 없이 id·시각) → 새 것이 있으면 그 한 마리만 받아 셀피 카드(54×86mm) 그림(PNG)을 만든다.
// - 📱 폰(유진 폰, Canon PRINT 앱에 셀피 연결 — 부산 현장): 웹이 다른 앱의 [인쇄]를 대신 누를 수 없다 →
//   띵 소리·진동 + 카드가 크게 뜨고 **📤 셀피로** 한 번 → 공유 창 → Canon PRINT → 인쇄.
// - 💻 노트북(셀피를 PC 프린터로 연결): "자동 인쇄" 를 켜면 window.print(). 크롬을 `--kiosk-printing` 으로 켜면 인쇄 창 없이 바로.
// - 한 번 뽑은 곤충은 이 기기에 기억(localStorage) → 새로고침해도 다시 안 뽑는다. 🔁 다시 뽑기는 직접.
// - 테스트 번호(900~)·직원 번호(450~500)는 기본으로 안 뽑음 (체크로 켤 수 있음).

import { useEffect, useRef, useState } from 'react';
import VenuePicker from '../venue-picker';
import { deviceVenue, loadVenueRanges, venueOfTicket, type VenueKey } from '@/lib/venue';
import AdminGate from '../admin-gate';
import { supabase } from '@/lib/supabaseClient';
import type { Insect, Player } from '@/lib/types';
import SelphyCard from '@/app/card/selphy-card';
import { decoOf } from '@/lib/deco';
import type { InsectCardData } from '@/app/card/insect-card';
import { statsForInsect } from '@/lib/insect-stats';
import { effectiveVisit } from '@/lib/card';
import { tierForPlayer } from '@/lib/tiers';
import { SITE_URL } from '@/lib/site';
import { fetchTicketPins } from '@/lib/ticket-pin-client';
import { displayTicket, isStaffTicket, isTestTicket } from '@/lib/ticket';
import { playSound, unlockAudio } from '@/lib/sfx';
import { useWakeLock } from '@/lib/wake-lock';

const POLL_MS = 8000;
/** 한 장 뽑고 다음 장까지 쉬는 시간 (셀피 한 장 ≈ 40~50초 — 프린터가 줄을 세우니 길 필요는 없다) */
const GAP_MS = 4000;
const DONE_KEY = 'g7bb-autoprint-done';

type Owner = Pick<Player, 'id' | 'display_name' | 'ticket_code' | 'survey'>;
interface Job {
  id: string;
  name: string;
  ticket: string | null;
  at: string;
  state: 'wait' | 'printing' | 'ready' | 'done' | 'skip' | 'fail';
  printedAt?: number;
  /** 만든 카드 그림 (최근 몇 장만 들고 있는다 — 한 장 2MB 안팎) */
  png?: string;
}
const KEEP_PNG = 6;

function readDone(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}
function writeDone(s: Set<string>) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(Array.from(s).slice(-500)));
  } catch {}
}

export default function AutoPrintPage() {
  return (
    <AdminGate title="새 카드 바로 인쇄">
      <AutoPrint />
    </AdminGate>
  );
}

function AutoPrint() {
  const [running, setRunning] = useState(false);
  const [withTest, setWithTest] = useState(false);
  /** 💻 노트북 자동 인쇄 (폰은 끔 — 공유 버튼으로) */
  const [autoPrint, setAutoPrint] = useState(false);
  const autoPrintRef = useRef(autoPrint);
  autoPrintRef.current = autoPrint;
  useWakeLock(running);
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const [jobs, setJobs] = useState<Job[]>([]);
  const [card, setCard] = useState<InsectCardData | null>(null);
  const [png, setPng] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const sinceRef = useRef<string>(new Date().toISOString());
  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  /** 공유할 파일을 미리 만들어 둔다 — 버튼을 누른 뒤 기다리면 폰이 '누른 순간'을 잊어 공유 창이 막힌다 */
  const blobs = useRef(new Map<string, Blob>());
  // 🛝 이 기기가 로라바운스면 로라바운스 아이 카드만, 행사 부스면 로라바운스 아이는 빼고 (12/24, lib/venue.ts)
  const venueRef = useRef<VenueKey | null>(null);
  useEffect(() => {
    venueRef.current = deviceVenue();
    void loadVenueRanges();
  }, []);
  const withTestRef = useRef(withTest);
  withTestRef.current = withTest;

  const patch = (id: string, p: Partial<Job>) =>
    setJobs((js) => {
      let withPng = 0;
      return js
        .map((j) => (j.id === id ? { ...j, ...p } : j))
        .map((j) => (j.png && ++withPng > KEEP_PNG ? { ...j, png: undefined } : j));
    });

  // 🔎 새 곤충 확인 (그림 없이)
  useEffect(() => {
    if (!running) return;
    let alive = true;
    const tick = async () => {
      try {
        const { data, error } = await supabase
          .from('insects')
          .select('id, nickname, player_id, created_at')
          .gt('created_at', sinceRef.current)
          .order('created_at', { ascending: true })
          .limit(30);
        if (error || !alive || !data?.length) return;
        sinceRef.current = (data[data.length - 1] as any).created_at;
        const ids = Array.from(new Set(data.map((r: any) => r.player_id)));
        const { data: ps } = await supabase.from('players').select('id, ticket_code').in('id', ids);
        const tix = new Map((ps || []).map((p: any) => [p.id, p.ticket_code as string]));
        const vRanges = await loadVenueRanges();
        const done = readDone();
        const fresh: Job[] = [];
        for (const r of data as any[]) {
          if (done.has(r.id)) continue;
          const ticket = tix.get(r.player_id) ?? null;
          const otherPlace = venueOfTicket(ticket, vRanges) !== venueRef.current;
          const skip = otherPlace || (!withTestRef.current && (isTestTicket(ticket) || isStaffTicket(ticket)));
          fresh.push({ id: r.id, name: r.nickname || '이름없음', ticket, at: r.created_at, state: skip ? 'skip' : 'wait' });
          if (!skip) queueRef.current.push(r.id);
        }
        if (fresh.length) setJobs((js) => [...fresh.reverse(), ...js].slice(0, 80));
        void pump();
      } catch {
        /* 다음 번에 다시 */
      }
    };
    void tick();
    const t = window.setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  async function pump() {
    if (busyRef.current) return;
    const id = queueRef.current.shift();
    if (!id) return;
    busyRef.current = true;
    try {
      await printOne(id);
    } finally {
      busyRef.current = false;
      if (queueRef.current.length) window.setTimeout(() => void pump(), GAP_MS);
    }
  }

  async function printOne(id: string) {
    patch(id, { state: 'printing' });
    setMsg('');
    try {
      const { data: ins, error } = await supabase.from('insects').select('*').eq('id', id).single();
      if (error || !ins) throw error || new Error('no insect');
      const insect = ins as Insect;
      const [{ data: owner }, { data: siblings }] = await Promise.all([
        supabase.from('players').select('id, display_name, ticket_code, survey').eq('id', insect.player_id).maybeSingle(),
        supabase.from('insects').select('id').eq('player_id', insect.player_id).order('created_at', { ascending: true }),
      ]);
      const o = (owner as Owner | null) ?? null;
      const order = Math.max(1, (siblings || []).findIndex((s: any) => s.id === id) + 1);
      let pin: string | null = null;
      if (o?.ticket_code) pin = (await fetchTicketPins([o.ticket_code]).catch(() => ({}) as Record<string, string>))[o.ticket_code] ?? null;
      setPng(null);
      setCard({
        nickname: insect.nickname,
        ownerName: o?.display_name,
        species: insect.species,
        origin: insect.origin,
        stats: statsForInsect(insect),
        level: insect.level ?? 1,
        image: insect.image_base64,
        mime: insect.mime_type || 'image/jpeg',
        ticketCode: o?.ticket_code ?? null,
        visit: effectiveVisit(order, tierForPlayer(o).card),
        qrOrigin: SITE_URL,
        qrPin: pin,
        hideLabel: true,
        deco: decoOf(insect.stats),
      });
      // 카드가 그려지고 그림·QR 이 다 뜰 때까지
      await new Promise((r) => setTimeout(r, 150));
      const node = cardRef.current;
      if (!node) throw new Error('no node');
      for (let i = 0; i < 40; i++) {
        const imgs = Array.from(node.querySelectorAll('img'));
        const qrReady = !o?.ticket_code || imgs.length >= 2;
        if (qrReady && imgs.every((im) => im.complete && im.naturalWidth > 0)) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      try {
        await (document as any).fonts?.ready;
      } catch {}
      const { toPng } = await import('html-to-image');
      const url = await toPng(node, { pixelRatio: 2, cacheBust: false, style: { margin: '0' } });
      setPng(url);
      try {
        blobs.current.set(id, await (await fetch(url)).blob());
        const keys = Array.from(blobs.current.keys());
        keys.slice(0, Math.max(0, keys.length - KEEP_PNG)).forEach((k) => blobs.current.delete(k));
      } catch {}
      const done = readDone();
      done.add(id);
      writeDone(done);
      if (!autoPrintRef.current) {
        // 📱 폰: 알려주고 직원이 📤 셀피로
        patch(id, { state: 'ready', png: url });
        playSound('next');
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {}
        return;
      }
      await printPng(url);
      patch(id, { state: 'done', printedAt: Date.now(), png: url });
    } catch {
      patch(id, { state: 'fail' });
      setMsg('카드를 못 만들었어. 🔁 다시 뽑기를 눌러줘.');
    }
  }

  async function printPng(url: string) {
    setPng(url);
    // 인쇄용 그림이 화면(인쇄 영역)에 다 그려진 뒤
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = url;
    });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.print();
  }

  /** 📤 셀피로 — 공유 창 → Canon PRINT (버튼을 누른 그 순간에 바로 불러야 폰이 막지 않는다) */
  async function share(j: Job) {
    if (!j.png) return;
    const blob = blobs.current.get(j.id) ?? (await (await fetch(j.png)).blob());
    const name = `G7BB_selphy_${j.ticket ?? 'insect'}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'G7BB 카드' });
        patch(j.id, { state: 'done', printedAt: Date.now() });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = j.png;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    patch(j.id, { state: 'done', printedAt: Date.now() });
  }

  function reprint(id: string) {
    queueRef.current.push(id);
    patch(id, { state: 'wait' });
    void pump();
  }

  return (
    <main className="ap-main max-w-xl mx-auto min-h-screen px-4 py-6 flex flex-col gap-4" style={{ wordBreak: 'keep-all' }}>
      <style jsx global>{`
        @page {
          size: 54mm 86mm;
          margin: 0;
        }
        html {
          font-size: 16px !important;
        }
        .print-only {
          display: none;
        }
        @media print {
          html body {
            background: #fff !important;
            margin: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          .ap-main {
            padding: 0 !important;
            margin: 0 !important;
            min-height: 0 !important;
            gap: 0 !important;
            display: block !important;
          }
          .print-only {
            display: block !important;
            width: 54mm;
            height: 86mm;
            overflow: hidden;
          }
          .print-only img {
            width: 54mm;
            height: 86mm;
            display: block;
          }
        }
      `}</style>

      <div className="no-print flex flex-col gap-4">
        <h1 className="text-2xl font-black text-center">🖨️ 새 카드 바로 인쇄</h1>
        <p className="text-sm text-slate-300 leading-relaxed bg-slate-800 rounded-2xl px-4 py-3">
          켜두면 아이가 곤충을 저장하는 순간 <b>🔔 띵 소리·진동</b>과 함께 <b>셀피 카드(54×86mm)</b>가 여기 떠.
          <br />📱 폰: <b>📤 셀피로</b> → <b>Canon PRINT</b> → 용지 <b>카드 크기</b> → 인쇄.
          <br />💻 노트북(셀피를 PC 프린터로 연결했으면): 아래 <b>자동 인쇄</b>를 켜면 바로 뽑혀.
          <br />⚠️ 화면을 켜둔 채로 둬 (다른 앱으로 가 있으면 확인이 늦어져).
        </p>

        <button
          onClick={() => {
            if (!running) {
              sinceRef.current = new Date(Date.now() - 60_000).toISOString(); // 켜기 1분 전 것부터
              unlockAudio(['next']); // 폰은 누른 순간에만 소리를 켤 수 있다
            }
            setRunning((r) => !r);
          }}
          className={`rounded-2xl py-5 text-2xl font-black ${running ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-900'}`}
        >
          {running ? '⏸ 멈추기' : '▶️ 시작 (새 카드 기다리기)'}
        </button>
        <p className="text-center text-sm text-slate-400">
          {running ? `🟢 켜짐 · ${POLL_MS / 1000}초마다 새 곤충을 확인하고 있어` : '⚪ 꺼짐'}
        </p>
        <p className="text-sm font-bold text-slate-300">📍 이 기기는 어디? (그 장소 아이 카드만 뽑아)</p>
        <VenuePicker compact onChange={(v) => (venueRef.current = v)} />
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={withTest} onChange={(e) => setWithTest(e.target.checked)} />
          🧪 테스트 번호(900~)·직원 번호(450~500)도 뽑기
        </label>
        {!touch && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
            💻 자동 인쇄 (이 노트북에 셀피가 프린터로 연결돼 있을 때 · 크롬 --kiosk-printing 이면 창 없이 바로)
          </label>
        )}
        {msg && <p className="text-center text-sm text-rose-300">{msg}</p>}

        <div className="flex flex-col gap-2">
          {jobs.length === 0 && <p className="text-center text-sm text-slate-500 py-6">아직 새 곤충이 없어. 아이가 곤충을 저장하면 여기 떠.</p>}
          {jobs.map((j) => (
            <div key={j.id} className={`rounded-2xl px-4 py-3 flex flex-col gap-2 ${j.state === 'ready' ? 'bg-emerald-500/15 border-2 border-emerald-400' : 'bg-slate-800'}`}>
              <div className="flex items-center gap-3">
                {j.png && <img src={j.png} alt="" className={`${j.state === 'ready' ? 'w-28' : 'w-12'} rounded-md shrink-0`} />}
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">🐞 {j.name}</p>
                  <p className="text-xs text-slate-400">
                    {displayTicket(j.ticket) || '-'}번 · {new Date(j.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className="text-sm mt-0.5">
                    {j.state === 'wait'
                      ? '⏳ 기다림'
                      : j.state === 'printing'
                        ? '🃏 카드 만드는 중'
                        : j.state === 'ready'
                          ? '🆕 새 카드! 셀피로 보내줘'
                          : j.state === 'done'
                            ? '✅ 보냄'
                            : j.state === 'skip'
                              ? '🧪 테스트 번호라 건너뜀'
                              : '❌ 실패'}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                {j.png && (
                  <button onClick={() => void share(j)} className="flex-1 bg-amber-400 text-slate-900 rounded-xl py-3 font-black">
                    {touch ? '📤 셀피로' : '⬇️ 카드 받기'}
                  </button>
                )}
                {j.png && !touch && (
                  <button onClick={() => void printPng(j.png!).then(() => patch(j.id, { state: 'done', printedAt: Date.now() }))} className="flex-1 bg-slate-700 rounded-xl py-3 font-bold">
                    🖨️ 인쇄
                  </button>
                )}
                {(j.state === 'skip' || j.state === 'fail' || (!j.png && j.state === 'done')) && (
                  <button onClick={() => reprint(j.id)} className="flex-1 bg-slate-700 rounded-xl py-3 font-bold">
                    🃏 {j.state === 'skip' ? '카드 만들기' : '다시 만들기'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* 카드를 그려서 PNG 로 찍는 자리 (화면 밖) */}
        <div style={{ position: 'fixed', left: -10000, top: 0 }} aria-hidden>
          {card && (
            <div ref={cardRef} style={{ width: 540 }}>
              <SelphyCard data={card} />
            </div>
          )}
        </div>
      </div>

      {/* 🖨️ 인쇄될 때만 보이는 것 = 카드 그림 한 장 (54×86mm) */}
      {png && (
        <div className="print-only">
          <img src={png} alt="" />
        </div>
      )}
    </main>
  );
}

'use client';

// 🏠 직원 화면: 집에서 게임 (12/14 Jin "QR 을 찍으면 대기중, 우리에게 알림 — 직원 화면에 게임 요청한 아이의 카드 · '집에서 게임하기' 버튼 → 10게임")
// - 8초마다 새 요청 확인 → 새로 오면 띵 + 진동 + (허락했으면) 브라우저 알림. 이 화면을 켜 둔 기기에서만 울린다.
// - 카드: 곤충 그림·곤충 이름(= 입금자 이름)·아이 닉네임·번호·요청 시각 → [🏠 집에서 게임하기 (10게임)] / [✖ 지우기]
// - 아래: 집에서 하고 있는 아이 목록(남은 게임) + 다 쓰면 [+10게임 더].

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { Player } from '@/lib/types';
import { displayTicket } from '@/lib/ticket';
import { HOME_GAMES, dismissHomeRequest, grantHomePlay, loadHomeList, playStatus, readGameState } from '@/lib/game-state';
import { tierForPlayer } from '@/lib/tiers';
import { playSound, unlockAudio } from '@/lib/sfx';
import AdminGate from '../admin-gate';

const POLL_MS = 8000;

interface InsectInfo {
  nickname: string;
  species: string;
  level: number;
  image: string | null;
}

function ago(iso?: string): string {
  if (!iso) return '';
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

function HomeGameAdmin() {
  const [pending, setPending] = useState<Player[]>([]);
  const [active, setActive] = useState<Player[]>([]);
  const [insects, setInsects] = useState<Record<string, InsectInfo>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notifyOn, setNotifyOn] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const loadInsects = useCallback(async (ids: string[], withImage: string[]) => {
    const need = ids.filter((id) => !insects[id]);
    if (!need.length) return;
    const { data } = await supabase
      .from('insects')
      .select('player_id, nickname, species, level, created_at')
      .in('player_id', need)
      .order('created_at', { ascending: false });
    const map: Record<string, InsectInfo> = {};
    ((data as any[]) ?? []).forEach((r) => {
      if (!map[r.player_id]) map[r.player_id] = { nickname: r.nickname, species: r.species, level: r.level ?? 1, image: null };
    });
    // 그림은 기다리는 아이 것만 (카드로 크게 보여줌)
    for (const id of withImage.filter((x) => need.includes(x))) {
      const { data: img } = await supabase
        .from('insects')
        .select('image_base64, mime_type')
        .eq('player_id', id)
        .order('created_at', { ascending: false })
        .limit(1);
      const row = (img as any[])?.[0];
      if (row?.image_base64 && map[id]) map[id].image = `data:${row.mime_type || 'image/jpeg'};base64,${row.image_base64}`;
    }
    setInsects((cur) => ({ ...cur, ...map }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insects]);

  const refresh = useCallback(async () => {
    try {
      const list = await loadHomeList();
      setPending(list.pending);
      setActive(list.active);
      setError('');
      setLoaded(true);
      const ids = list.pending.map((p) => p.id);
      // 🔔 새 요청 알림 (처음 연 순간 이미 있던 건 울리지 않음)
      if (seen.current) {
        const fresh = list.pending.filter((p) => !seen.current!.has(`${p.id}@${readGameState(p).homeReqAt}`));
        if (fresh.length) {
          playSound('next');
          try {
            navigator.vibrate?.([200, 100, 200]);
          } catch {
            /* 무시 */
          }
          try {
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('🏠 집에서 게임 요청!', { body: fresh.map((p) => `${displayTicket(p.ticket_code)}번 ${p.display_name}`).join(', ') });
            }
          } catch {
            /* 무시 */
          }
        }
      }
      seen.current = new Set(list.pending.map((p) => `${p.id}@${readGameState(p).homeReqAt}`));
      void loadInsects([...ids, ...list.active.map((p) => p.id)], ids);
    } catch (e: any) {
      setError(e?.message ?? '불러오지 못했어요.');
    }
  }, [loadInsects]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      setNotifyOn('Notification' in window && Notification.permission === 'granted');
    } catch {
      /* 무시 */
    }
  }, []);

  async function askNotify() {
    unlockAudio();
    try {
      if ('Notification' in window) setNotifyOn((await Notification.requestPermission()) === 'granted');
    } catch {
      /* 무시 */
    }
  }

  async function grant(p: Player) {
    const insect = insects[p.id]?.nickname || p.display_name;
    if (!window.confirm(`🐞 ${insect} (${displayTicket(p.ticket_code)}번)\n입금 확인했어요? 집에서 ${HOME_GAMES}게임을 열어줄게요.`)) return;
    setBusy(p.id);
    try {
      await grantHomePlay(p.id);
      await refresh();
    } catch (e: any) {
      window.alert(e?.message ?? '저장하지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function dismiss(p: Player) {
    if (!window.confirm(`${displayTicket(p.ticket_code)}번 요청을 목록에서 지울까요? (아이 화면엔 "입금 확인이 아직 안 됐어요" 가 떠요)`)) return;
    setBusy(p.id);
    try {
      await dismissHomeRequest(p.id);
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4" onPointerDown={() => unlockAudio()}>
      <div className="rounded-2xl border border-emerald-400/60 bg-emerald-400/10 px-4 py-3 text-sm leading-relaxed">
        <p className="font-black text-emerald-200">🔔 이 화면을 켜 두면 새 요청이 올 때 띵 소리·진동이 나요</p>
        <p className="text-slate-300">
          {POLL_MS / 1000}초마다 확인 · 화면을 한 번 눌러야 소리가 나요 · 입금자 이름 = <b>곤충 이름</b>으로 맞춰 보세요
        </p>
        {!notifyOn && (
          <button onClick={() => void askNotify()} className="mt-2 rounded-xl bg-emerald-400 px-3 py-1.5 text-sm font-black text-slate-900">
            🔔 다른 탭에 있어도 알림 받기 (허락)
          </button>
        )}
      </div>

      {error && <p className="text-rose-300 text-sm">{error}</p>}

      <section>
        <h2 className="text-lg font-black text-amber-300">⏳ 입금 확인 기다리는 중 ({pending.length})</h2>
        {loaded && pending.length === 0 && <p className="mt-2 text-sm text-slate-400">지금 기다리는 친구가 없어요.</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {pending.map((p) => {
            const info = insects[p.id];
            const st = readGameState(p);
            const tier = tierForPlayer(p);
            const unlimited = !Number.isFinite(tier.games) && !tier.perHour;
            return (
              <div key={p.id} className="rounded-2xl border-2 border-amber-300 bg-slate-900 p-3 flex gap-3">
                <div className="w-28 shrink-0 aspect-[4/5] rounded-xl overflow-hidden bg-slate-800 border border-slate-600">
                  {info?.image ? <img src={info.image} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full grid place-items-center text-3xl">🐞</div>}
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <p className="text-xl font-black leading-tight break-all">🐞 {info?.nickname || '…'}</p>
                  <p className="text-sm text-slate-300">
                    👦 {p.display_name} · <b>{displayTicket(p.ticket_code)}번</b>
                  </p>
                  <p className="text-xs text-slate-400">
                    {info ? `${info.species} · LV.${info.level} · ` : ''}
                    {tier.emoji} {tier.price} · 요청 {ago(st.homeReqAt)}
                  </p>
                  {unlimited && <p className="text-xs font-bold text-amber-300">이미 무제한 참가권이에요 (확인만 해도 바로 들어가요)</p>}
                  <button
                    onClick={() => void grant(p)}
                    disabled={busy === p.id}
                    className="mt-auto rounded-xl bg-emerald-400 py-2.5 text-base font-black text-slate-900 active:scale-95 transition disabled:opacity-50"
                  >
                    🏠 집에서 게임하기 ({HOME_GAMES}게임)
                  </button>
                  <button onClick={() => void dismiss(p)} disabled={busy === p.id} className="text-xs text-slate-400 underline underline-offset-2">
                    ✖ 목록에서 지우기
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-black text-emerald-300">🏠 집에서 게임하는 친구 ({active.length})</h2>
        {loaded && active.length === 0 && <p className="mt-2 text-sm text-slate-400">아직 없어요.</p>}
        <ul className="mt-2 flex flex-col gap-1.5">
          {active.map((p) => {
            const s = playStatus(p);
            const info = insects[p.id];
            return (
              <li key={p.id} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 flex items-center gap-2 text-sm">
                <div className="flex-1 min-w-0">
                  <p className="font-black truncate">🐞 {info?.nickname || p.display_name}</p>
                  <p className="text-xs text-slate-400">
                    👦 {p.display_name} · {displayTicket(p.ticket_code)}번 · 확인 {ago(readGameState(p).homeOkAt)}
                  </p>
                </div>
                <span className={`shrink-0 font-black ${s.left > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {Number.isFinite(s.left) ? `남은 ${s.left}게임` : '무제한'}
                </span>
                {s.left === 0 && (
                  <button onClick={() => void grant(p)} disabled={busy === p.id} className="shrink-0 rounded-lg bg-emerald-400 px-2 py-1 text-xs font-black text-slate-900">
                    +{HOME_GAMES}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export default function HomeGameAdminPage() {
  return (
    <AdminGate title="🏠 집에서 게임">
      <HomeGameAdmin />
    </AdminGate>
  );
}

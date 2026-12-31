'use client';

// 🏆 최종 랭킹 TOP 20 — 카드·미니포스터·엽서 QR 로 들어오면 보이는 화면 (12/5 Jin)
// - 누가 오나: lib/final-ranking.ts shouldShowFinal (부산 게임을 마친 아이 · 대전·인천 아이 · 행사 끝난 뒤엔 누구나), 행사 끝 + 1주일까지
// - 대전·인천 아이는 마지막으로 논 행사의 랭킹 (lastEventForPlayer)
// - "우리 랭킹 영상 말고 20위까지 슬라이드, 1~5위는 천천히, 10위까지는 조금 더 빨리, 20위까지는 더 빨리" (Jin)
// - 순위는 /ranking 과 같은 기준(이번 행사 · 아이별 최고 점수 · 테스트 번호는 따로) + **행사 끝 시각(EVENT_END) 전 기록만** → 행사 뒤엔 안 바뀐다.
// - 그림은 안 받는다(글자만) → 한 번 열 때 데이터 수십 KB. 서버 부담 거의 없음.
// - QR 의 번호(t)로 내 줄을 표시하고, 아래 "🎮 내 곤충으로 들어가기" 는 평소 /start 로 (go=1 이면 다시 이리로 안 보냄).
// - 손가락으로 만지면 자동으로 흐르는 걸 6초 멈춘다 (직접 넘겨보게).

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { KAKAO_CHANNEL_URL } from '@/lib/site';
import { CURRENT_EVENT, EVENT_END, finalRankingCloseAt, type EventInfo } from '@/lib/event-config';
import { lastEventForPlayer, rankingWindow } from '@/lib/final-ranking';
import { gameClosedHere } from '@/lib/game-closed';
import { displayTicket, isTestTicket, normalizeTicket } from '@/lib/ticket';
import { loadTestPlayerIds, sameWorld, type World } from '@/lib/test-world';
import { loadKidNames } from '@/lib/kid-names';
import { BrandMark } from '@/app/brand-logo';
import { applyRankLimit } from '@/lib/rank-limit';

// 🏠 12/25 Jin "그것도 빼줘" — 노란 띠 안 '집에서 접속할 수 있어!!' 안내 숨김. 다시 보이려면 true
const SHOW_HOME_NOTICE = false;
const SHOW = 20;
/** 흐르는 속도 (1초에 몇 px) — 1~5위 천천히 · 6~10위 조금 빠르게 · 11~20위 더 빠르게 */
const SPEED_TOP5 = 26;
const SPEED_TOP10 = 44;
const SPEED_REST = 70;
/** 맨 위·맨 아래에서 쉬는 시간 */
const PAUSE_TOP_MS = 2500;
const PAUSE_END_MS = 3500;
/** 손으로 만지면 자동 흐름을 멈추는 시간 */
const TOUCH_PAUSE_MS = 6000;
const MEDALS = ['🥇', '🥈', '🥉'];

interface Row {
  player_id: string;
  insect_id: string;
  rank: number;
  score: number;
  nickname: string;
  species: string;
  level: number;
  kid: string;
}

interface Mine {
  playerId: string;
  ticket: string;
  kid: string;
  rank: number | null;
  total: number;
}

/** 그 행사 랭킹 기록 (이번 행사는 행사 끝 시각 전까지, 그림 없이 3칸만) */
async function loadFinalBattles(ev: EventInfo) {
  const win = rankingWindow(ev);
  const out: { player_id: string; insect_id: string; score: number }[] = [];
  for (let page = 0; page < 20; page++) {
    let q = supabase.from('battles').select('player_id, insect_id, score').gte('created_at', win.from);
    if (win.to) q = q.lt('created_at', win.to);
    const { data, error } = await q.order('score', { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    out.push(...((data || []) as any));
    if (!data || data.length < 1000) break;
  }
  return applyRankLimit(out); // 🔒 순위 제한 묶음은 최대 4장만 (lib/rank-limit.ts)
}

function FinalInner() {
  const params = useSearchParams();
  const rawTicket = params.get('t') ?? '';
  const ticket = rawTicket ? normalizeTicket(rawTicket) : null;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  // 🔒 끝난 일산 게임은 '들어가기' 버튼 대신 안내 (12/31 Jin). 확인 전에는 버튼을 안 보여준다.
  const [entry, setEntry] = useState<'checking' | 'open' | 'closed'>('checking');
  useEffect(() => {
    if (!ticket) return;
    let alive = true;
    gameClosedHere(ticket)
      .then((c) => alive && setEntry(c ? 'closed' : 'open'))
      .catch(() => alive && setEntry('open'));
    return () => {
      alive = false;
    };
  }, [ticket]);
  /** 보여주는 행사 — 대전·인천 아이면 그 행사 (12/5 Jin "자기들의 순위를") */
  const [ev, setEv] = useState<EventInfo>(CURRENT_EVENT);
  const listRef = useRef<HTMLDivElement>(null);
  const touchedAt = useRef(0);

  useEffect(() => {
    let alive = true;
    // 볼 수 있는 기간이 끝났으면 아예 안 불러온다
    if (Date.now() >= finalRankingCloseAt().getTime()) return;
    (async () => {
      try {
        const viewerIsTest: World = ticket && isTestTicket(ticket) ? 'test' : '';
        const me = ticket
          ? ((await supabase.from('players').select('id, display_name').eq('ticket_code', ticket).maybeSingle()).data as { id: string; display_name: string } | null)
          : null;
        const myEvent = me ? await lastEventForPlayer(me.id).catch(() => CURRENT_EVENT) : CURRENT_EVENT;
        if (alive) setEv(myEvent);
        const [battles, testIds] = await Promise.all([loadFinalBattles(myEvent), loadTestPlayerIds()]);
        const best = new Map<string, { score: number; insect_id: string }>();
        battles.forEach((b) => {
          if (!sameWorld(b.player_id, testIds, viewerIsTest)) return;
          const cur = best.get(b.player_id);
          if (!cur || b.score > cur.score) best.set(b.player_id, { score: b.score, insect_id: b.insect_id });
        });
        const ranked = Array.from(best.entries())
          .map(([player_id, v]) => ({ player_id, ...v }))
          .sort((a, b) => b.score - a.score);
        const rankOf = (score: number) => ranked.filter((r) => r.score > score).length + 1; // 같은 점수는 같은 등수
        const top = ranked.slice(0, SHOW);
        const [{ data: insects }, kids] = await Promise.all([
          top.length
            ? supabase.from('insects').select('id, nickname, species, level').in('id', top.map((r) => r.insect_id))
            : Promise.resolve({ data: [] as any[] }),
          loadKidNames(top.map((r) => r.player_id)),
        ]);
        const info = new Map((insects || []).map((r: any) => [r.id, r]));
        if (!alive) return;
        setRows(
          top.map((r) => {
            const ins: any = info.get(r.insect_id) || {};
            return {
              player_id: r.player_id,
              insect_id: r.insect_id,
              rank: rankOf(r.score),
              score: Math.round(r.score),
              nickname: ins.nickname || '이름없음',
              species: ins.species || '곤충',
              level: ins.level ?? 1,
              kid: kids.get(r.player_id) || '',
            };
          }),
        );
        if (ticket && me) {
          const hit = best.get(me.id);
          setMine({ playerId: me.id, ticket, kid: me.display_name || '', rank: hit ? rankOf(hit.score) : null, total: ranked.length });
        }
      } catch {
        if (alive) setError('순위를 못 불러왔어. 잠깐 뒤에 다시 열어줘!');
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 자동으로 천천히 흘리기 — 칸 맨 위에 걸친 줄의 등수로 속도를 정한다 (/live 와 같은 방식)
  useEffect(() => {
    if (!rows?.length) return;
    let raf = 0;
    let last = performance.now();
    let pauseUntil = last + PAUSE_TOP_MS;
    let pos = 0;
    let goingHome = false;
    const step = (now: number) => {
      const el = listRef.current;
      if (el) {
        const max = el.scrollHeight - el.clientHeight;
        if (now - touchedAt.current < TOUCH_PAUSE_MS) {
          pos = el.scrollTop; // 손으로 옮긴 자리부터 다시
          pauseUntil = Math.max(pauseUntil, touchedAt.current + TOUCH_PAUSE_MS);
        } else if (max > 4 && now > pauseUntil && !goingHome) {
          const box = el.getBoundingClientRect().top;
          const topOf = (n: number) => {
            const row = el.querySelector<HTMLElement>(`[data-pos="${n}"]`);
            return row ? row.getBoundingClientRect().top - box + el.scrollTop : Infinity;
          };
          const speed = pos < topOf(6) ? SPEED_TOP5 : pos < topOf(11) ? SPEED_TOP10 : SPEED_REST;
          pos = Math.min(max, pos + ((now - last) / 1000) * speed);
          el.scrollTop = pos;
          if (pos >= max - 1) {
            goingHome = true;
            window.setTimeout(() => {
              pos = 0;
              el.scrollTo({ top: 0, behavior: 'smooth' });
              pauseUntil = performance.now() + PAUSE_TOP_MS + 800;
              goingHome = false;
            }, PAUSE_END_MS);
          }
        }
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [rows]);

  const touch = () => {
    touchedAt.current = performance.now();
  };
  const end = new Date(EVENT_END);
  /** 한국 시간 글자 (기기 시간대와 상관없이) */
  const kst = (d: Date) => {
    const k = new Date(d.getTime() + 9 * 3_600_000);
    return { m: k.getUTCMonth() + 1, d: k.getUTCDate(), h: k.getUTCHours() };
  };
  const endK = kst(end);
  /** 부산 행사가 아직 안 끝났으면 '지금 랭킹' (게임을 마친 아이가 행사 중에 QR 로 볼 때) */
  const live = ev === CURRENT_EVENT && Date.now() < end.getTime();
  const closeAt = finalRankingCloseAt();
  const closed = Date.now() >= closeAt.getTime();
  const closeLabel = `${kst(closeAt).m}월 ${kst(closeAt).d}일`;
  const k = params.get('k');
  const enterHref = ticket ? `/start?t=${encodeURIComponent(ticket)}${k ? `&k=${encodeURIComponent(k)}` : ''}&go=1` : '/';

  return (
    <main className="h-[100dvh] overflow-hidden px-4 py-3 flex flex-col gap-2.5 max-w-xl mx-auto" style={{ wordBreak: 'keep-all' }}>
      {/* 📢 12/5 Jin: "QR 랭킹접속은 행사가 끝난 주 1주일간만 볼 수 있고, 그 뒤엔 접속할 수 없다고 맨 위에 잘 보이게" */}
      <div className="shrink-0 rounded-2xl border-2 border-yellow-300 bg-yellow-300 px-3 py-2 text-center text-slate-900 shadow-[0_0_18px_rgba(253,224,71,0.45)]">
        <p className="text-[0.95rem] font-black leading-snug">📢 QR 랭킹 보기는 행사가 끝나고 1주일 동안만 볼 수 있어요!</p>
        <p className="text-[0.8rem] font-bold leading-snug">
          {closed ? '보는 기간이 끝나서 이제 접속할 수 없어요.' : `${closeLabel}까지 · 그 뒤엔 접속할 수 없어요.`}
        </p>
        {/* 🏠 12/5 Jin: 집에서도 할 수 있다는 안내 + 1만원 10게임 + 카톡 채널 */}
        {SHOW_HOME_NOTICE && (
        <div className="mt-1.5 border-t-2 border-dashed border-slate-900/25 pt-1.5">
          <p className="text-[0.85rem] font-black leading-snug">🏠 집에서 접속할 수 있어!! 카카오톡 채널로 물어보면 방법을 알려줄게!</p>
          <p className="mt-1 inline-block rounded-full bg-slate-900 px-3 py-0.5 text-[0.95rem] font-black text-yellow-300">
            💰 1만원 10게임 <span className="text-[0.8rem] text-yellow-100">(행사장 2배)</span>
          </p>
          <a
            href={KAKAO_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 flex items-center justify-center gap-1.5 rounded-xl bg-[#FEE500] border-2 border-slate-900 py-1.5 text-[0.9rem] font-black text-[#191919] active:scale-95 transition"
          >
            💬 카카오톡 채널에서 물어보기
          </a>
          <a href={KAKAO_CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="mt-1 block text-[0.85rem] font-bold underline underline-offset-2 break-all">
            {KAKAO_CHANNEL_URL.replace(/^https?:\/\//, '')}
          </a>
        </div>
        )}
      </div>
      <header className="shrink-0 rounded-3xl p-[3px] bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 shadow-[0_0_24px_rgba(251,191,36,0.4)]">
        <div className="rounded-[1.35rem] bg-slate-950 px-3 py-2.5 text-center">
          <div className="flex items-center justify-center gap-2">
            <BrandMark size={40} className="shrink-0" />
            <p className="text-[1.55rem] leading-tight font-black">
              🏆 <span className="text-amber-300">{live ? '지금 랭킹' : '최종 랭킹'}</span> TOP 20
            </p>
          </div>
          <p className="mt-0.5 text-xs font-bold text-slate-300">{ev.name}</p>
          <p className="text-[0.7rem] text-slate-500">
            {live
              ? `아직 행사 중! ${endK.m}월 ${endK.d}일 ${endK.h}시에 최종 확정돼 🐞`
              : ev === CURRENT_EVENT
                ? `${endK.m}월 ${endK.d}일 ${endK.h}시 행사 끝 기준 · 참여해줘서 고마워! 🐞`
                : `${ev.short} 행사 최종 기록 · 참여해줘서 고마워! 🐞`}
          </p>
        </div>
      </header>

      {mine && !closed && (
        <div className="shrink-0 rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-2.5 text-center">
          <p className="text-sm text-emerald-200 font-bold">
            {mine.kid ? `👦 ${mine.kid}` : `${displayTicket(mine.ticket)}번`}의 {live ? '지금' : '최종'} 순위
          </p>
          <p className="text-2xl font-black text-white leading-tight">
            {mine.rank ? (
              <>
                {mine.rank <= 3 ? MEDALS[mine.rank - 1] : '🎉'} {mine.rank}위{' '}
                <span className="text-sm font-bold text-slate-300">/ {mine.total}명</span>
              </>
            ) : (
              <span className="text-lg">랭킹 도전 기록이 없어 😢</span>
            )}
          </p>
          {mine.rank && mine.rank > SHOW && <p className="text-xs text-slate-300">20위 안엔 못 들었지만 정말 잘했어! 다음 행사에서 또 도전하자!</p>}
        </div>
      )}

      {closed ? (
        <p className="flex-1 text-center text-slate-300 py-10 leading-relaxed">
          🙏 랭킹 보기 기간이 끝났어요.
          <br />
          참여해줘서 정말 고마워! 다음 행사에서 또 만나자 🐞
        </p>
      ) : error ? (
        <p className="flex-1 text-center text-rose-300 py-10">{error}</p>
      ) : !rows ? (
        <p className="flex-1 text-center text-slate-400 py-10">순위 불러오는 중...</p>
      ) : rows.length === 0 ? (
        <p className="flex-1 text-center text-slate-400 py-10">랭킹 기록이 없어.</p>
      ) : (
        <div
          ref={listRef}
          onTouchStart={touch}
          onTouchMove={touch}
          onWheel={touch}
          onMouseDown={touch}
          className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 [&>*]:shrink-0 [scrollbar-width:none]"
        >
          {rows.map((r, i) => {
            const me = mine?.playerId === r.player_id;
            if (i < 5) {
              const ring =
                r.rank === 1 ? 'border-amber-300 bg-amber-400/15' : r.rank === 2 ? 'border-slate-300 bg-slate-300/10' : r.rank === 3 ? 'border-orange-400 bg-orange-400/10' : 'border-sky-400/60 bg-sky-400/10';
              return (
                <div
                  key={r.player_id}
                  data-pos={i + 1}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-3 ${ring} ${me ? 'ring-4 ring-emerald-400' : ''}`}
                >
                  <span className="w-12 text-center shrink-0 text-3xl font-black text-amber-200">{MEDALS[r.rank - 1] ?? r.rank}</span>
                  <div className="min-w-0 flex-1">
                    <p className="card-font-title text-[1.35rem] font-black leading-tight [overflow-wrap:anywhere]">
                      🐞 {r.nickname} {me && <span className="text-emerald-300 text-base">← 나!</span>}
                    </p>
                    <p className="text-xs text-slate-300 [overflow-wrap:anywhere]">
                      {r.kid ? `👦 ${r.kid} · ` : ''}LV.{r.level} · {r.species}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg font-black text-emerald-300">{r.score}점</span>
                </div>
              );
            }
            return (
              <div
                key={r.player_id}
                data-pos={i + 1}
                className={`flex items-center gap-2.5 rounded-xl bg-slate-800 px-3 py-2.5 ${me ? 'ring-4 ring-emerald-400' : ''}`}
              >
                <span className="w-8 text-center shrink-0 text-base font-black text-amber-300">{r.rank}</span>
                <span className="flex-1 min-w-0 text-base font-bold leading-tight [overflow-wrap:anywhere]">
                  🐞 {r.nickname}
                  {r.kid && <span className="ml-1.5 text-xs font-normal text-slate-400">👦 {r.kid}</span>}
                  {me && <span className="ml-1 text-emerald-300 text-sm">← 나!</span>}
                </span>
                <span className="text-xs text-slate-400 shrink-0">LV.{r.level}</span>
                <span className="w-16 text-right text-base font-black text-emerald-300 shrink-0">{r.score}점</span>
              </div>
            );
          })}
          <p className="text-center text-xs text-slate-500 py-3">20위까지야. 손가락으로 위아래로 넘겨봐도 돼!</p>
        </div>
      )}

      <div className="shrink-0 grid gap-2 pb-1">
        {ticket && entry === 'closed' && (
          <p className="rounded-2xl bg-slate-800 px-4 py-3 text-center font-bold text-slate-200">🔒 행사가 끝나서 게임은 닫았어. 순위만 볼 수 있어!</p>
        )}
        {ticket && entry === 'open' && (
          <a href={enterHref} className="block text-center rounded-2xl bg-emerald-500 text-slate-900 font-black py-3 text-lg">
            🎮 내 곤충으로 들어가기
          </a>
        )}
      </div>
    </main>
  );
}

export default function FinalPage() {
  return (
    <Suspense fallback={null}>
      <FinalInner />
    </Suspense>
  );
}

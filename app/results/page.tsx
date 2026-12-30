'use client';

// 🏆 G7BB 대회 순위 안내 — 참가자에게 링크로 보내는 화면 (12/13~14 Jin)
// 첫 화면(/results): 제목 "대회 순위 안내" → 📢 안내 왕중왕전(2027 1/1~3, 날짜는 lib/event-results.ts CHAMPION_*, 👑 대박 상품 버튼) · 야외 채집 (12/15 Jin: 1·2 숫자 뺌) → 대회별 버튼
// 대회 화면(/results?ev=busan): 맨 위 🎁 순위별 상품(누르면 상품표 + "본인 순위 확인 뒤 카카오톡 채널 추가 후 상품 문의") → 🔎 내 순위 → TOP 20
// - 내 순위: 📷 QR 또는 번호 + 비밀번호 4자리 → 20위 밖이어도 내 등수. 링크에 ?t=A-014&k=1234 가 있으면 바로.
// - 순위 기준·데이터·문구는 lib/event-results.ts. 그림은 안 받는다(글자만). 음악·자동 로그아웃 없음.

import { Fragment, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { KAKAO_CHANNEL_URL } from '@/lib/site';
import { displayTicket, normalizeTicket, skipsPin } from '@/lib/ticket';
import { verifyTicketPin } from '@/lib/ticket-pin-client';
import { loadKidNames } from '@/lib/kid-names';
import { CHAMPION_DATE, CHAMPION_TIME, EVENT_PRIZES, ONLINE_FEE, ONLINE_INTRO, PRIZE_LINKS, RESULT_EVENTS, RESULT_NOTICES, RankedEntry, loadEventRanking } from '@/lib/event-results';
import { BrandMark } from '@/app/brand-logo';
import QrScanner from '@/app/start/qr-scanner';
import ChampionPrizeButton from '@/app/champion-prizes/button';

// 🏠 12/25 Jin "집에서 게임하기 버튼은 잠깐 없애줘" — 다시 보이려면 true (화면 /home-game 은 그대로 살아 있음)
const SHOW_HOME_GAME = false;
const SHOW = 20;
/** 🌐 온라인 배틀 순위 새로고침 간격 */
const LIVE_MS = 30_000;
const MEDALS = ['🥇', '🥈', '🥉'];
const ME_KEY = 'g7bb-results-me';

interface TopRow extends RankedEntry {
  nickname: string;
  species: string;
  level: number;
  kid: string;
}
interface Me {
  id: string;
  ticket: string;
  kid: string;
}

function ResultsInner() {
  const params = useSearchParams();
  const evKey = params.get('ev');
  const cur = RESULT_EVENTS.find((x) => x.key === evKey) ?? null;
  const qs = (key: string) => {
    const q = new URLSearchParams();
    q.set('ev', key);
    const t = params.get('t');
    const k = params.get('k');
    if (t) q.set('t', t);
    if (k) q.set('k', k);
    return `/results?${q.toString()}`;
  };

  const [ranked, setRanked] = useState<Record<string, RankedEntry[]>>({});
  const [tops, setTops] = useState<Record<string, TopRow[]>>({});
  const [error, setError] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [scan, setScan] = useState(false);
  const [manual, setManual] = useState(false);
  const [num, setNum] = useState('');
  const [pin, setPin] = useState('');
  const [meMsg, setMeMsg] = useState('');
  const [checking, setChecking] = useState(false);
  const [prizeOpen, setPrizeOpen] = useState(false);
  const [liveAt, setLiveAt] = useState<Date | null>(null);

  async function ensure(key: string, fresh = false): Promise<RankedEntry[]> {
    if (ranked[key] && !fresh) return ranked[key];
    const item = RESULT_EVENTS.find((x) => x.key === key)!;
    const list = await loadEventRanking(item.ev);
    setRanked((r) => ({ ...r, [key]: list }));
    return list;
  }

  /** 20위까지 곤충 이름·아이 닉네임 (그림은 안 받음) */
  async function topRows(list: RankedEntry[]): Promise<TopRow[]> {
    const top = list.slice(0, SHOW);
    const [{ data: insects }, kids] = await Promise.all([
      top.length ? supabase.from('insects').select('id, nickname, species, level').in('id', top.map((r) => r.insect_id)) : Promise.resolve({ data: [] as any[] }),
      loadKidNames(top.map((r) => r.player_id)),
    ]);
    const info = new Map((insects || []).map((r: any) => [r.id, r]));
    return top.map((r) => {
      const ins: any = info.get(r.insect_id) || {};
      return { ...r, nickname: ins.nickname || '이름없음', species: ins.species || '', level: ins.level ?? 1, kid: kids.get(r.player_id) || '' };
    });
  }

  // 고른 대회: 순위 + 20위까지 곤충 이름·아이 닉네임
  // 🌐 온라인 배틀은 열어 둔 동안 30초마다 다시 받는다 (실시간, 그림 없이 글자만이라 가벼움)
  useEffect(() => {
    if (!cur) return;
    const key = cur.key;
    const live = !!cur.online;
    let alive = true;
    let shown = false;
    setError('');
    setPrizeOpen(false);
    window.scrollTo(0, 0);
    const load = async (fresh: boolean) => {
      try {
        const list = await ensure(key, fresh);
        if (tops[key] && !fresh) return;
        const rows = await topRows(list);
        if (!alive) return;
        setTops((t) => ({ ...t, [key]: rows }));
        shown = true;
        if (live) setLiveAt(new Date());
        setError('');
      } catch {
        // 실시간 새로고침이 한 번 실패해도 이미 보이는 순위는 그대로 둔다
        if (alive && !shown) setError('순위를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.');
      }
    };
    void load(live);
    const timer = live ? window.setInterval(() => void load(true), LIVE_MS) : 0;
    return () => {
      alive = false;
      if (timer) window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.key]);

  async function login(rawT: string, k: string | null, fromQr: boolean) {
    const ticket = normalizeTicket(rawT);
    setMeMsg('');
    if (!ticket) {
      setMeMsg(fromQr ? '우리 종이 QR 이 아닌 것 같아요.' : '번호를 다시 확인해 주세요.');
      return;
    }
    setChecking(true);
    try {
      if (!skipsPin(ticket) && (!k || !(await verifyTicketPin(ticket, k)))) {
        setMeMsg(fromQr ? 'QR 을 다시 찍어 주세요.' : '비밀번호가 달라요. 종이 번호 아래 🔐 4자리를 확인해 주세요.');
        return;
      }
      const { data } = await supabase.from('players').select('id, display_name').eq('ticket_code', ticket).maybeSingle();
      if (!data) {
        setMeMsg('이 번호로 참여한 기록이 없어요.');
        return;
      }
      const m = { id: (data as any).id, ticket, kid: (data as any).display_name || '' };
      setMe(m);
      setManual(false);
      try {
        sessionStorage.setItem(ME_KEY, JSON.stringify(m));
      } catch {
        // 기억 못 해도 괜찮다
      }
    } catch {
      setMeMsg('확인하지 못했어요. 잠시 뒤에 다시 해 주세요.');
    } finally {
      setChecking(false);
    }
  }

  // 링크에 번호가 있거나, 이 탭에서 이미 확인했으면
  useEffect(() => {
    const t = params.get('t');
    if (t) {
      void login(t, params.get('k'), true);
      return;
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(ME_KEY) || 'null');
      if (saved?.id) setMe(saved);
    } catch {
      // 없음
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 내 순위를 확인했으면 모든 대회 순위를 받아 둔다 (첫 화면 대회 버튼에 "내 순위" 표시)
  useEffect(() => {
    if (me) RESULT_EVENTS.forEach((x) => void ensure(x.key).catch(() => undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);

  const myRankIn = (key: string) => {
    if (!me) return undefined;
    const l = ranked[key];
    if (!l) return undefined;
    const hit = l.find((r) => r.player_id === me.id);
    return { rank: hit?.rank ?? null, total: l.length };
  };

  const scanner = scan && (
    <QrScanner
      onClose={() => setScan(false)}
      onTicket={(t, k) => {
        setScan(false);
        void login(t, k, true);
      }}
    />
  );

  // ── 첫 화면 ──────────────────────────────────────
  if (!cur)
    return (
      <main className="min-h-[100dvh] px-4 py-4 max-w-xl mx-auto flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
        <header className="rounded-3xl p-[3px] bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 shadow-[0_0_24px_rgba(251,191,36,0.4)]">
          <div className="rounded-[1.35rem] bg-slate-950 px-3 py-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <BrandMark size={44} className="shrink-0" />
              <h1 className="text-[1.7rem] leading-tight font-black">
                🏆 <span className="text-amber-300">대회 순위 안내</span>
              </h1>
            </div>
            <p className="mt-1 text-sm font-bold text-slate-300">G7BB 배틀에 참여해 주셔서 고맙습니다!</p>
          </div>
        </header>

        {RESULT_NOTICES.map((n, i) => (
          <section key={i} className={`rounded-2xl border-2 px-4 py-3 ${i === 0 ? 'border-amber-300 bg-amber-400/10' : 'border-emerald-400 bg-emerald-400/10'}`}>
            <p className={`text-lg font-black ${i === 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {n.emoji} {n.title}
            </p>
            <div className="mt-1 flex flex-col gap-0.5">
              {n.lines.map((l, j) => (
                <p key={j} className="text-[0.95rem] font-bold text-slate-100 leading-snug">
                  {l}
                </p>
              ))}
            </div>
            {i === 0 && <ChampionPrizeButton from="results" />}
            {n.link && (
              <a href={n.link.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block rounded-xl bg-slate-800 border border-slate-600 px-3 py-1.5 text-sm font-black">
                {n.link.label}
              </a>
            )}
          </section>
        ))}
        <a
          href={KAKAO_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#FEE500] border-2 border-slate-900 py-2.5 text-base font-black text-[#191919] active:scale-95 transition"
        >
          💬 카카오톡 채널 추가하기
        </a>
        {/* 🏠 집에서 게임 (12/14 Jin) */}
        {SHOW_HOME_GAME && (
        <Link
          href="/home-game"
          className="flex flex-col items-center justify-center rounded-2xl bg-emerald-400 border-2 border-emerald-200 py-3 text-slate-900 active:scale-95 transition"
        >
          <span className="text-lg font-black">🏠 집에서 게임 접속하기</span>
          <span className="text-xs font-bold">만원에 10게임 · 연말 왕중왕전까지 레벨 쑥쑥!</span>
        </Link>
        )}

        <section className="mt-1">
          <p className="text-center text-xl font-black">📋 대회별 순위 보기</p>
          <p className="text-center text-xs text-slate-400">참여한 대회를 눌러 주세요</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {RESULT_EVENTS.map((x) => {
              const mine = myRankIn(x.key);
              if (x.online)
                return (
                  <Link
                    key={x.key}
                    href={qs(x.key)}
                    className="col-span-2 rounded-2xl border-2 border-sky-300 bg-gradient-to-br from-sky-900 to-indigo-900 px-3 py-3 text-center active:scale-95 transition hover:border-sky-200"
                  >
                    <span className="block text-3xl">{x.emoji}</span>
                    <span className="block text-[1.25rem] font-black leading-tight">{x.place}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-0.5 whitespace-nowrap text-[0.9rem] font-black text-white">
                      <span className="inline-block h-2 w-2 rounded-full bg-white animate-pulse" />
                      실시간 순위
                    </span>
                    <span className="mt-1.5 block text-xs font-bold text-sky-100">집에서 참여하는 친구들의 순위 · 다른 지역 순위권도 한 번 더 도전!</span>
                    {mine?.rank && <span className="mt-1 inline-block rounded-full bg-emerald-400 px-2 text-xs font-black text-slate-900">내 순위 {mine.rank}위</span>}
                  </Link>
                );
              return (
                <Link
                  key={x.key}
                  href={qs(x.key)}
                  className="rounded-2xl border-2 border-amber-300/60 bg-slate-800 px-2 py-3 text-center active:scale-95 transition hover:border-amber-300"
                >
                  <span className="block text-3xl">{x.emoji}</span>
                  <span className="block text-[1.05rem] font-black leading-tight">{x.place}</span>
                  <span className="mt-1.5 inline-block rounded-full bg-amber-300/15 border border-amber-300/50 px-2.5 py-0.5 whitespace-nowrap text-[0.9rem] font-black text-amber-200">📅 {x.dates}</span>
                  {mine?.rank && <span className="mt-1 inline-block rounded-full bg-emerald-400 px-2 text-xs font-black text-slate-900">내 순위 {mine.rank}위</span>}
                </Link>
              );
            })}
          </div>
        </section>
        <a href={KAKAO_CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="text-center text-xs font-bold text-slate-400 underline underline-offset-2 py-3">
          궁금한 점은 카카오톡 채널로 물어봐 주세요
        </a>
        {scanner}
      </main>
    );

  // ── 대회 화면 ─────────────────────────────────────
  const list = ranked[cur.key];
  const top = tops[cur.key];
  const prize = EVENT_PRIZES[cur.key];
  const prizeUrl = PRIZE_LINKS[cur.key] || '';
  const mine = myRankIn(cur.key);

  return (
    <main className="min-h-[100dvh] px-4 py-4 max-w-xl mx-auto flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <Link href={params.get('t') ? `/results?t=${encodeURIComponent(params.get('t')!)}${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}` : '/results'} className="self-start rounded-full bg-slate-800 border border-slate-600 px-3 py-1 text-sm font-bold">
        ← 대회 목록
      </Link>
      <header className="rounded-2xl border-2 border-amber-300/60 bg-slate-900 px-3 py-3 text-center">
        <p className="text-3xl">{cur.emoji}</p>
        <h1 className="text-xl font-black text-amber-300 leading-tight">{cur.place}</h1>
        <p className="text-xs text-slate-400">{cur.ev.name}</p>
        {cur.online ? (
          <>
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-0.5 text-sm font-black text-white">
              <span className="inline-block h-2 w-2 rounded-full bg-white animate-pulse" />
              LIVE 실시간 순위
            </p>
            <p className="mt-1 text-xs text-slate-400">
              참가 {list ? list.length : '…'}명{liveAt ? ` · ${liveAt.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Seoul' })} 기준` : ''} · 30초마다 새로 고쳐져요
            </p>
          </>
        ) : (
          <>
            <p className="mt-1.5 inline-block rounded-full bg-amber-300/15 border border-amber-300/50 px-3 py-0.5 text-sm font-bold text-amber-200">📅 {cur.dates} (토·일)</p>
            <p className="mt-1 text-xs text-slate-400">최종 순위{list ? ` · 참가 ${list.length}명` : ''}</p>
          </>
        )}
      </header>

      {/* 🌐 온라인 배틀 설명 (12/15 Jin) */}
      {cur.online && (
        <section className="rounded-2xl border-2 border-sky-300 bg-sky-400/10 px-4 py-3">
          <p className="text-center text-lg font-black text-sky-200">🌐 온라인 배틀이 뭐예요?</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {ONLINE_INTRO.map((line, i) => (
              <Fragment key={i}>
                <li className={`rounded-xl bg-slate-900/70 px-3 py-2 text-[0.95rem] leading-snug ${i === ONLINE_INTRO.length - 1 ? 'font-black text-yellow-200' : 'text-slate-100'}`}>
                  {i === ONLINE_INTRO.length - 1 ? '🏆 ' : '✅ '}
                  {line}
                </li>
                {/* 💰 참가비 (12/26 Jin): 5천 원 크게 + 옆에 작은 빨간 경고 */}
                {i === 1 && (
                  <li className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl border-2 border-yellow-300/70 bg-slate-900/70 px-3 py-2" style={{ wordBreak: 'keep-all' }}>
                    <span className="text-[0.95rem] font-bold text-slate-100">
                      💰 참가비 <span className="text-[1.9rem] font-black leading-none text-yellow-300">{ONLINE_FEE.main}</span>
                    </span>
                    <span className="rounded-md border border-red-400/80 bg-red-500/15 px-2 py-0.5 text-[0.75rem] font-bold leading-snug text-red-400">
                      ⚠️ {ONLINE_FEE.warn}
                    </span>
                  </li>
                )}
              </Fragment>
            ))}
          </ul>
          {/* 👑 왕중왕전 날짜·시간 (12/25, lib/event-results.ts CHAMPION_* 한 곳) */}
          <p className="mt-2 rounded-xl border border-amber-300/60 bg-amber-300/10 px-3 py-2 text-center text-[0.95rem] font-black leading-snug text-amber-200" style={{ wordBreak: 'keep-all' }}>
            👑 왕중왕전 토너먼트 📅 {CHAMPION_DATE} · 매일 {CHAMPION_TIME}
          </p>
          {/* 🏠 12/25 Jin 이 첫 화면 집에서 게임 버튼을 숨겨서 여기도 같이 숨김 (SHOW_HOME_GAME) */}
          {SHOW_HOME_GAME && (
          <Link
            href="/home-game"
            className="mt-2.5 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 border-2 border-emerald-200 py-2.5 text-slate-900 active:scale-95 transition"
          >
            <span className="text-lg font-black">🏠 집에서 게임 접속하기</span>
            <span className="text-xs font-bold">만원에 10게임 · 참여 방법 보기</span>
          </Link>
          )}
        </section>
      )}

      {/* 🎁 순위별 상품 (맨 위) — 온라인 배틀은 상품 안내가 아직 없어서 안 보임 */}
      {!cur.online && (
      <section className="rounded-2xl border-2 border-yellow-300 bg-yellow-300/10">
        <button onClick={() => setPrizeOpen((v) => !v)} className="w-full flex items-center justify-between px-4 py-3 text-left">
          <span className="text-lg font-black text-yellow-200">🎁 순위별 상품</span>
          <span className="text-sm font-black text-yellow-200">{prizeOpen ? '접기 ▲' : '보기 ▼'}</span>
        </button>
        {prizeOpen && (
          <div className="px-4 pb-4 flex flex-col gap-2">
            {prize?.rows.length ? (
              <>
                {prize.rows.map((r) => (
                  <div key={r.rank} className="rounded-xl bg-slate-900/80 px-3 py-2">
                    <p className="font-black text-amber-200">
                      {r.emoji} {r.rank}
                    </p>
                    <p className="text-sm text-slate-100 leading-snug">{r.text}</p>
                  </div>
                ))}
                {prize.note && <p className="text-sm font-bold text-amber-100">✨ {prize.note}</p>}
              </>
            ) : (
              <p className="rounded-xl bg-slate-900/80 px-3 py-2 text-sm text-slate-200">이 대회 상품 안내는 카카오톡 채널에서 확인해 주세요.</p>
            )}
            <p className="rounded-xl border border-yellow-300/60 bg-yellow-300/15 px-3 py-2 text-center text-[0.95rem] font-black text-yellow-100 leading-snug">
              본인 순위 확인 뒤
              <br />
              카카오톡 채널 추가 후
              <br />
              상품 문의 주시면 감사드리겠습니다 🙏
            </p>
            <a
              href={prizeUrl || KAKAO_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FEE500] border-2 border-slate-900 py-2 font-black text-[#191919] active:scale-95 transition"
            >
              💬 카카오톡 채널 추가 · 상품 문의
            </a>
          </div>
        )}
      </section>
      )}

      {/* 🔎 내 순위 */}
      {!me ? (
        <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3 text-center">
          <p className="text-base font-black text-emerald-200">🔎 내 순위 확인</p>
          <p className="text-xs text-slate-300">그림 그린 종이(또는 내 카드)의 QR 을 찍으면 20위 밖이어도 내 순위가 나와요.</p>
          <button onClick={() => setScan(true)} className="mt-2 w-full rounded-2xl bg-emerald-400 py-3 text-lg font-black text-slate-900 active:scale-95 transition">
            📷 내 QR 찍기
          </button>
          {!manual ? (
            <button onClick={() => setManual(true)} className="mt-1.5 text-xs font-bold text-slate-400 underline underline-offset-2">
              QR 이 안 찍혀요 (번호 + 비밀번호로)
            </button>
          ) : (
            <form
              className="mt-2 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void login(num, pin, false);
              }}
            >
              <div className="flex gap-2">
                <input value={num} onChange={(e) => setNum(e.target.value)} inputMode="numeric" placeholder="번호 (예: 14)" className="min-w-0 flex-1 rounded-xl bg-slate-800 px-3 py-2 text-base" />
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="🔐 4자리" className="w-24 rounded-xl bg-slate-800 px-3 py-2 text-base" />
              </div>
              <button disabled={checking} className="rounded-xl bg-slate-700 py-2 font-black disabled:opacity-50">
                {checking ? '확인 중…' : '내 순위 보기'}
              </button>
            </form>
          )}
          {meMsg && <p className="mt-1.5 text-sm font-bold text-rose-300">{meMsg}</p>}
        </section>
      ) : (
        <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3 text-center">
          <p className="text-sm font-bold text-emerald-200">
            {me.kid ? `👦 ${me.kid}` : ''} ({displayTicket(me.ticket)}번) · {cur.place}
          </p>
          <p className="text-3xl font-black text-white leading-tight">
            {!mine ? (
              <span className="text-base text-slate-300">불러오는 중…</span>
            ) : mine.rank ? (
              <>
                {mine.rank <= 3 ? MEDALS[mine.rank - 1] : '🎉'} {mine.rank}위 <span className="text-sm font-bold text-slate-300">/ {mine.total}명</span>
              </>
            ) : (
              <span className="text-base text-slate-300">{cur.online ? '아직 온라인 배틀 기록이 없어요' : '이 대회 순위 기록이 없어요'}</span>
            )}
          </p>
          {mine?.rank && mine.rank > SHOW && <p className="text-xs text-slate-300">20위 밖은 아래 목록엔 없지만 이게 진짜 내 순위예요!</p>}
          <button
            onClick={() => {
              setMe(null);
              setNum('');
              setPin('');
              try {
                sessionStorage.removeItem(ME_KEY);
              } catch {
                // 괜찮다
              }
            }}
            className="mt-1 text-xs font-bold text-slate-400 underline underline-offset-2"
          >
            다른 친구 순위 확인
          </button>
        </section>
      )}

      {/* 🏆 TOP 20 */}
      <section className="flex flex-col gap-2">
        <p className="text-center text-lg font-black">🏆 TOP 20</p>
        {error ? (
          <p className="text-center text-rose-300 py-6">{error}</p>
        ) : !top ? (
          <p className="text-center text-slate-400 py-6">순위 불러오는 중...</p>
        ) : top.length === 0 ? (
          <p className="text-center text-slate-400 py-6">{cur.online ? '아직 온라인 배틀 기록이 없어요. 첫 1등의 주인공이 되어 보세요!' : '이 대회 순위 기록이 없어요.'}</p>
        ) : (
          top.map((r, i) => {
            const isMe = me?.id === r.player_id;
            if (i < 3)
              return (
                <div
                  key={r.player_id}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-3 ${r.rank === 1 ? 'border-amber-300 bg-amber-400/15' : r.rank === 2 ? 'border-slate-300 bg-slate-300/10' : 'border-orange-400 bg-orange-400/10'} ${isMe ? 'ring-4 ring-emerald-400' : ''}`}
                >
                  <span className="w-11 text-center shrink-0 text-3xl">{MEDALS[r.rank - 1] ?? r.rank}</span>
                  <div className="min-w-0 flex-1">
                    <p className="card-font-title text-[1.3rem] font-black leading-tight [overflow-wrap:anywhere]">
                      {r.nickname} {isMe && <span className="text-emerald-300 text-base">← 나!</span>}
                    </p>
                    <p className="text-xs text-slate-300 [overflow-wrap:anywhere]">
                      {r.kid ? `👦 ${r.kid} · ` : ''}LV.{r.level}
                      {r.species ? ` · ${r.species}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-base font-black text-emerald-300">{Math.round(r.score)}점</span>
                </div>
              );
            return (
              <div key={r.player_id} className={`flex items-center gap-2.5 rounded-xl bg-slate-800 px-3 py-2.5 ${isMe ? 'ring-4 ring-emerald-400' : ''}`}>
                <span className="w-8 text-center shrink-0 text-base font-black text-amber-300">{r.rank}</span>
                <span className="flex-1 min-w-0 text-[0.95rem] font-bold leading-tight [overflow-wrap:anywhere]">
                  {r.nickname}
                  {r.kid && <span className="ml-1.5 text-xs font-normal text-slate-400">👦 {r.kid}</span>}
                  {isMe && <span className="ml-1 text-emerald-300 text-sm">← 나!</span>}
                </span>
                <span className="text-xs text-slate-400 shrink-0">LV.{r.level}</span>
                <span className="w-14 text-right text-sm font-black text-emerald-300 shrink-0">{Math.round(r.score)}점</span>
              </div>
            );
          })
        )}
        {top && top.length >= SHOW && <p className="text-center text-xs text-slate-500 pt-1">20위까지 보여드려요. 내 순위는 위에서 QR 로 확인해 주세요!</p>}
      </section>

      <Link href="/results" className="mt-2 text-center rounded-2xl bg-slate-800 border border-slate-600 py-3 font-black">
        ← 다른 대회 순위 보기
      </Link>
      {scanner}
    </main>
  );
}

export default function ResultsPage() {
  return (
    <Suspense fallback={null}>
      <ResultsInner />
    </Suspense>
  );
}

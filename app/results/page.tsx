'use client';

// 🏆 G7BB 대회 결과 — 참가자들에게 링크로 보내는 화면 (12/13 Jin)
// "첫 대전 대회부터 각 대회 20위까지 · 지역 버튼 · 내 QR 을 찍으면 내 순위(20위 밖이어도) · 각 대회 선물 링크"
// - 주소: /results (대회 고르기 ?ev=busan, 내 순위 바로 ?t=A-014&k=1234 — 종이 QR 의 비밀번호가 맞아야 보여줌)
// - 순위 기준·데이터는 lib/event-results.ts. 그림은 안 받는다(글자만, 가볍게). 음악·자동 로그아웃 없음.

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { KAKAO_CHANNEL_URL } from '@/lib/site';
import { displayTicket, normalizeTicket, skipsPin } from '@/lib/ticket';
import { verifyTicketPin } from '@/lib/ticket-pin-client';
import { loadKidNames } from '@/lib/kid-names';
import { PRIZE_LINKS, RESULT_EVENTS, RankedEntry, loadEventRanking } from '@/lib/event-results';
import { BrandMark } from '@/app/brand-logo';
import QrScanner from '@/app/start/qr-scanner';

const SHOW = 20;
const MEDALS = ['🥇', '🥈', '🥉'];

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
  const firstKey = RESULT_EVENTS.find((x) => x.key === params.get('ev'))?.key ?? RESULT_EVENTS[RESULT_EVENTS.length - 1].key;
  const [tab, setTab] = useState(firstKey);
  /** 대회별 전체 순위 (한 번 받으면 기억) */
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

  async function ensure(key: string): Promise<RankedEntry[]> {
    if (ranked[key]) return ranked[key];
    const item = RESULT_EVENTS.find((x) => x.key === key)!;
    const list = await loadEventRanking(item.ev);
    setRanked((r) => ({ ...r, [key]: list }));
    return list;
  }

  // 고른 대회: 순위 + 20위까지 곤충 이름·아이 닉네임
  useEffect(() => {
    let alive = true;
    setError('');
    (async () => {
      try {
        const list = await ensure(tab);
        if (tops[tab]) return;
        const top = list.slice(0, SHOW);
        const [{ data: insects }, kids] = await Promise.all([
          top.length ? supabase.from('insects').select('id, nickname, species, level').in('id', top.map((r) => r.insect_id)) : Promise.resolve({ data: [] as any[] }),
          loadKidNames(top.map((r) => r.player_id)),
        ]);
        const info = new Map((insects || []).map((r: any) => [r.id, r]));
        if (!alive) return;
        setTops((t) => ({
          ...t,
          [tab]: top.map((r) => {
            const ins: any = info.get(r.insect_id) || {};
            return { ...r, nickname: ins.nickname || '이름없음', species: ins.species || '', level: ins.level ?? 1, kid: kids.get(r.player_id) || '' };
          }),
        }));
      } catch {
        if (alive) setError('순위를 못 불러왔어. 잠깐 뒤에 다시 열어줘!');
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // 내가 들어오면 모든 대회 순위를 받아 내 등수를 찾는다
  useEffect(() => {
    if (!me) return;
    void Promise.all(RESULT_EVENTS.map((x) => ensure(x.key).catch(() => [] as RankedEntry[]))).then((lists) => {
      // 내 기록이 있는 가장 최근 대회를 먼저 보여준다
      const lastIdx = lists.map((l, i) => (l.some((r) => r.player_id === me.id) ? i : -1)).filter((i) => i >= 0).pop();
      if (lastIdx !== undefined) setTab(RESULT_EVENTS[lastIdx].key);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);

  async function login(rawT: string, k: string | null, fromQr: boolean) {
    const ticket = normalizeTicket(rawT);
    setMeMsg('');
    if (!ticket) {
      setMeMsg(fromQr ? '우리 종이 QR 이 아닌 것 같아.' : '번호를 다시 확인해줘.');
      return;
    }
    setChecking(true);
    try {
      if (!skipsPin(ticket)) {
        if (!k || !(await verifyTicketPin(ticket, k))) {
          setMeMsg(fromQr ? 'QR 을 다시 찍어줘!' : '비밀번호가 달라! 종이 번호 아래 🔐 4자리를 확인해줘.');
          return;
        }
      }
      const { data } = await supabase.from('players').select('id, display_name').eq('ticket_code', ticket).maybeSingle();
      if (!data) {
        setMeMsg('이 번호로 참여한 기록이 없어.');
        return;
      }
      setMe({ id: (data as any).id, ticket, kid: (data as any).display_name || '' });
      setManual(false);
    } catch {
      setMeMsg('확인하지 못했어. 잠깐 뒤에 다시 해줘!');
    } finally {
      setChecking(false);
    }
  }

  // 주소에 번호가 들어 있으면 (종이 QR 링크를 그대로 붙인 경우)
  useEffect(() => {
    const t = params.get('t');
    if (t) void login(t, params.get('k'), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cur = RESULT_EVENTS.find((x) => x.key === tab)!;
  const list = ranked[tab];
  const top = tops[tab];
  const myRows = me
    ? RESULT_EVENTS.map((x) => {
        const l = ranked[x.key];
        const hit = l?.find((r) => r.player_id === me.id);
        return { x, loaded: !!l, rank: hit?.rank ?? null, total: l?.length ?? 0 };
      })
    : [];
  const prizeUrl = PRIZE_LINKS[tab] || '';

  return (
    <main className="min-h-[100dvh] px-4 py-4 max-w-xl mx-auto flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <header className="rounded-3xl p-[3px] bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 shadow-[0_0_24px_rgba(251,191,36,0.4)]">
        <div className="rounded-[1.35rem] bg-slate-950 px-3 py-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <BrandMark size={40} className="shrink-0" />
            <p className="text-[1.5rem] leading-tight font-black">
              🏆 <span className="text-amber-300">G7BB 대회 결과</span>
            </p>
          </div>
          <p className="mt-1 text-xs font-bold text-slate-300">대회마다 TOP 20 · 내 QR 을 찍으면 내 순위도 볼 수 있어!</p>
        </div>
      </header>

      {/* 🔎 내 순위 */}
      {!me ? (
        <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3 text-center">
          <p className="text-base font-black text-emerald-200">🔎 내 순위 보기</p>
          <p className="text-xs text-slate-300">그림 그린 종이(또는 내 카드)의 QR 을 찍어줘. 20위 밖이어도 내 순위가 나와!</p>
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
        <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3">
          <p className="text-center text-sm font-bold text-emerald-200">
            {me.kid ? `👦 ${me.kid}` : ''} ({displayTicket(me.ticket)}번)의 대회 순위
          </p>
          <div className="mt-2 flex flex-col gap-1.5">
            {myRows.filter((r) => r.rank || !r.loaded).length === 0 && <p className="text-center text-sm text-slate-300">랭킹 도전 기록이 없어 😢</p>}
            {myRows
              .filter((r) => r.rank || !r.loaded)
              .map((r) => (
                <button
                  key={r.x.key}
                  onClick={() => setTab(r.x.key)}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-left ${tab === r.x.key ? 'bg-emerald-400/25 ring-2 ring-emerald-300' : 'bg-slate-900/70'}`}
                >
                  <span className="font-black">
                    {r.x.emoji} {r.x.label} 대회
                  </span>
                  <span className="text-xl font-black text-white">
                    {!r.loaded ? (
                      <span className="text-sm text-slate-400">불러오는 중…</span>
                    ) : (
                      <>
                        {r.rank! <= 3 ? MEDALS[r.rank! - 1] : '🎉'} {r.rank}위 <span className="text-xs font-bold text-slate-300">/ {r.total}명</span>
                      </>
                    )}
                  </span>
                </button>
              ))}
          </div>
          {myRows.some((r) => r.rank && r.rank > SHOW) && (
            <p className="mt-1.5 text-center text-xs text-slate-300">20위 밖은 아래 목록엔 안 나오지만, 위 순위가 내 진짜 순위야!</p>
          )}
          <button
            onClick={() => {
              setMe(null);
              setNum('');
              setPin('');
            }}
            className="mt-2 w-full text-xs font-bold text-slate-400 underline underline-offset-2"
          >
            다른 친구 순위 보기
          </button>
        </section>
      )}

      {/* 🗺️ 대회(지역) 버튼 */}
      <nav className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${RESULT_EVENTS.length}, minmax(0, 1fr))` }}>
        {RESULT_EVENTS.map((x) => (
          <button
            key={x.key}
            onClick={() => setTab(x.key)}
            className={`rounded-2xl border-2 py-2 font-black leading-tight ${tab === x.key ? 'border-amber-300 bg-amber-400 text-slate-900' : 'border-slate-600 bg-slate-800 text-slate-200'}`}
          >
            <span className="block text-xl">{x.emoji}</span>
            <span className="text-sm">{x.label}</span>
          </button>
        ))}
      </nav>

      <section className="rounded-2xl border border-amber-300/40 bg-slate-900/70 px-3 py-3">
        <p className="text-center text-lg font-black text-amber-300">
          {cur.emoji} {cur.ev.name}
        </p>
        <p className="text-center text-xs text-slate-400">최종 순위 TOP 20{list ? ` · 참가 ${list.length}명` : ''}</p>

        {/* 🎁 선물 안내 */}
        <a
          href={prizeUrl || KAKAO_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-[#FEE500] border-2 border-slate-900 py-2 text-[0.95rem] font-black text-[#191919] active:scale-95 transition"
        >
          🎁 {cur.label} 대회 순위별 선물 보기
        </a>
        {!prizeUrl && <p className="mt-1 text-center text-[0.7rem] text-slate-400">카카오톡 채널에서 선물 안내를 확인해줘!</p>}

        <div className="mt-3 flex flex-col gap-2">
          {error ? (
            <p className="text-center text-rose-300 py-6">{error}</p>
          ) : !top ? (
            <p className="text-center text-slate-400 py-6">순위 불러오는 중...</p>
          ) : top.length === 0 ? (
            <p className="text-center text-slate-400 py-6">이 대회 랭킹 기록이 없어.</p>
          ) : (
            top.map((r, i) => {
              const mine = me?.id === r.player_id;
              if (i < 3)
                return (
                  <div
                    key={r.player_id}
                    className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-3 ${r.rank === 1 ? 'border-amber-300 bg-amber-400/15' : r.rank === 2 ? 'border-slate-300 bg-slate-300/10' : 'border-orange-400 bg-orange-400/10'} ${mine ? 'ring-4 ring-emerald-400' : ''}`}
                  >
                    <span className="w-11 text-center shrink-0 text-3xl">{MEDALS[r.rank - 1] ?? r.rank}</span>
                    <div className="min-w-0 flex-1">
                      <p className="card-font-title text-[1.3rem] font-black leading-tight [overflow-wrap:anywhere]">
                        {r.nickname} {mine && <span className="text-emerald-300 text-base">← 나!</span>}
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
                <div key={r.player_id} className={`flex items-center gap-2.5 rounded-xl bg-slate-800 px-3 py-2.5 ${mine ? 'ring-4 ring-emerald-400' : ''}`}>
                  <span className="w-8 text-center shrink-0 text-base font-black text-amber-300">{r.rank}</span>
                  <span className="flex-1 min-w-0 text-[0.95rem] font-bold leading-tight [overflow-wrap:anywhere]">
                    {r.nickname}
                    {r.kid && <span className="ml-1.5 text-xs font-normal text-slate-400">👦 {r.kid}</span>}
                    {mine && <span className="ml-1 text-emerald-300 text-sm">← 나!</span>}
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">LV.{r.level}</span>
                  <span className="w-14 text-right text-sm font-black text-emerald-300 shrink-0">{Math.round(r.score)}점</span>
                </div>
              );
            })
          )}
          {top && top.length >= SHOW && <p className="text-center text-xs text-slate-500 pt-1">20위까지만 보여줘. 내 순위는 위에서 QR 을 찍으면 나와!</p>}
        </div>
      </section>

      <a href={KAKAO_CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="text-center text-xs font-bold text-slate-400 underline underline-offset-2 pb-4">
        💬 궁금한 건 카카오톡 채널로 물어봐줘
      </a>

      {scan && (
        <QrScanner
          onClose={() => setScan(false)}
          onTicket={(t, k) => {
            setScan(false);
            void login(t, k, true);
          }}
        />
      )}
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

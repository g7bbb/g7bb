'use client';

// 🏠 집에서 게임하기 (12/14 Jin) — /results 첫 화면 "집에서 게임 접속하기" 버튼으로 온다.
// 만원에 10게임 · 계좌(복사) · "곤충 캐릭터 이름으로 입금 후 QR 찍어주세요" → 📷 내 QR →
//   ① 이미 집에서 게임이 남아 있으면 바로 게임으로
//   ② 아니면 "⏳ 입금 확인 중" (직원 화면 /admin/home-game 에 카드가 뜨고 띵) → 직원이 확인하면 저절로 게임으로
// 게임은 /start?t=…&k=…&go=1 (다시 온 화면 → 레벨업 접속). 껐다 켜도 이 화면에서 QR 만 다시 찍으면 이어서.

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { Player } from '@/lib/types';
import { KAKAO_CHANNEL_URL } from '@/lib/site';
import { displayTicket, normalizeTicket, skipsPin } from '@/lib/ticket';
import { rememberTicketPin, verifyTicketPin } from '@/lib/ticket-pin-client';
import { findPlayerByTicket, rememberPlayer } from '@/lib/session';
import { HOME_GAMES, homeReady, isPending, requestHomePlay } from '@/lib/game-state';
import { CHAMPION_DATE, CHAMPION_TIME } from '@/lib/event-results';
import { HOME_BANK, HOME_PRICE, homeBankCopyText, homeBankReady, markHomeDevice } from '@/lib/home-play';
import { BrandMark } from '@/app/brand-logo';
import QrScanner from '@/app/start/qr-scanner';
import ChampionPrizeButton from '@/app/champion-prizes/button';

const WAIT_KEY = 'g7bb-home-wait';
const POLL_MS = 5000;

interface Waiting {
  id: string;
  ticket: string;
  pin: string;
}

function HomeGameInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [scan, setScan] = useState(false);
  const [manual, setManual] = useState(false);
  const [num, setNum] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wait, setWait] = useState<Waiting | null>(null);
  const [who, setWho] = useState<{ insect: string; kid: string } | null>(null);
  const autoTried = useRef(false);

  // 기다리던 중에 화면을 껐다 켜도 이어서 기다린다
  useEffect(() => {
    try {
      const raw = localStorage.getItem(WAIT_KEY);
      if (raw) setWait(JSON.parse(raw));
    } catch {
      /* 없으면 처음부터 */
    }
  }, []);

  function go(p: Player, ticket: string, k: string) {
    try {
      localStorage.removeItem(WAIT_KEY);
    } catch {
      /* 무시 */
    }
    rememberPlayer(p.id);
    markHomeDevice(p.id);
    if (k) rememberTicketPin(ticket, k);
    const q = new URLSearchParams({ t: ticket, go: '1' });
    if (k) q.set('k', k);
    router.push(`/start?${q.toString()}`);
  }

  async function loadWho(p: Player) {
    const { data } = await supabase
      .from('insects')
      .select('nickname')
      .eq('player_id', p.id)
      .order('created_at', { ascending: false })
      .limit(1);
    setWho({ insect: (data?.[0] as any)?.nickname || p.display_name || '', kid: p.display_name || '' });
  }

  async function enter(raw: string, k: string | null, fromQr: boolean) {
    setMsg('');
    const ticket = normalizeTicket(raw);
    if (!ticket) {
      setMsg('번호를 다시 확인해 주세요.');
      return;
    }
    setBusy(true);
    try {
      if (!skipsPin(ticket) && (!k || !(await verifyTicketPin(ticket, k)))) {
        setMsg(fromQr ? 'QR 을 다시 찍어 주세요.' : '비밀번호가 달라요. 종이 번호 아래 🔐 4자리를 확인해 주세요.');
        return;
      }
      const p = await findPlayerByTicket(ticket);
      if (!p || isPending(p)) {
        setMsg('아직 이 번호로 만든 곤충이 없어요. 카카오톡 채널로 문의해 주세요.');
        return;
      }
      if (homeReady(p)) {
        go(p, ticket, k ?? '');
        return;
      }
      await requestHomePlay(p.id);
      const w = { id: p.id, ticket, pin: k ?? '' };
      try {
        localStorage.setItem(WAIT_KEY, JSON.stringify(w));
      } catch {
        /* 무시 */
      }
      setWait(w);
      void loadWho(p);
    } catch (e) {
      console.error('[home-game]', e);
      setMsg('잠깐 연결이 안 됐어요. 다시 한 번 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  }

  // 링크에 ?t=…&k=… 가 있으면 바로
  useEffect(() => {
    const t = params.get('t');
    if (!t || autoTried.current || wait) return;
    autoTried.current = true;
    void enter(t, params.get('k'), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, wait]);

  // ⏳ 기다리는 동안 5초마다 확인 → 직원이 확인하면 저절로 게임으로
  useEffect(() => {
    if (!wait) return;
    let stop = false;
    const check = async () => {
      const { data } = await supabase.from('players').select('*').eq('id', wait.id).maybeSingle();
      if (stop || !data) return;
      const p = data as Player;
      if (!who) void loadWho(p);
      if (homeReady(p)) go(p, wait.ticket, wait.pin);
      // 직원이 목록에서 지웠으면(입금 확인 안 됨) 다시 요청할 수 있게 안내
      else if (!(p.survey as any)?.game?.homePending) {
        setMsg('입금 확인이 아직 안 됐어요. 카카오톡 채널로 문의해 주세요.');
      }
    };
    void check();
    const id = window.setInterval(check, POLL_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wait]);

  function cancelWait() {
    try {
      localStorage.removeItem(WAIT_KEY);
    } catch {
      /* 무시 */
    }
    setWait(null);
    setWho(null);
    setMsg('');
  }

  async function copyBank() {
    const text = homeBankCopyText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // 옛 브라우저·카톡 안 브라우저
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* 무시 */
      }
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (wait) {
    return (
      <main className="min-h-[100dvh] px-4 py-6 max-w-xl mx-auto flex flex-col items-center gap-4 text-center" style={{ wordBreak: 'keep-all' }}>
        <BrandMark size={56} />
        <p className="text-5xl animate-pulse">⏳</p>
        <h1 className="text-2xl font-black text-amber-300 leading-tight">입금 확인 중이야!</h1>
        {who && (
          <p className="rounded-2xl border-2 border-amber-300/60 bg-slate-900 px-4 py-3 text-lg font-black">
            🐞 {who.insect}
            <span className="block text-sm font-bold text-slate-400">
              👦 {who.kid} · {displayTicket(wait.ticket)}번
            </span>
          </p>
        )}
        <p className="text-base text-slate-200 leading-relaxed">
          선생님이 입금을 확인하면
          <br />
          <b className="text-emerald-300">저절로 게임이 시작돼!</b>
          <br />
          이 화면을 켜 두고 조금만 기다려 줘 🙏
        </p>
        <p className="text-xs text-slate-400">입금자 이름은 곤충 캐릭터 이름으로 해 주세요.</p>
        {msg && <p className="text-sm font-bold text-rose-300">{msg}</p>}
        <a
          href={KAKAO_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full rounded-2xl bg-[#FEE500] border-2 border-slate-900 py-2.5 text-base font-black text-[#191919]"
        >
          💬 오래 걸리면 카카오톡 채널로 문의
        </a>
        <button onClick={cancelWait} className="text-sm text-slate-400 underline underline-offset-2">
          다른 번호로 다시 찍기
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] px-4 py-4 max-w-xl mx-auto flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <Link href="/results" className="self-start rounded-full bg-slate-800 border border-slate-600 px-3 py-1 text-sm font-bold">
        ← 대회 순위 안내
      </Link>
      <header className="rounded-2xl border-2 border-emerald-300/70 bg-slate-900 px-3 py-4 text-center">
        <p className="text-4xl">🏠</p>
        <h1 className="text-2xl font-black text-emerald-300 leading-tight">집에서 게임하기</h1>
        <p className="mt-2 text-3xl font-black text-yellow-300">💰 {HOME_PRICE}</p>
      </header>

      {/* 🏆 왕중왕전 안내 — 머리 칸 바로 아래(계좌 위), 폰(360~414px)에서 잘 보이게 크게 (12/15 Jin).
          줄은 일부러 나눠 둠: 360px 폭에서도 단어 중간에 안 끊기게. */}
      <section className="rounded-2xl border-2 border-amber-300/70 bg-slate-900 px-3 py-4 text-center leading-snug text-slate-100">
        <p className="text-lg font-bold">
          🎓 퀴즈를 많이 풀고,
          <br />
          ⚔️ 게임을 해서 레벨업을 많이 해두면
        </p>
        <p className="mt-2 text-2xl font-black text-amber-300">
          연말 왕중왕전에
          <br />
          레벨이 유지돼!
        </p>
        <p className="mt-2 rounded-xl bg-amber-300/15 px-2 py-2 text-xl font-black text-white">
          📅 {CHAMPION_DATE} 이틀 동안
          <br />
          왕중왕전 토너먼트가
          <br />
          매일 {CHAMPION_TIME}에 있어!
        </p>
        <p className="mt-2 text-3xl font-black text-yellow-300">우승하자!!! 🏆</p>
        <ChampionPrizeButton from="home" />
        <p className="mt-2 text-base text-slate-300">
          언제든 껐다 켜도 다시 할 수 있어
          <br />({HOME_GAMES}게임 다 할 때까지)
        </p>
      </section>

      <section className="rounded-2xl border-2 border-yellow-300 bg-yellow-300/10 px-4 py-3 text-center">
        <p className="text-base font-black text-yellow-100">곤충 캐릭터 이름으로 입금하고</p>
        {homeBankReady() ? (
          <>
            {HOME_BANK.bank && <p className="mt-2 text-lg font-black text-white">{HOME_BANK.bank}</p>}
            <p className="mt-1 text-2xl font-black tracking-wide text-white">{HOME_BANK.number}</p>
            {HOME_BANK.holder && <p className="text-sm text-slate-300">예금주 {HOME_BANK.holder}</p>}
            <button
              onClick={() => void copyBank()}
              className="mt-2 w-full rounded-xl bg-yellow-300 py-2.5 text-base font-black text-slate-900 active:scale-95 transition"
            >
              {copied ? '✅ 복사했어요!' : '📋 계좌번호 복사'}
            </button>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-200">계좌는 카카오톡 채널에서 안내해 드려요.</p>
        )}
        <p className="mt-2 text-sm font-bold text-yellow-100">(곤충 캐릭터 이름으로 입금 후, QR 찍어주세요)</p>
      </section>

      <section className="rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-4 py-3 text-center">
        <p className="text-base font-black text-emerald-100">내 QR 을 찍으면 게임 접속!</p>
        <button
          onClick={() => setScan(true)}
          disabled={busy}
          className="mt-2 w-full rounded-2xl bg-emerald-400 py-3.5 text-xl font-black text-slate-900 active:scale-95 transition disabled:opacity-50"
        >
          {busy ? '확인 중…' : '📷 내 QR 찍기'}
        </button>
        {!manual ? (
          <button onClick={() => setManual(true)} className="mt-2 text-xs text-emerald-200 underline underline-offset-2">
            QR 이 안 찍혀요 (번호 + 비밀번호로)
          </button>
        ) : (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void enter(num, pin, false);
            }}
          >
            <input value={num} onChange={(e) => setNum(e.target.value)} inputMode="numeric" placeholder="번호" className="w-0 flex-1 rounded-xl bg-slate-900 border border-slate-600 px-3 py-2 text-base" />
            <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="🔐 4자리" className="w-0 flex-1 rounded-xl bg-slate-900 border border-slate-600 px-3 py-2 text-base" />
            <button type="submit" disabled={busy} className="rounded-xl bg-emerald-400 px-3 text-base font-black text-slate-900 disabled:opacity-50">
              확인
            </button>
          </form>
        )}
        {msg && <p className="mt-2 text-sm font-bold text-rose-300">{msg}</p>}
      </section>


      <a href={KAKAO_CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="text-center text-xs font-bold text-slate-400 underline underline-offset-2 py-2">
        궁금한 점은 카카오톡 채널로 물어봐 주세요
      </a>

      {scan && (
        <QrScanner
          onClose={() => setScan(false)}
          onTicket={(t, k) => {
            setScan(false);
            void enter(t, k, true);
          }}
        />
      )}
    </main>
  );
}

export default function HomeGamePage() {
  return (
    <Suspense fallback={null}>
      <HomeGameInner />
    </Suspense>
  );
}


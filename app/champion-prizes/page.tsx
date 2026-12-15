// 👑 26년 왕중왕 상품 (12/15 Jin) — /results 왕중왕전 안내 · /home-game 왕중왕전 칸의 "왕중왕전 대박 상품!" 버튼으로 온다.
// 폰(360~414px) 먼저. 글자만(그림 없음). 문구는 lib/event-results.ts CHAMPION_PRIZES.
import Link from 'next/link';
import { BrandMark } from '@/app/brand-logo';
import { KAKAO_CHANNEL_URL } from '@/lib/site';
import { CHAMPION_DATE, CHAMPION_PRIZES, CHAMPION_PRIZE_COMMON, CHAMPION_PRIZE_REST, CHAMPION_PRIZE_TITLE, CHAMPION_TIME } from '@/lib/event-results';

// 문구의 **굵게** 부분 = 노랗고 굵고 조금 크게. 나머지는 조금 가늘고 흐리게 — 폰에서 상품 이름·횟수가 먼저 눈에 들어오게 (12/15 Jin).
function Highlight({ text, tone = 'text-yellow-300' }: { text: string; tone?: string }) {
  return (
    <>
      {text.split('**').map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className={`font-black text-[1.12em] ${tone} [text-shadow:0_0_10px_rgba(250,204,21,0.35)]`}>
            {part}
          </strong>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

const TOP_STYLE = [
  'border-yellow-300 bg-gradient-to-r from-yellow-400/30 to-amber-500/20 shadow-[0_0_18px_rgba(250,204,21,0.45)]',
  'border-slate-200 bg-gradient-to-r from-slate-200/25 to-slate-400/15 shadow-[0_0_14px_rgba(226,232,240,0.3)]',
  'border-orange-400 bg-gradient-to-r from-orange-400/25 to-amber-700/15 shadow-[0_0_14px_rgba(251,146,60,0.3)]',
];

export default function ChampionPrizesPage({ searchParams }: { searchParams: { from?: string } }) {
  const back = searchParams?.from === 'home' ? { href: '/home-game', label: '← 집에서 게임하기' } : { href: '/results', label: '← 대회 순위 안내' };
  return (
    <main className="min-h-[100dvh] px-4 py-4 max-w-xl mx-auto flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <Link href={back.href} className="self-start text-sm font-bold text-slate-300 underline underline-offset-2">
        {back.label}
      </Link>

      <header className="rounded-3xl p-[3px] bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 shadow-[0_0_24px_rgba(251,191,36,0.45)]">
        <div className="rounded-[1.35rem] bg-slate-950 px-3 py-4 text-center">
          <div className="flex items-center justify-center gap-2">
            <BrandMark size={40} className="shrink-0" />
            <h1 className="text-[1.75rem] leading-tight font-black">
              👑 <span className="text-amber-300">{CHAMPION_PRIZE_TITLE}</span>
            </h1>
          </div>
          <p className="mt-1 text-sm font-bold text-slate-300">{CHAMPION_DATE} · 매일 {CHAMPION_TIME} 왕중왕전 토너먼트</p>
        </div>
      </header>

      <p className="rounded-2xl border-2 border-dashed border-amber-300/70 bg-amber-300/10 px-3 py-2.5 text-center text-[0.95rem] font-semibold leading-snug text-amber-100/90">
        🎁 <Highlight text={CHAMPION_PRIZE_COMMON} />
      </p>

      <ol className="flex flex-col gap-2">
        {CHAMPION_PRIZES.map((p, i) => {
          const top = i < 3;
          return (
            <li
              key={p.rank}
              className={`flex items-center gap-3 rounded-2xl border-2 px-3 ${top ? `py-3.5 ${TOP_STYLE[i]}` : 'py-2.5 border-slate-700 bg-slate-900'}`}
            >
              <div className={`shrink-0 flex flex-col items-center ${top ? 'w-14' : 'w-12'}`}>
                <span className={top ? 'text-4xl leading-none' : 'text-2xl leading-none'}>{p.emoji}</span>
                <span className={`mt-1 font-black ${top ? 'text-lg text-yellow-200' : 'text-base text-slate-200'}`}>{p.rank}</span>
              </div>
              <p className={`font-semibold leading-snug ${top ? 'text-[1.08rem] text-white' : 'text-[0.98rem] text-slate-300'}`}>
                <Highlight text={p.text} />
              </p>
            </li>
          );
        })}
      </ol>

      <div className="flex items-center gap-3 rounded-2xl border-2 border-emerald-400 bg-emerald-400/10 px-3 py-3">
        <div className="shrink-0 flex w-16 flex-col items-center">
          <span className="text-2xl leading-none">{CHAMPION_PRIZE_REST.emoji}</span>
          <span className="mt-1 text-sm font-black text-emerald-200">{CHAMPION_PRIZE_REST.rank}</span>
        </div>
        <p className="text-[0.98rem] font-semibold leading-snug text-emerald-50/90">
          <Highlight text={CHAMPION_PRIZE_REST.text} tone="text-emerald-200" />
        </p>
      </div>

      <a
        href={KAKAO_CHANNEL_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 flex items-center justify-center gap-1.5 rounded-2xl bg-[#FEE500] border-2 border-slate-900 py-2.5 text-base font-black text-[#191919] active:scale-95 transition"
      >
        💬 카카오톡 채널 추가하기
      </a>
    </main>
  );
}

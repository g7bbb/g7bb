// 👑 "왕중왕전 대박 상품!" 버튼 (12/15 Jin) — /results 왕중왕전 안내 · /home-game 왕중왕전 칸에 붙는다.
// 그 밑 "왕중왕전 궁금해?" = 카카오톡 채널 왕중왕전 설명 글(CHAMPION_INFO_URL, 새 창). 주소가 비어 있으면 안 보임.
import Link from 'next/link';
import { CHAMPION_INFO_URL } from '@/lib/event-results';

export default function ChampionPrizeButton({ from }: { from: 'results' | 'home' }) {
  return (
    <>
    <Link
      href={from === 'home' ? '/champion-prizes?from=home' : '/champion-prizes'}
      className="btn-sparkle relative mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-yellow-100 py-3 text-xl font-black text-slate-900 shadow-[0_0_18px_rgba(250,204,21,0.5)] active:scale-95 transition"
    >
      👑 왕중왕전 대박 상품!
    </Link>
    {CHAMPION_INFO_URL && (
      <a
        href={CHAMPION_INFO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#FEE500] border-2 border-slate-900 py-2.5 text-lg font-black text-[#191919] active:scale-95 transition"
      >
        🤔 왕중왕전 궁금해?
      </a>
    )}
    </>
  );
}

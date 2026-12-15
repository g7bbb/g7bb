// 👑 "왕중왕전 대박 상품!" 버튼 (12/15 Jin) — /results 왕중왕전 안내 · /home-game 왕중왕전 칸에 붙는다.
import Link from 'next/link';

export default function ChampionPrizeButton({ from }: { from: 'results' | 'home' }) {
  return (
    <Link
      href={from === 'home' ? '/champion-prizes?from=home' : '/champion-prizes'}
      className="btn-sparkle relative mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-yellow-100 py-3 text-xl font-black text-slate-900 shadow-[0_0_18px_rgba(250,204,21,0.5)] active:scale-95 transition"
    >
      👑 왕중왕전 대박 상품!
    </Link>
  );
}

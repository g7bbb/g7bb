'use client';

// 🎁 로라바운스 순위 선물 칸 (12/30 Jin "로라바운스에서 만든 카드 QR 을 찍으면 그 밑에 상품이 나오게 · 선물은 아직 안 정했거든")
// 로라바운스 번호 아이만 보인다 (번호 범위 = 직원 메뉴 🛝, lib/venue.ts). 문구·선물 목록은 lib/venue.ts LORA_PRIZE_* 한 곳.
import Link from 'next/link';
import { LORA, LORA_PRIZES, LORA_PRIZE_LINE } from '@/lib/venue';
import { useVenueOfTicket } from '@/lib/use-venue';

export default function LoraPrizeBox({ ticket }: { ticket: string | null | undefined }) {
  const venue = useVenueOfTicket(ticket);
  if (venue !== 'lora') return null;
  return (
    <section
      className="rounded-2xl border-2 border-pink-300/70 bg-slate-900 px-4 py-4 text-center"
      style={{ wordBreak: 'keep-all' }}
    >
      <p className="text-sm font-bold text-pink-300">
        {LORA.emoji} {LORA.name} 순위 선물
      </p>
      <p className="mt-1 text-lg font-black leading-snug text-amber-200">📅 {LORA_PRIZE_LINE}</p>
      {LORA_PRIZES.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1.5 text-left">
          {LORA_PRIZES.map((p) => (
            <li key={p.rank} className="rounded-xl bg-slate-800 px-3 py-2 text-[0.95rem] leading-snug">
              <b className="text-amber-300">{p.rank}</b> {p.text}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 rounded-xl border-2 border-dashed border-amber-300/60 bg-amber-300/10 px-3 py-4">
          <p className="text-2xl font-black text-amber-300">🎁 선물 곧 공개!</p>
        </div>
      )}
      <Link href="/ranking" className="mt-3 inline-block rounded-full bg-pink-400 px-4 py-2 text-sm font-black text-slate-900">
        🏆 {LORA.short} 순위 보기
      </Link>
    </section>
  );
}

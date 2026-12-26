'use client';

// 🎁 "곤충과 찍은 사진 액자 + 곤충 카드를 선물로 드려요!" — 순위판 중간에 약 5.5초 (lib/promo-gift.ts)
// 가로 모니터는 한 줄에 4개, 세로 모니터는 2×2. 하나씩 톡톡 튀어나온다.

import { PROMO_MS, type PromoItem } from '@/lib/promo-gift';

const CARD_FRAME = 'linear-gradient(145deg, #fff7c2, #d4a017 30%, #fde68a 52%, #b45309 78%, #fef3c7)';

export default function PromoGift({ items }: { items: PromoItem[] }) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden pointer-events-none"
      style={{ wordBreak: 'keep-all', background: 'radial-gradient(circle at 50% 45%, #3b2a06 0%, #0b0f1e 70%)', animation: `promo-fade ${PROMO_MS}ms ease-in-out both` }}
    >
      <div className="bonus-rays" style={{ opacity: 0.6 }} aria-hidden />
      <p className="relative text-center font-black leading-tight text-[min(6.4vw,6.6vh)]">
        🎁 <span className="bonus-title">선물로 드려요!</span>
      </p>
      <p className="relative mt-[0.8vh] px-[3vw] text-center font-black leading-snug text-white text-[min(5vw,4.8vh)] drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
        <span className="inline-block whitespace-nowrap">📸 내 곤충이랑 찍은 <span className="text-amber-300">사진 액자</span></span>{' '}
        <span className="inline-block whitespace-nowrap">+ 🃏 <span className="text-amber-300">곤충 카드</span></span>
      </p>
      <div className="promo-grid relative mt-[2.4vh]">
        {items.map((it, i) => (
          <div key={i} className="flex flex-col items-center" style={{ animation: `pop-in 0.5s ${0.25 + i * 0.18}s ease-out both` }}>
            {it.kind === 'frame' ? <FrameItem it={it} tilt={i % 2 ? 2 : -2} /> : <CardItem it={it} />}
            <p className="mt-[0.8vh] max-w-full truncate text-center font-black text-white text-[min(2.6vw,2.4vh)] drop-shadow-[0_0_8px_rgba(0,0,0,0.9)]">
              {it.kind === 'frame' ? '📸 ' : '🃏 '}
              {it.name}
            </p>
          </div>
        ))}
      </div>
      <p className="relative mt-[2vh] px-[3vw] text-center font-black leading-snug text-amber-100 text-[min(4.4vw,4.2vh)] drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">내 곤충이랑 사진 찍고 액자로 받아가! 👉</p>
    </div>
  );
}

/** 흰 종이 스탠딩 액자 (창 안에 엽서) */
function FrameItem({ it, tilt }: { it: PromoItem; tilt: number }) {
  return (
    <div
      className="promo-item rounded-[0.6vmin] bg-[#fbfaf6] shadow-[0_1.2vmin_3vmin_rgba(0,0,0,0.6)]"
      style={{ padding: '7% 8% 9%', transform: `rotate(${tilt}deg)` }}
    >
      <div className="relative h-full w-full overflow-hidden bg-slate-800 shadow-[inset_0_0_0.6vmin_rgba(0,0,0,0.35)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={it.src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      </div>
    </div>
  );
}

/** 금테 곤충 카드 (카드 그림에 이름·능력치가 이미 있어서 그대로, 카드 모양 1080:1720) */
function CardItem({ it }: { it: PromoItem }) {
  return (
    <div
      className="promo-item aura aura-gold holo-frame rounded-[1.4vmin] p-[0.8vmin]"
      style={{ background: CARD_FRAME, aspectRatio: '1080 / 1720', ['--aura-scale' as string]: 0.6 }}
    >
      <div className="relative h-full w-full overflow-hidden rounded-[1vmin] bg-slate-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={it.src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      </div>
    </div>
  );
}

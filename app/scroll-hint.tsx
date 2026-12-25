'use client';

// ⬇️ 화면 아래에 더 있다는 반짝 화살표 (12/25 Jin, 로라바운스)
// 폰·태블릿에서 아래로 내려야 버튼이 보이는데 모르고 멈춰 있는 사람이 많다 →
// 아래로 더 내려갈 수 있고 5초 동안 아무것도 안 만지면 오른쪽 아래에 반짝이는 ↓ + "아래로 내려봐!".
// 누르면 한 화면 아래로 부드럽게. 끝까지 내려가면 숨김. 퀴즈 창 같은 꽉 찬 창이 떠 있으면 안 보임.

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

const IDLE_MS = 5000;
const MIN_LEFT_PX = 24; // 아래로 이만큼만 남아도 띄움 (12/25: 120 이면 "만들러 가기" 버튼이 살짝 가려진 화면에서 안 떴다)
const OFF = ['/print', '/admin', '/live', '/final', '/attract', '/lora-promo', '/howto', '/staff-guide', '/qr', '/together', '/tournament', '/show', '/wall'];

export default function ScrollHint() {
  const pathname = usePathname() ?? '/';
  const off = OFF.some((p) => pathname.startsWith(p));
  const [show, setShow] = useState(false);
  const last = useRef(Date.now());

  useEffect(() => {
    if (off) {
      setShow(false);
      return;
    }
    last.current = Date.now();
    setShow(false);
    const poke = (e: Event) => {
      // 화살표 자체를 누를 때는 숨기지 않는다 (숨기면 버튼이 사라져서 눌러도 안 내려감)
      if (e.target instanceof Element && e.target.closest('.scroll-hint')) return;
      last.current = Date.now();
      setShow(false);
    };
    const events: (keyof WindowEventMap)[] = ['scroll', 'touchstart', 'pointerdown', 'keydown', 'wheel'];
    events.forEach((e) => window.addEventListener(e, poke, { passive: true }));
    const timer = window.setInterval(() => {
      const left = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      const overlay = document.querySelector('[data-quiz]');
      const idle = Date.now() - last.current >= IDLE_MS;
      setShow(idle && left > MIN_LEFT_PX && !overlay);
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, poke));
      window.clearInterval(timer);
    };
  }, [off, pathname]);

  if (off || !show) return null;

  return (
    <button
      type="button"
      aria-label="아래로 내리기"
      onClick={() => window.scrollBy({ top: Math.round(window.innerHeight * 0.8), behavior: 'smooth' })}
      className="scroll-hint fixed right-3 bottom-16 z-[60] flex flex-col items-center gap-1"
    >
      <span
        className="scroll-hint-dot flex h-12 w-12 items-center justify-center rounded-full text-2xl font-black shadow-xl"
        style={{ background: '#EF9F27', color: '#412402' }}
      >
        ↓
      </span>
      <span className="rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[0.7rem] font-bold whitespace-nowrap text-amber-200">아래로 내려봐</span>
    </button>
  );
}

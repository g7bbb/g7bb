'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { gameClosedHere } from '@/lib/game-closed';
import { getCurrentPlayer } from '@/lib/session';

const GAME_PATHS = ['/upload', '/battle', '/next-game', '/quiz-play', '/deco'];

// 🔒 끝난 일산 게임 (12/31 Jin): 이미 로그인돼 있던 폰이 만들기·배틀 주소로 바로 들어와도 순위 화면으로 (lib/game-closed.ts)
export default function ClosedGuard() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!pathname || !GAME_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))) return;
    let alive = true;
    void (async () => {
      const ticket = (await getCurrentPlayer().catch(() => null))?.ticket_code;
      if (!ticket) return;
      if ((await gameClosedHere(ticket).catch(() => false)) && alive) router.replace(`/final?t=${encodeURIComponent(ticket)}`);
    })();
    return () => {
      alive = false;
    };
  }, [pathname, router]);
  return null;
}

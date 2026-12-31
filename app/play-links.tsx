'use client';

import Link from 'next/link';
import { PLAY_NAME, UNLIMITED_CARD_MAX, canMakeNewInsect, isUnlimited, playAccess, readGameState, type PlayKind } from '@/lib/game-state';
import type { Player } from '@/lib/types';

/** 🎮 놀이 3가지 (12/31 Jin: "캐릭터를 만든 뒤 배틀모드 · 퀴즈모드(퀴즈만/미니게임만) · 꾸미기모드") */
const PLAYS: { kind: PlayKind; href: string; emoji: string; title: string; desc: string; cls: string }[] = [
  { kind: 'battle', href: '/battle', emoji: '⚔️', title: '배틀모드', desc: '친구들과 겨루고 랭킹 1위에 도전!', cls: 'bg-red-300 text-red-950' },
  { kind: 'quiz', href: '/quiz-play', emoji: '🎓', title: '퀴즈모드', desc: '퀴즈만, 또는 미니게임만!', cls: 'bg-sky-300 text-sky-950' },
  { kind: 'deco', href: '/deco', emoji: '🎀', title: '꾸미기모드', desc: '내 카드를 예쁘게 꾸미고 인쇄!', cls: 'bg-pink-200 text-pink-950' },
];

/**
 * 카드 화면의 큰 버튼 3개. 1만원은 **하나만** (시작 전까지는 마음대로 바꿔도 됨, 시작하면 확정) · 무제한은 셋 다 (12/31 Jin).
 */
export function PlayPicker({ player, cards = 0 }: { player: Player | null; cards?: number }) {
  const free = !!player && isUnlimited(player);
  const access = PLAYS.map((p) => (player ? playAccess(player, p.kind) : 'new'));
  const on = access.indexOf('on');
  const allNo = access.every((a) => a === 'no');
  const last = player ? readGameState(player).sessions.slice(-1)[0] : undefined;
  const chosen: PlayKind | null = last?.play ?? (last?.ladder || last?.practice ? 'battle' : null);
  return (
    <section className="flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <h2 className="card-font-title text-center text-[1.75rem]">{allNo ? '오늘 재미있었지?' : on >= 0 ? '하던 놀이를 이어서 하자!' : '이제 뭐 하고 놀까?'}</h2>
      <p className="-mt-1 text-center font-bold text-amber-200">
        {free
          ? '무제한이라 셋 다 할 수 있어!'
          : allNo
            ? `이번에는 ${chosen ? PLAY_NAME[chosen] : '놀이'}를 다 했어. 다음에 또 만나!`
            : on >= 0
              ? '시작한 놀이는 바꿀 수 없어'
              : '하나만 고를 수 있어! 시작하기 전까지는 바꿔도 돼'}
      </p>
      {PLAYS.map((p, i) => {
        // 하던 놀이가 있으면 나머지는 잠근다
        const locked = access[i] === 'no' || (on >= 0 && on !== i);
        const body = (
          <>
            <span className="text-5xl leading-none">{p.emoji}</span>
            <span>
              <span className="card-font-title block text-2xl">{p.title}</span>
              <span className="block text-[0.95rem] font-bold">{locked ? '🔒 다음에 하자' : access[i] === 'on' ? '👉 이어서 하기' : p.desc}</span>
            </span>
          </>
        );
        const cls = 'rounded-3xl px-4 py-4 flex items-center gap-4';
        return locked ? (
          <div key={p.href} className={`${cls} bg-slate-800 text-slate-400`}>
            {body}
          </div>
        ) : (
          <Link key={p.href} href={p.href} className={`${cls} active:scale-[0.98] transition ${p.cls}`}>
            {body}
          </Link>
        );
      })}
      {player && cards > 0 && free && canMakeNewInsect(player, cards) && (
        <Link href="/upload" className="rounded-2xl bg-slate-700 py-4 text-center text-lg font-black">
          🎨 새 카드 만들기 ({cards}/{UNLIMITED_CARD_MAX}장)
        </Link>
      )}
    </section>
  );
}

/** 배틀이 끝난 뒤·다시 온 화면에 붙는 작은 버튼 — 지금 할 수 있는 놀이만 */
export function PlayMoreLinks({ player, onGo }: { player: Player; onGo: (path: string) => void }) {
  const list = PLAYS.filter((p) => p.kind !== 'battle' && playAccess(player, p.kind) !== 'no');
  if (!list.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {list.map((p) => (
        <button key={p.href} type="button" onClick={() => onGo(p.href)} className={`rounded-xl py-3 font-black ${list.length === 1 ? 'col-span-2' : ''} ${p.cls}`}>
          {p.emoji} {p.title}
        </button>
      ))}
    </div>
  );
}

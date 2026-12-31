'use client';

// 🎀 꾸미기모드 (12/31 Jin) — 스티커를 붙이고 끌어서 옮기고, 테두리 색을 고른다. 저장하면 카드·인쇄 카드·촬영부스 엽서에 그대로 나온다.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { getCurrentPlayer } from '@/lib/session';
import { DECO_FRAMES, DECO_MAX, DECO_STICKERS, decoOf, saveDeco, type Deco, type DecoItem } from '@/lib/deco';
import DecoLayer from '@/app/card/deco-layer';
import InsectCard, { type InsectCardData } from '@/app/card/insect-card';
import { finishPlay, playAccess, startPlay } from '@/lib/game-state';
import { statsForInsect } from '@/lib/insect-stats';
import { effectiveVisit } from '@/lib/card';
import { tierForPlayer } from '@/lib/tiers';
import { readTicketPin } from '@/lib/ticket-pin-client';
import type { Player } from '@/lib/types';
import { displayTicket } from '@/lib/ticket';
import { playSound, playTap, unlockAudio } from '@/lib/sfx';

interface Card {
  id: string;
  nickname: string;
  image: string;
  deco: Deco;
  data: InsectCardData;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export default function DecoPage() {
  const router = useRouter();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [at, setAt] = useState(0);
  const [player, setPlayer] = useState<Player | null>(null);
  const ticket = player?.ticket_code ?? null;
  // 테두리 → 스티커 → 마무리(진짜 카드로 보기) → 완성 (12/31 Jin "단계를 나눠서 배틀 1게임과 비슷한 시간")
  const [step, setStep] = useState<'intro' | 'frame' | 'sticker' | 'check' | 'done'>('intro');
  const [deco, setDeco] = useState<Deco>({ items: [] });
  const [sel, setSel] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null);

  useEffect(() => {
    getCurrentPlayer().then(async (p) => {
      if (!p) return router.replace('/start');
      const access = playAccess(p, 'deco');
      if (access === 'no') return router.replace('/card'); // 다른 놀이를 골랐거나 다 했음
      setPlayer(p);
      if (access !== 'new') setStep('frame');
      const { data } = await supabase
        .from('insects')
        .select('id, nickname, species, origin, level, image_base64, mime_type, stats, created_at, body_parts, age_stage, mutations')
        .eq('player_id', p.id)
        .order('created_at', { ascending: false })
        .limit(20);
      const rows = (data as any[]) || [];
      const list = rows.map((r, k) => ({
        id: r.id,
        nickname: r.nickname,
        image: `data:${r.mime_type || 'image/jpeg'};base64,${r.image_base64}`,
        deco: decoOf(r.stats) ?? { items: [] },
        data: {
          nickname: r.nickname,
          ownerName: p.display_name,
          species: r.species,
          origin: r.origin,
          stats: statsForInsect(r),
          level: r.level ?? 1,
          image: r.image_base64,
          mime: r.mime_type || 'image/jpeg',
          ticketCode: p.ticket_code ?? null,
          qrPin: readTicketPin(p.ticket_code),
          visit: effectiveVisit(rows.length - k, tierForPlayer(p).card),
        } as InsectCardData,
      }));
      if (!list.length) return router.replace('/upload');
      setCards(list);
      setDeco(list[0].deco);
    });
  }, [router]);

  async function begin() {
    unlockAudio(['levelUp']);
    setSaving(true);
    setError('');
    try {
      setPlayer(await startPlay(player!.id, 'deco')); // 1만원은 여기서 꾸미기모드로 확정
      setStep('frame');
    } catch (err: any) {
      setError(err.message || '지금은 안 돼. 조금 있다 다시 눌러줘!');
    } finally {
      setSaving(false);
    }
  }

  if (!cards || !player) return <main className="min-h-screen flex items-center justify-center text-slate-400">내 카드를 불러오는 중...</main>;
  const card = cards[at];

  function add(e: string) {
    if (deco.items.length >= DECO_MAX) {
      setError(`스티커는 ${DECO_MAX}개까지! 하나를 떼고 붙여줘.`);
      return;
    }
    setError('');
    playTap(900);
    // 겹치지 않게 조금씩 옆으로
    const n = deco.items.length;
    const item: DecoItem = { e, x: 26 + ((n * 24) % 56), y: 20 + ((n * 17) % 56), s: 22, r: 0 };
    setDeco({ ...deco, items: [...deco.items, item] });
    setSel(n);
  }
  function patch(i: number, p: Partial<DecoItem>) {
    setDeco((d) => ({ ...d, items: d.items.map((it, k) => (k === i ? { ...it, ...p } : it)) }));
  }
  function pos(e: React.PointerEvent) {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  }
  async function save() {
    unlockAudio(['levelUp']);
    setSaving(true);
    setError('');
    try {
      await saveDeco(card.id, deco);
      setCards(cards!.map((c, k) => (k === at ? { ...c, deco } : c)));
      setSel(null);
      setStep('done');
      playSound('levelUp');
      void finishPlay(player!.id, 'deco');
    } catch {
      setError('저장이 안 됐어. 한 번 더 눌러줘!');
    } finally {
      setSaving(false);
    }
  }

  const cur = sel !== null ? deco.items[sel] : undefined;
  const tool = 'flex-1 rounded-xl bg-slate-700 py-3 text-lg font-black disabled:opacity-40';
  const next = 'flex-1 rounded-2xl bg-pink-300 text-pink-950 py-4 text-xl font-black disabled:opacity-50';
  const back = 'shrink-0 rounded-2xl bg-slate-700 px-5 py-4 text-xl font-black';
  const titles = { intro: '🎀 꾸미기모드', frame: '① 테두리를 골라봐', sticker: '② 스티커를 붙여봐', check: '③ 내 카드야! 마음에 들어?', done: '예쁘게 완성!' };
  const stage = (
    <div ref={boxRef} className="relative w-full max-w-[22rem] self-center aspect-square overflow-hidden rounded-3xl bg-slate-900" onPointerDown={() => setSel(null)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.image} alt={card.nickname} className="absolute inset-0 h-full w-full object-contain" draggable={false} />
      <DecoLayer deco={deco} />
      {step === 'sticker' &&
        deco.items.map((it, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${it.e} 스티커 ${i + 1}번 고르기`}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const p = pos(e);
              drag.current = { i, dx: it.x - p.x, dy: it.y - p.y };
              setSel(i);
            }}
            onPointerMove={(e) => {
              if (drag.current?.i !== i) return;
              const p = pos(e);
              patch(i, { x: Math.round(clamp(p.x + drag.current.dx, 3, 97)), y: Math.round(clamp(p.y + drag.current.dy, 3, 97)) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl ${sel === i ? 'border-[3px] border-dashed border-white' : ''}`}
            style={{ left: `${it.x}%`, top: `${it.y}%`, width: `${Math.max(it.s * 1.2, 13)}%`, height: `${Math.max(it.s * 1.2, 13)}%`, touchAction: 'none' }}
          />
        ))}
    </div>
  );

  return (
    <main className="max-w-md mx-auto min-h-[100dvh] px-5 py-5 flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
      <h1 className="card-font-title text-center text-[1.75rem]">{titles[step]}</h1>

      {step === 'intro' && (
        <>
          {stage}
          <p className="text-center text-lg font-bold">
            테두리와 스티커로 예쁘게 꾸미면
            <br />
            <b className="text-pink-300">그 모습 그대로 카드로 인쇄</b>해줄게!
          </p>
          <p className="text-center font-bold text-amber-200">시작하면 다른 놀이로 못 바꿔</p>
          {error && <p className="text-center font-bold text-rose-300">{error}</p>}
          <div className="flex-1" />
          <button type="button" onClick={() => void begin()} disabled={saving} className="rounded-2xl bg-pink-300 text-pink-950 py-5 text-2xl font-black disabled:opacity-50">
            🎀 꾸미기 시작!
          </button>
          <button type="button" onClick={() => router.push('/card')} className="rounded-2xl bg-slate-700 py-4 text-lg font-black">
            ← 다른 놀이 고르기
          </button>
        </>
      )}

      {step === 'frame' && (
        <>
          {cards.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {cards.map((c, k) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setAt(k);
                    setDeco(c.deco);
                    setSel(null);
                  }}
                  aria-label={`${c.nickname} 카드 꾸미기`}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-4 ${k === at ? 'border-pink-300' : 'border-slate-700'}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.image} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
          {stage}
          <div className="grid grid-cols-3 gap-2">
            {[{ key: '', label: '없음', css: 'transparent' }, ...DECO_FRAMES].map((f) => {
              const on = (deco.frame ?? '') === f.key;
              return (
                <button
                  key={f.key || 'none'}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    playTap(800);
                    setDeco({ ...deco, frame: f.key || undefined });
                  }}
                  className={`rounded-2xl py-2 flex flex-col items-center gap-1 ${on ? 'bg-white text-slate-900' : 'bg-slate-800'}`}
                >
                  <span className={`h-12 w-12 rounded-xl border-[7px] ${f.key ? '' : 'border-dashed'}`} style={{ borderColor: f.key ? f.css : '#94a3b8' }} />
                  <span className="font-black">{f.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
          <button type="button" onClick={() => setStep('sticker')} className={next.replace('flex-1 ', '')}>
            다음: 스티커 붙이기 →
          </button>
        </>
      )}

      {step === 'sticker' && (
        <>
          {stage}
          {cur ? (
            <div className="flex gap-2">
              <button type="button" className={tool} onClick={() => patch(sel!, { s: clamp(cur.s - 5, 10, 60) })}>
                ➖ 작게
              </button>
              <button type="button" className={tool} onClick={() => patch(sel!, { s: clamp(cur.s + 5, 10, 60) })}>
                ➕ 크게
              </button>
              <button type="button" className={tool} onClick={() => patch(sel!, { r: (((cur.r ?? 0) + 20 + 180) % 360) - 180 })}>
                🔄 돌리기
              </button>
              <button
                type="button"
                className={`${tool} !bg-rose-600`}
                onClick={() => {
                  setDeco({ ...deco, items: deco.items.filter((_, k) => k !== sel) });
                  setSel(null);
                }}
              >
                떼기
              </button>
            </div>
          ) : (
            <p className="flex min-h-[3.25rem] items-center justify-center text-center font-bold text-slate-300">
              누르면 붙어! 손가락으로 끌어서 옮겨봐 ({deco.items.length}/{DECO_MAX})
            </p>
          )}
          <div className="grid grid-cols-8 gap-1.5">
            {DECO_STICKERS.map((e) => (
              <button key={e} type="button" onClick={() => add(e)} aria-label={`${e} 스티커 붙이기`} className="aspect-square rounded-xl bg-white text-[1.65rem] leading-none active:scale-90 transition">
                {e}
              </button>
            ))}
          </div>
          {error && <p className="text-center font-bold text-rose-300">{error}</p>}
          <div className="flex-1" />
          <div className="flex gap-2">
            <button type="button" className={back} onClick={() => setStep('frame')}>
              ←<span className="sr-only"> 테두리로</span>
            </button>
            <button
              type="button"
              className={next}
              onClick={() => {
                setSel(null);
                setError('');
                setStep('check');
              }}
            >
              다음: 카드로 보기 →
            </button>
          </div>
        </>
      )}

      {step === 'check' && (
        <>
          <InsectCard data={{ ...card.data, deco: deco.items.length || deco.frame ? deco : null }} />
          {error && <p className="text-center font-bold text-rose-300">{error}</p>}
          <div className="flex-1" />
          <div className="flex gap-2">
            <button type="button" className={back} onClick={() => setStep('sticker')} disabled={saving}>
              ✏️ 고칠래
            </button>
            <button type="button" className={next} onClick={() => void save()} disabled={saving}>
              {saving ? '저장하는 중...' : '✅ 완성!'}
            </button>
          </div>
        </>
      )}

      {step === 'done' && (
        <>
          {stage}
          <p className="text-center text-lg font-bold">
            꾸민 모습 그대로 <b className="text-pink-300">카드로 인쇄</b>하고,
            <br />
            <b className="text-pink-300">같이 사진</b>도 찍을 수 있어!
          </p>
          <div className="rounded-2xl border-2 border-pink-300 bg-pink-300/10 px-4 py-4 text-center">
            <p className="font-bold">선생님한테 이 번호를 보여줘</p>
            <p className="card-font-title text-5xl text-pink-200">{displayTicket(ticket)}</p>
          </div>
          <div className="flex-1" />
          <button type="button" onClick={() => setStep('sticker')} className="rounded-2xl bg-pink-200 text-pink-950 py-4 text-xl font-black">
            🎀 더 꾸미기
          </button>
          <button type="button" onClick={() => router.push('/card')} className="rounded-2xl bg-slate-700 py-4 text-lg font-black">
            ← 내 카드로 가기
          </button>
        </>
      )}
    </main>
  );
}

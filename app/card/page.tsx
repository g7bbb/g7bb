'use client';

import { readTicketPin } from '@/lib/ticket-pin-client';
import { effectiveVisit } from '@/lib/card';
import { tierForPlayer } from '@/lib/tiers';
import { statsForInsect } from '@/lib/insect-stats';
import { titlesOf } from '@/lib/duel-minigames';
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { findPlayerByTicket, getCurrentPlayer, signOut } from '@/lib/session';
import { isArenaDevice } from '@/lib/arena';
import { normalizeTicket } from '@/lib/ticket';
import { Player } from '@/lib/types';
import { decoOf } from '@/lib/deco';
import { PlayPicker } from '@/app/play-links';
import { ModeToggle } from '@/app/mode-select';
import { playModeOf, savePlayMode, type PlayMode } from '@/lib/play-mode';
import InsectCard, { InsectCardData } from './insect-card';
import { BrandMark } from '@/app/brand-logo';
import { visitorNumber } from '@/lib/badge-state';
import { VISITOR_MARKS } from '@/lib/badges';
import { useExperienceMode } from '@/lib/experience';

// 아이에게 보여주고 현장에서 출력해 줄 **곤충 카드** 화면입니다.
//
// 들어오는 길은 두 가지입니다.
//  1. 곤충을 막 저장한 아이 → 세션(localStorage)으로 자기 카드를 봅니다.
//  2. `/card?t=A-014` → 카드에 박힌 QR 이나 종이 번호로 아무 기기에서나 엽니다.
//     (부스 진행 요원이 출력용으로 띄울 때 이쪽을 씁니다.)
//
// ⚠️ **회차는 따로 저장하지 않고 "그 아이가 만든 곤충 개수"로 셉니다.**
// 종이 번호 하나가 아이 한 명이고, 카드 QR 이 그 번호로 돌아오기 때문에
// 몇 번을 다시 와도 같은 아이로 이어집니다. 컬럼을 새로 만들 필요가 없습니다.

interface InsectRow {
  id: string;
  nickname: string;
  species: string | null;
  origin: string | null;
  stats: any;
  level: number;
  image_base64: string;
  mime_type: string;
  created_at: string;
}

function CardInner() {
  const params = useSearchParams();
  const [cards, setCards] = useState<InsectCardData[]>([]);
  const [picked, setPicked] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // 🐣🦖 모드 바꾸기 — 로그인한 아이 자기 카드일 때만
  const [me, setMe] = useState<Player | null>(null);
  const [mode, setMode] = useState<{ id: string; mode: PlayMode } | null>(null);
  // 🎊 N번째 손님이면 축하 (lib/badges.ts VISITOR_MARKS) — 없어도 되는 장식이라 따로 받아온다
  const [visitorNo, setVisitorNo] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const fromUrl = normalizeTicket(params.get('t') || '');
      let player: Player | null = null;

      if (fromUrl) player = await findPlayerByTicket(fromUrl);
      else player = await getCurrentPlayer();

      if (!player) {
        setError(
          fromUrl
            ? `${fromUrl} 번호로 만든 곤충을 못 찾았어. 번호를 다시 확인해줘!`
            : '아직 시작 안 했어. 종이의 QR을 찍어서 시작해줘!'
        );
        return;
      }

      setMe(player);
      setMode(fromUrl ? null : { id: player.id, mode: playModeOf(player) });

      // 오래된 것부터 불러와야 "몇 번째 곤충"이 순서대로 매겨집니다.
      const { data } = await supabase
        .from('insects')
        .select('id, nickname, species, origin, stats, level, image_base64, mime_type, created_at, body_parts, age_stage, mutations')
        .eq('player_id', player.id)
        .order('created_at', { ascending: true });

      const rows = (data || []) as InsectRow[];
      void visitorNumber(player.id).then(setVisitorNo);
      if (rows.length === 0) {
        setError('아직 만든 곤충이 없어. 곤충을 먼저 만들어줘!');
        return;
      }

      const built = rows.map((row, i) => ({
        nickname: row.nickname,
        ownerName: player!.display_name,
        species: row.species,
        origin: row.origin,
        // 저장된 값 대신 입력값에서 다시 계산합니다 (공식이 바뀌어도 카드가 맞게 나오도록).
        stats: statsForInsect(row as any),
        level: row.level ?? 1,
        image: row.image_base64,
        mime: row.mime_type || 'image/jpeg',
        ticketCode: player!.ticket_code ?? null,
        qrPin: readTicketPin(player!.ticket_code),
        // 만든 순서 = 회차. 5만원·10만원 참가권은 첫 카드부터 금색·다이아 (lib/card.ts)
        visit: effectiveVisit(i + 1, tierForPlayer(player).card),
        // 🏅 토너먼트 미니게임 칭호 (12/13)
        titles: titlesOf(row.stats),
        deco: decoOf(row.stats),
      }));

      setCards(built);
      setPicked(built.length - 1); // 제일 최근 카드를 먼저 보여줍니다
    } catch (err: any) {
      setError(err.message || '카드를 못 불러왔어. 다시 열어줘!');
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => {
    load();
  }, [load]);

  // 🧪 체험 모드면 배틀·랭킹·뱃지·레벨업 대신 "선생님이 배틀을 시작하면…" + 대결장 (lib/experience.ts)
  const exp = useExperienceMode();

  return (
    <main className="max-w-md mx-auto min-h-screen flex flex-col gap-4 px-5 py-8">
      <h1 className="text-2xl font-bold text-center"><BrandMark size={32} className="mr-2 -mt-1" />내 카드</h1>

      {exp === false && mode && !loading && (
        <div className="-mt-1 flex justify-center">
          <ModeToggle
            mode={mode.mode}
            onChange={(m) => {
              setMode({ ...mode, mode: m });
              void savePlayMode(mode.id, m);
            }}
          />
        </div>
      )}

      {loading ? (
        <p className="text-center text-slate-400 py-10">불러오는 중...</p>
      ) : error ? (
        <div className="flex flex-col gap-4 items-center py-10">
          <p className="text-center text-rose-400 px-4">{error}</p>
          <Link href="/start" className="bg-slate-800 rounded-xl px-5 py-3 font-semibold">
            시작 화면으로
          </Link>
        </div>
      ) : (
        <>
          {exp === false && visitorNo && VISITOR_MARKS.includes(visitorNo) && (
            <div className="boss-alert bg-amber-400/20 border-2 border-amber-300 rounded-2xl p-4 text-center">
              <p className="text-2xl font-black text-amber-200">🎊 {visitorNo}번째 손님! 🎊</p>
              <p className="mt-1 text-sm text-amber-100" style={{ wordBreak: 'keep-all' }}>
                축하해! 오늘 행사에서 {visitorNo}번째로 곤충을 만들었어. 특별 업적을 받았어!
              </p>
            </div>
          )}
          <InsectCard data={cards[picked]} />

          {/* 🆙 레벨업이 중요해! (10/4 Jin) → 11/20 인천: 한 줄로 */}
          {exp === false && <div className="rounded-2xl border-2 border-amber-300/70 bg-amber-400/15 px-4 py-3 text-center" style={{ wordBreak: 'keep-all' }}>
            {/* 12/4 Jin 문구 */}
            <p className="text-lg font-black text-amber-200">🆙 레벨이 높아져야 랭커들을 이길 수 있어!!</p>
            <p className="mt-0.5 text-base font-black text-emerald-300">🎓 퀴즈와 ⚔️ 배틀을 이겨보자!!</p>
          </div>}

          {/* 두 번 이상 만든 아이는 지난 카드도 넘겨볼 수 있어야 합니다.
              회차마다 테두리가 달라지는 게 이 체험의 재미 포인트라, 모아보는 맛이 있어야 합니다. */}
          {cards.length > 1 && (
            <div className="flex gap-2 justify-center flex-wrap">
              {cards.map((card, i) => (
                <button
                  key={i}
                  onClick={() => setPicked(i)}
                  className={`px-3 py-2 rounded-lg text-sm font-bold ${
                    i === picked ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {i + 1}번째
                </button>
              ))}
            </div>
          )}

          {/* 11/20 인천: 한 줄로 ("30분 뒤" 는 5천원만 맞는 말이라 뺌, 다시 올 때 QR 은 카드 안에 적혀 있음) */}
          <p className="text-center text-sm text-slate-400 break-keep">
            📸 <b className="text-slate-200">화면을 찍으면</b> 카드를 가져갈 수 있어!
          </p>

          {exp && (
            <div className="flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
              <div className="rounded-2xl border-2 border-amber-300/70 bg-amber-400/15 px-4 py-4 text-center">
                <p className="text-xl font-black text-amber-200">🎉 곤충 완성!</p>
                <p className="mt-1 font-bold text-slate-200">⏳ 다같이 곤충을 본 다음 토너먼트! 내 차례가 되면 배틀 태블릿에서 내 QR 을 찍어줘.</p>
              </div>
              {/* 폰 없는 친구들이 태블릿을 돌려 쓰니까 — 다 만들면 다음 친구 차례로 (11/26 Jin) */}
              <button
                onClick={() => {
                  signOut();
                  window.location.assign(isArenaDevice() ? '/duel' : '/');
                }}
                className="mx-auto block w-fit text-center bg-slate-700 text-slate-200 font-bold py-3 px-6 rounded-2xl"
              >
                👋 다 만들었어! 다음 친구에게 넘기기 (태블릿)
              </button>
              <p className="text-center text-xs text-slate-400">내 폰이면 안 눌러도 돼 — 이 화면이 내 카드야!</p>
            </div>
          )}
          {/* 여기서 할 일은 배틀 — 크게. 랭킹·뱃지는 아래 작게 */}
          {exp === false && <>
          <PlayPicker player={me} cards={cards.length} />
          <div className="flex gap-2">
            <Link
              href="/ranking"
              className="flex-1 text-center bg-slate-800 font-bold py-3 rounded-xl"
            >
              🏆 랭킹
            </Link>
            <Link
              href="/badges"
              className="flex-1 text-center bg-slate-800 font-bold py-3 rounded-xl"
            >
              🏅 뱃지
            </Link>
          </div>
          </>}
        </>
      )}
    </main>
  );
}

export default function CardPage() {
  return (
    <Suspense fallback={null}>
      <CardInner />
    </Suspense>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { getCurrentPlayer } from '@/lib/session';
import { loadHeartCounts, loadMyHearts, toggleHeart } from '@/lib/hearts';
import { loadVisitMap } from '@/lib/visit-count';
import TierFrame from '@/app/card/tier-frame';
import { Player } from '@/lib/types';
import { BrandMark } from '@/app/brand-logo';
import { filterWorldQuery, loadTestPlayerIds, worldOfPlayer, worldSeasonFrom, type World, type WorldMap } from '@/lib/test-world';

// 아이들이 다른 친구 곤충을 구경하며 하트를 누르는 화면입니다.
// 하트는 재미 요소이고 최종 "예쁜 곤충" 순위는 운영자가 정합니다.

// AI 곤충 이미지는 한 장이 꽤 무거워서, 한 번에 다 불러오면 폰이 버벅입니다.
// 그래서 조금씩 끊어서 불러옵니다.
const PAGE_SIZE = 12;

interface GalleryInsect {
  id: string;
  /** 곤충 이름 (아이 이름과 다를 수 있습니다) */
  nickname: string;
  /** 누가 만든 곤충인지. **자기 곤충에 하트를 못 누르게 하는 판단에 씁니다.** */
  player_id: string;
  species: string | null;
  level?: number | null;
  image_base64: string;
  mime_type: string;
}

export default function GalleryPage() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [insects, setInsects] = useState<GalleryInsect[]>([]);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);
  // 곤충 id → 그 아이의 몇 번째 곤충인지. 카드 등급 테두리용.
  const [visits, setVisits] = useState<Map<string, number>>(new Map());
  // 🧪 테스트 번호(900번대) 곤충은 테스트 번호 아이에게만 보인다 (lib/test-world.ts)
  const world = useRef<{ testIds: WorldMap; viewerIsTest: World }>({ testIds: new Map(), viewerIsTest: '' });

  const loadMore = useCallback(async (offset: number) => {
    setLoading(true);
    const query = filterWorldQuery(
      supabase.from('insects').select('id, player_id, nickname, species, level, image_base64, mime_type').gte('created_at', worldSeasonFrom(world.current.viewerIsTest)),
      world.current.testIds,
      world.current.viewerIsTest
    );
    const { data } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    const rows = (data || []) as GalleryInsect[];
    setInsects((prev) => [...prev, ...rows]);
    if (rows.length < PAGE_SIZE) setDone(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    async function init() {
      const [current, heartCounts, testIds] = await Promise.all([getCurrentPlayer(), loadHeartCounts(), loadTestPlayerIds()]);
      world.current = { testIds, viewerIsTest: worldOfPlayer(current, testIds) };
      setPlayer(current);
      setCounts(heartCounts);
      if (current) setMine(await loadMyHearts(current.id));
      await loadMore(0);
      // 등급 테두리는 장식이라 그림을 먼저 띄운 뒤 따로 받아옵니다.
      void loadVisitMap().then(setVisits);
    }
    init();
  }, [loadMore]);

  async function handleHeart(insectId: string) {
    if (!player) return;
    const liked = mine.has(insectId);

    // 누르는 즉시 화면에 반영하고, 저장은 뒤에서 처리합니다.
    setMine((prev) => {
      const next = new Set(prev);
      if (liked) next.delete(insectId);
      else next.add(insectId);
      return next;
    });
    setCounts((prev) => {
      const next = new Map(prev);
      next.set(insectId, Math.max(0, (next.get(insectId) ?? 0) + (liked ? -1 : 1)));
      return next;
    });

    await toggleHeart(insectId, player.id, liked);
  }

  return (
    <main className="max-w-md mx-auto min-h-screen flex flex-col gap-5 px-5 py-8">
      <header className="text-center">
        <h1 className="text-2xl font-bold"><BrandMark size={32} className="mr-2 -mt-1" />친구들 곤충 구경하기</h1>
        <p className="mt-2 text-sm text-slate-400">
          멋진 곤충에 하트를 눌러줘! 🎨 곤충 사생대회 1~3등은 하트를 참고해서 선생님이 뽑아!
        </p>
      </header>

      {!player && (
        <Link
          href="/start"
          className="text-center bg-emerald-500 text-slate-900 font-bold py-3 rounded-2xl"
        >
          하트를 누르려면 먼저 시작하기
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3">
        {insects.map((insect) => {
          const liked = mine.has(insect.id);
          // ⚠️ **이름이 아니라 만든 사람으로 판단합니다.**
          // 예전에는 `아이 이름 === 곤충 이름` 으로 봤는데, 2026-09-30 에 곤충 이름을
          // 따로 짓게 되면서 그 비교가 깨졌습니다(자기 곤충에 하트를 누를 수 있게 됨).
          // 이름이 같은 아이 둘이 서로를 못 누르던 문제도 같이 사라집니다.
          const isOwn = !!player && player.id === insect.player_id;
          // 카드와 같은 등급 테두리. 은·금·홀로그램 곤충이 격자에서 바로 눈에 띕니다.
          return (
            <TierFrame key={insect.id} visit={visits.get(insect.id) ?? 1} level={insect.level} width={2}>
              <div className="bg-slate-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:${insect.mime_type};base64,${insect.image_base64}`}
                  alt={insect.nickname}
                  className="w-full aspect-square object-cover"
                  loading="lazy"
                />
              <div className="px-3 py-2">
                <p className="text-sm font-bold truncate">{insect.nickname}</p>
                {insect.species && (
                  <p className="text-xs text-slate-400 truncate">{insect.species}</p>
                )}
                <button
                  onClick={() => handleHeart(insect.id)}
                  disabled={!player || isOwn}
                  className={`mt-2 w-full py-2 rounded-xl text-sm font-bold disabled:opacity-40 ${
                    liked ? 'bg-pink-500 text-white' : 'bg-slate-700'
                  }`}
                >
                  {liked ? '❤️' : '🤍'} {counts.get(insect.id) ?? 0}
                </button>
                {isOwn && <p className="mt-1 text-[0.6875rem] text-slate-500 text-center">내 곤충이야!</p>}
              </div>
              </div>
            </TierFrame>
          );
        })}
      </div>

      {loading && <p className="text-center text-slate-400">불러오는 중...</p>}

      {!loading && insects.length === 0 && (
        <p className="text-center text-slate-400">아직 만들어진 곤충이 없어.</p>
      )}

      {!loading && !done && insects.length > 0 && (
        <button
          onClick={() => loadMore(insects.length)}
          className="bg-slate-800 py-3 rounded-2xl font-semibold"
        >
          더 보기
        </button>
      )}

      <Link href="/" className="text-center text-slate-400 text-sm py-2">
        ← 처음으로
      </Link>
    </main>
  );
}

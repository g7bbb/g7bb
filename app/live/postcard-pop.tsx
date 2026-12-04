'use client';

// 📸 순위판에 오늘 찍은 곤충 엽서를 가끔 크게 (12/4 Jin: "아이들이 찍은 곤충엽서 사진을 조금씩 띄우는 게 제일 좋겠네")
//
// 엽서는 촬영 노트북의 IndexedDB(lib/booth-screen.ts)에서 꺼낸다 → **서버·데이터 0**.
// 그래서 순위판(/live)을 **촬영하는 노트북의 같은 크롬**에서 띄웠을 때만 보인다 (다른 기기면 엽서가 없어서 조용히 아무것도 안 함).
// 거기 담긴 건 부스 모니터용 그림이라 이미 ① QR 이 가려져 있고 ② "📺 부스 모니터에 보이기" 를 끈 엽서는 아예 없다.
// 부스 모니터에서 "모니터에서 내리기" 한 엽서도 지워져서 여기서도 안 나온다.
// 방금 완성된 엽서는 촬영 창이 보내는 'done' 소식으로 바로 알고 다음 차례에 먼저 띄운다.

import { useEffect, useRef, useState } from 'react';
import { loadTodayPhotos, openBoothChannel, type BoothMsg, type BoothPhoto } from '@/lib/booth-screen';

/** 한 장 보여주는 시간 */
export const POSTCARD_SHOW_MS = 6000;
/** 엽서를 띄우는 간격 */
export const POSTCARD_EVERY_MS = 40_000;
/** 방금 찍은 엽서는 이만큼 뒤에 바로 (변신 쇼·1~3위 카드 중이면 끝난 뒤) */
const NEW_PHOTO_DELAY_MS = 2500;

export default function PostcardPop({ busy }: { busy: boolean }) {
  const [shown, setShown] = useState<{ photo: BoothPhoto; url: string; fresh: boolean } | null>(null);
  const photos = useRef<BoothPhoto[]>([]);
  const queue = useRef<BoothPhoto[]>([]); // 방금 찍어서 먼저 보여줄 것
  const next = useRef(0);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const showingRef = useRef(false);

  // 오늘 엽서 목록 — 열 때 + 2분마다 (기기 안이라 데이터 0). 지운 엽서도 이때 빠진다.
  useEffect(() => {
    let alive = true;
    const refresh = () =>
      loadTodayPhotos()
        .then((list) => {
          if (alive) photos.current = list;
        })
        .catch(() => undefined);
    refresh();
    const id = window.setInterval(refresh, 120_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  // 방금 완성된 엽서 소식 (같은 노트북의 촬영 창에서)
  useEffect(() => {
    const ch = openBoothChannel();
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<BoothMsg>) => {
      const m = e.data;
      if (m?.type !== 'done') return;
      photos.current = [m.photo, ...photos.current.filter((p) => p.id !== m.photo.id)];
      queue.current.push(m.photo);
    };
    return () => ch.close();
  }, []);

  useEffect(() => {
    let lastAt = performance.now();
    const show = (photo: BoothPhoto, fresh: boolean) => {
      showingRef.current = true;
      lastAt = performance.now();
      const url = URL.createObjectURL(photo.blob);
      setShown({ photo, url, fresh });
      window.setTimeout(() => {
        setShown(null);
        URL.revokeObjectURL(url);
        showingRef.current = false;
        lastAt = performance.now();
      }, POSTCARD_SHOW_MS);
    };
    const tick = () => {
      if (showingRef.current || busyRef.current) return;
      const now = performance.now();
      if (queue.current.length && now - lastAt > NEW_PHOTO_DELAY_MS) {
        show(queue.current.shift()!, true);
        return;
      }
      if (!photos.current.length || now - lastAt < POSTCARD_EVERY_MS) return;
      const list = photos.current;
      show(list[next.current % list.length], false);
      next.current += 1;
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!shown) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 pointer-events-none" style={{ wordBreak: 'keep-all' }}>
      <div key={shown.photo.id} className="animate-pop flex flex-col items-center gap-[1.2vh]">
        <p className="text-[min(7vw,5vh)] font-black leading-none text-amber-300 drop-shadow-[0_0_12px_rgba(0,0,0,0.9)]">
          {shown.fresh ? '🎉 방금 찍은 곤충 엽서!' : '📸 오늘의 곤충 엽서'}
        </p>
        <div className="rounded-2xl bg-white p-[1vmin] shadow-[0_0_50px_rgba(251,191,36,0.55)] rotate-[-1.5deg]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown.url} alt="" className="block rounded-xl object-contain" style={{ maxWidth: '82vw', maxHeight: '64vh' }} />
        </div>
        {shown.photo.name && (
          <p className="max-w-[86vw] truncate text-[min(5vw,3.4vh)] font-black text-white drop-shadow-[0_0_10px_rgba(0,0,0,0.9)]">
            🐞 {shown.photo.name}
          </p>
        )}
        <p className="text-[min(3.6vw,2.4vh)] font-bold text-slate-200">📸 촬영부스에서 내 곤충이랑 엽서 사진을 찍어봐!</p>
      </div>
    </div>
  );
}

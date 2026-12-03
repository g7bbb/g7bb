'use client';

// 📺 부스 모니터 (2026-12-03 Jin: "노트북1 에 연결된 모니터로 지나가는 사람들이 촬영하는 모습을 보고, 오늘 촬영된 촬영본도 볼 수 있게")
//
// 같은 노트북에서 촬영부스(/admin/poster?mode=photo) 창이 보내는 그림을 받아 보여준다 (lib/booth-screen.ts, 서버 안 거침).
//   왼쪽: 🔴 지금 촬영 중 — 촬영 창 미리보기 그대로(초록 지운 아이 + 곤충) · 3·2·1 크게. 아무도 안 찍으면 오늘 엽서를 하나씩 크게.
//   오른쪽: 🖼️ 오늘 찍은 엽서 — 새것이 위, 많으면 천천히 흘러감. 직원이 엽서를 누르면 모니터에서 내리기.
//   엽서가 완성되면 화면 가운데에 7초 "🎉 방금 완성!".
// 쓰는 법: 촬영 창의 "📺 부스 모니터 화면 열기" → 새 창을 모니터로 끌어다 놓기 → ⛶ 전체 화면(또는 F11).

import { useCallback, useEffect, useRef, useState } from 'react';
import { BRAND, GAME_NAME } from '@/lib/brand';
import { useWakeLock } from '@/lib/wake-lock';
import { deleteBoothPhoto, loadTodayPhotos, openBoothChannel, type BoothMsg, type BoothPhoto } from '@/lib/booth-screen';

type Shown = BoothPhoto & { url: string };

const SPOT_MS = 7000; // 방금 완성 엽서를 크게 보여주는 시간
const IDLE_AFTER_MS = 5000; // 촬영 창에서 그림이 안 오면 대기 화면
const IDLE_SLIDE_MS = 4500; // 대기 화면에서 엽서 넘기는 간격

export default function BoothScreen() {
  const [photos, setPhotos] = useState<Shown[]>([]);
  const [frame, setFrame] = useState<{ url: string; live: boolean; name: string; at: number } | null>(null);
  const [count, setCount] = useState(0);
  const [spot, setSpot] = useState<Shown | null>(null);
  const [now, setNow] = useState(Date.now());
  const [full, setFull] = useState(false);
  const [slide, setSlide] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const urls = useRef(new Set<string>());
  useWakeLock(true);

  const toShown = useCallback((p: BoothPhoto): Shown => {
    const url = URL.createObjectURL(p.blob);
    urls.current.add(url);
    return { ...p, url };
  }, []);

  // 오늘 엽서 불러오기 (새로고침해도 남게)
  useEffect(() => {
    void loadTodayPhotos().then((list) => setPhotos(list.map(toShown)));
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, [toShown]);

  // 촬영 창과 이어지기
  useEffect(() => {
    const ch = openBoothChannel();
    if (!ch) return;
    const hello = () => {
      try {
        ch.postMessage({ type: 'hello' } satisfies BoothMsg);
      } catch {
        // 다음에 또
      }
    };
    hello();
    const t = window.setInterval(hello, 2000);
    let spotTimer = 0;
    ch.onmessage = (e: MessageEvent<BoothMsg>) => {
      const m = e.data;
      if (!m) return;
      if (m.type === 'frame') {
        const url = URL.createObjectURL(m.blob);
        setFrame((old) => {
          if (old) window.setTimeout(() => URL.revokeObjectURL(old.url), 1000);
          return { url, live: m.live, name: m.name, at: Date.now() };
        });
      } else if (m.type === 'count') {
        setCount(m.n);
      } else if (m.type === 'done') {
        const shown = toShown(m.photo);
        setPhotos((list) => (list.some((p) => p.id === shown.id) ? list : [shown, ...list]));
        setSpot(shown);
        listRef.current?.scrollTo({ top: 0 });
        window.clearTimeout(spotTimer);
        spotTimer = window.setTimeout(() => setSpot(null), SPOT_MS);
      }
    };
    return () => {
      window.clearInterval(t);
      window.clearTimeout(spotTimer);
      ch.close();
    };
  }, [toShown]);

  // 시계 (대기 화면 판단 · 엽서 넘기기)
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setSlide((n) => n + 1), IDLE_SLIDE_MS);
    return () => window.clearInterval(t);
  }, []);

  // 오늘 엽서 칸 천천히 흘리기 (넘칠 때만)
  useEffect(() => {
    let raf = 0;
    let wait = performance.now() + 3000;
    let pos = 0;
    const loop = (t: number) => {
      const el = listRef.current;
      if (el && el.scrollHeight > el.clientHeight + 4 && t > wait) {
        if (Math.abs(el.scrollTop - Math.round(pos)) > 2) pos = el.scrollTop; // 누가 스크롤했으면 거기서부터
        pos += 0.5;
        el.scrollTop = pos;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          wait = t + 4000;
          window.setTimeout(() => {
            el.scrollTo({ top: 0, behavior: 'smooth' });
            pos = 0;
          }, 3000);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  async function toggleFull() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // F11 로 해도 된다
    }
  }

  async function takeDown(p: Shown) {
    if (!window.confirm(`이 엽서를 모니터에서 내릴까요?\n(${p.name || '엽서'} · 보호자가 원하지 않을 때)\n서버에 보관된 것은 그대로예요.`)) return;
    await deleteBoothPhoto(p.id);
    setPhotos((list) => list.filter((x) => x.id !== p.id));
    if (spot?.id === p.id) setSpot(null);
  }

  const active = frame && now - frame.at < IDLE_AFTER_MS;
  const idlePhoto = photos.length ? photos[slide % photos.length] : null;

  return (
    <main className="fixed inset-0 bg-slate-950 text-white flex flex-col overflow-hidden select-none" style={{ wordBreak: 'keep-all' }} onDoubleClick={toggleFull}>
      {/* 제목 띠 */}
      <header className="shrink-0 flex items-center gap-[1.2vw] px-[2vw] py-[1.2vh] bg-gradient-to-r from-emerald-900 via-slate-900 to-emerald-900 border-b-4 border-amber-400">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.mark.white} alt="" style={{ height: '6vh', width: 'auto' }} />
        <h1 className="font-black text-[3.4vh] leading-none">
          📸 내 곤충이랑 엽서 사진 찍기 <span className="text-amber-300 text-[2.4vh] font-bold ml-[0.8vw]">{GAME_NAME}</span>
        </h1>
        <span className="ml-auto text-[2.4vh] font-bold text-emerald-200">오늘 {photos.length}장</span>
        {!full && (
          <button onClick={toggleFull} className="ml-[1vw] bg-slate-800 hover:bg-slate-700 text-[1.8vh] font-bold px-[1vw] py-[0.6vh] rounded-lg">
            ⛶ 전체 화면
          </button>
        )}
      </header>

      <div className="flex-1 min-h-0 flex gap-[1.5vw] p-[1.5vw]">
        {/* 왼쪽: 지금 촬영 중 */}
        <section className="relative flex-[1.45] min-w-0 rounded-3xl bg-slate-900 border-2 border-slate-700 flex flex-col items-center justify-center overflow-hidden">
          {active ? (
            <>
              <p className="shrink-0 self-start mx-[1.2vw] my-[1.2vh] text-[2.6vh] font-black bg-black/60 px-[1vw] py-[0.5vh] rounded-full">
                {frame!.live ? (
                  <>
                    <span className="text-red-500 animate-pulse">●</span> 지금 촬영 중!
                  </>
                ) : (
                  '✏️ 엽서 꾸미는 중'
                )}
                {frame!.name && <span className="ml-[0.6vw] text-amber-300">🐞 {frame!.name}</span>}
              </p>
              <div className="flex-1 min-h-0 w-full flex items-center justify-center px-[1vw] pb-[1.5vh]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={frame!.url} alt="" className="max-w-full max-h-full object-contain rounded-xl" />
              </div>
              {count > 0 && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                  <span key={count} className="text-[38vh] font-black text-white drop-shadow-[0_0_40px_rgba(0,0,0,0.9)] animate-[pulse_0.9s_ease-out]">
                    {count}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-[2vh] p-[2vw] text-center">
              <p className="text-[5vh] font-black leading-tight">
                초록 천 앞에 서면
                <br />
                <span className="text-emerald-300">내 곤충이랑 엽서</span>가 돼! 📸
              </p>
              {idlePhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={idlePhoto.id} src={idlePhoto.url} alt="" className="max-h-[58vh] max-w-[80%] object-contain rounded-xl shadow-2xl" />
              ) : (
                <p className="text-[3vh] text-slate-400">🐞 AI 로 만든 내 곤충을 옆에 세우고 찰칵!</p>
              )}
              <p className="text-[2.4vh] text-amber-300 font-bold">찍은 엽서는 바로 뽑아줘요 🖨️</p>
            </div>
          )}
        </section>

        {/* 오른쪽: 오늘 찍은 엽서 */}
        <section className="flex-1 min-w-0 rounded-3xl bg-slate-900 border-2 border-slate-700 flex flex-col overflow-hidden">
          <p className="shrink-0 text-[2.8vh] font-black px-[1.2vw] pt-[1.5vh] pb-[1vh]">🖼️ 오늘 찍은 엽서</p>
          <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-[1.2vw] pb-[1.5vh] grid grid-cols-2 gap-[1vw] content-start">
            {photos.length === 0 && <p className="col-span-2 text-[2.2vh] text-slate-400 py-[4vh] text-center">아직 없어요 — 첫 번째 주인공은 누구?</p>}
            {photos.map((p) => (
              <button key={p.id} onClick={() => takeDown(p)} className="flex flex-col items-center gap-[0.5vh] bg-slate-800 rounded-xl p-[0.6vw]" title="누르면 모니터에서 내리기">
                <span className="w-full aspect-[3/4] flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="max-w-full max-h-full object-contain rounded-md" />
                </span>
                <span className="text-[1.7vh] font-bold text-slate-200 truncate w-full text-center">{p.name}</span>
                <span className="text-[1.4vh] text-slate-400">{new Date(p.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* 방금 완성! */}
      {spot && (
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-[2vh]" onClick={() => setSpot(null)}>
          <p className="text-[6vh] font-black text-amber-300 drop-shadow-[0_0_20px_rgba(251,191,36,0.6)]">🎉 방금 완성!</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={spot.url} alt="" className="max-h-[72vh] max-w-[90vw] object-contain rounded-2xl shadow-[0_0_60px_rgba(251,191,36,0.5)] border-4 border-amber-300" />
          {spot.name && <p className="text-[3.2vh] font-black">🐞 {spot.name}</p>}
        </div>
      )}
    </main>
  );
}

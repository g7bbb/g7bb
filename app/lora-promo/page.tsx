'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import TransformShow from '@/app/transform-show';
import { SHOW_COMPARE_MS, SHOW_PAIR_MS, SHOW_PAIRS } from '@/lib/transform-show';
import { supabase } from '@/lib/supabaseClient';
import { filterWorldQuery, loadWorldMap, worldSeasonFrom } from '@/lib/test-world';
import { loadKidNames } from '@/lib/kid-names';
import { loadInsectImages } from '@/lib/image-cache';
import { BRAND } from '@/lib/brand';
import { useWakeLock } from '@/lib/wake-lock';
import { LORA_PRIZE_UNTIL } from '@/lib/venue';

// 🛝 로라바운스 천호점 체험 소개 영상 (12/24 Jin "로라바운스에 틀 영상 — 곤충낚시 · (랜덤) 애벌레집 만들기 · 신기한 곤충 전시 ·
// 곤충 만지기 · 곤충 AI 배틀 · 27일까지 10위 안에 들면 선물, 반복 재생 / 일단 실시간으로 틀고 나중에 USB 로 받아서")
//
// - 인터넷 그림·DB 를 안 쓴다 → 한 번 열리면 인터넷이 끊겨도 계속 돈다. 그림은 우리 public/ 파일뿐.
// - 모든 움직임을 '시간 t' 하나로 계산한다(CSS 애니메이션 안 씀) → `?render=1` 이면 시계가 멈추고
//   window.__seek(ms) 로 한 장씩 찍어 MP4 로 만들 수 있다 (USB 용, scratchpad 렌더 스크립트).
// - 문구·순서·길이는 아래 SCENES 한 곳. 체험 사진이 생기면 photo 칸에 넣으면 그림 대신 사진이 나온다.

type SceneKey = 'intro' | 'fishing' | 'house' | 'exhibit' | 'touch' | 'battle' | 'transform' | 'compare' | 'poster-draw' | 'poster-prizes' | 'prize' | 'ranking';
type Scene = {
  key: SceneKey;
  ms: number;
  emoji: string;
  title: string;
  line?: string;
  sub?: string;
  /** 배경 그라데이션 (위 → 아래) */
  bg: [string, string];
  /** public/ 안 사진 경로 (있으면 그림 대신) */
  photo?: string;
  /** 앞 체험에 딸린 장면 (아래 진행 칸·첫 화면 목록에 따로 안 나옴) */
  part?: SceneKey;
  /** 안내 종이 그림 (public/ 경로) — 있으면 종이 한 장을 크게 보여주는 장면 */
  poster?: string;
};

const SCENES: Scene[] = [
  { key: 'intro', ms: 5500, emoji: '🐞', title: '곤충본부 곤충 체험', bg: ['#0f3d2e', '#071a14'] },
  { key: 'fishing', ms: 6500, emoji: '🎣', title: '곤충낚시', line: '낚싯대로 곤충을 낚아 올려라!', sub: '5분 동안 몇 마리 낚을 수 있을까?', bg: ['#0b4a7a', '#06223d'] },
  { key: 'house', ms: 6500, emoji: '🏠', title: '랜덤 애벌레집 만들기', line: '(왕사슴벌레, 장수풍뎅이, 넓적사슴벌레 등)', sub: '어떤 애벌레가 나올까? 두근두근!', bg: ['#5a3a12', '#2a1a06'] },
  { key: 'exhibit', ms: 6500, emoji: '🔍', title: '신기한 곤충 전시', line: '세상에 이런 곤충이?!', sub: '크기도 색깔도 모양도 다 달라!', bg: ['#4b1f6e', '#1f0b33'] },
  { key: 'touch', ms: 6500, emoji: '🖐️', title: '곤충 만지기', line: '살아있는 곤충을 손 위에 올려봐!', sub: '살살~ 부드럽게 만져 주자', bg: ['#7a2e3e', '#33101a'] },
  { key: 'battle', ms: 9000, emoji: '⚔️', title: '곤충 AI 배틀', line: '내가 그린 곤충이 AI 카드로 변신!', sub: '친구들이 만든 곤충 카드들이야!', bg: ['#1a2a6c', '#0a0f2e'] },
  // 12/24 Jin "태블릿 대기영상의 곤충 AI 체험 설명을 이 영상 중간에" → 대기 화면(app/attract)의 변신·비교 장면 그대로 (app/transform-show.tsx)
  ...(SHOW_PAIRS.length ? [{ key: 'transform' as const, ms: SHOW_PAIRS.length * SHOW_PAIR_MS, emoji: '🪄', title: '', bg: ['#14213d', '#070b16'] as [string, string], part: 'battle' as const }] : []),
  { key: 'compare', ms: SHOW_COMPARE_MS, emoji: '🆚', title: '', bg: ['#14213d', '#070b16'], part: 'battle' },
  // 12/24 Jin "AI 배틀 내용이 끝날 때쯤" → 안내 종이 2장 (Jin 이 준 그림 그대로)
  { key: 'poster-draw', ms: 7000, emoji: '🖍️', title: '', bg: ['#14532d', '#052e16'], part: 'battle', poster: '/promo/lora-poster-draw.webp' },
  { key: 'poster-prizes', ms: 10000, emoji: '🏅', title: '', bg: ['#7c2d12', '#2a0e05'], part: 'battle', poster: '/promo/lora-poster-prizes.webp' },
  { key: 'prize', ms: 7500, emoji: '🎁', title: '랭킹 10위 안에 들면 선물!', bg: ['#7a4a00', '#2e1a00'] },
  // 12/25 Jin "마지막에 로라바운스 순위 나오게" → 지금 TOP 10 (선물 장면에 딸림 — 진행 칸은 🎁 그대로)
  { key: 'ranking', ms: 13000, emoji: '🏆', title: '', bg: ['#3b1d6e', '#120826'], part: 'prize' },
];
const LOOP_MS = SCENES.reduce((s, x) => s + x.ms, 0);
const PRIZE_UNTIL = `${LORA_PRIZE_UNTIL}까지`; // 12/30 Jin "1월 24일(일)까지 순위에 있는 친구에게 선물" (전엔 12월 27일까지, lib/venue.ts)
const VENUE = '로라바운스 천호점';

const ALL_TEXT = [
  ...SCENES.flatMap((x) => [x.title, x.line ?? '', x.sub ?? '']),
  PRIZE_UNTIL, VENUE, '지금 랭킹 TOP 10 위 점 아직 기록이 없어 첫 번째 1위가 되어 봐 이름없음 새로 바뀌는 중', '곤충본부 곤충 체험! 오늘 여기서 할 수 있는 것 랭킹 선물 체험 0123456789 VS 내 곤충 카드! 곤충 AI 배틀 랭킹 10위 안에 들면 선물! 지금 바로 도전해 봐! 화면을 누르면 전체 화면 (한 번 더 누르면 원래대로)',
].join(' ');

// 미리 받아 둘 그림 (장면이 바뀔 때 빈칸이 안 보이게)
const IMAGES = ['/promo/lora-poster-draw.webp', '/promo/lora-poster-prizes.webp', '/bots/stag.jpg', '/bots/mantis.jpg', '/bots/butterfly.jpg', '/bots/boss.jpg', '/series/insect.jpg', '/promo/card-1.jpg', '/promo/card-2.jpg', BRAND.mark.white];

// ── 시간 도우미 ─────────────────────────────────────────────
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (p: number, from: number, len: number) => clamp((p - from) / len);
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const backOut = (x: number) => {
  const c = 1.9;
  const v = clamp(x) - 1;
  return 1 + (c + 1) * v * v * v + c * v * v;
};
/** 나타나기: 아래에서 올라오며 보임 */
function rise(p: number, at: number, dist = 5): React.CSSProperties {
  const k = easeOut(prog(p, at, 550));
  return { opacity: k, transform: `translateY(${(1 - k) * dist}vmin)` };
}
/** 오른쪽에서 밀려 들어옴 */
function slideIn(p: number, at: number): React.CSSProperties {
  const k = easeOut(prog(p, at, 650));
  return { opacity: k, transform: `translateX(${(1 - k) * 18}vmin)` };
}
function pop(p: number, at: number, len = 600): number {
  return backOut(prog(p, at, len));
}

/**
 * 한 줄 맞추기 — 글자가 칸보다 길면 줄을 바꾸지 않고 작게 줄인다 (12/24 Jin "줄바뀜 한 번 더 체크").
 * 부모 칸 너비를 재서 넘치면 그만큼 scale. 부모는 너비가 정해져 있어야 한다(글자에 맞춰 줄어드는 칸이면 안 됨).
 */
function Fit({ children, origin = 'center' }: { children: React.ReactNode; origin?: 'left' | 'center' }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      const box = el?.parentElement;
      if (!el || !box) return;
      const cs = getComputedStyle(box);
      const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const need = el.offsetWidth;
      setK(need > avail && avail > 0 ? avail / need : 1);
    };
    measure();
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return (
    <span
      ref={ref}
      className="inline-block whitespace-nowrap"
      style={{ transform: k < 1 ? `scale(${k})` : undefined, transformOrigin: `${origin} center` }}
    >
      {children}
    </span>
  );
}

/** 한 줄짜리 글 칸 — 칸 너비는 부모(열)를 꽉 채우고, 글이 길면 Fit 이 줄인다 */
function FitLine({ as: Tag = 'p', left, className = '', style, children }: { as?: 'p' | 'h1' | 'h2' | 'div'; left?: boolean; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <Tag className={`w-full flex ${left ? 'justify-start' : 'justify-center'} ${className}`} style={style}>
      <Fit origin={left ? 'left' : 'center'}>{children}</Fit>
    </Tag>
  );
}

// ── 장면별 그림 (원 안) ─────────────────────────────────────
function E({ ch, x, y, size, style }: { ch: string; x: number; y: number; size: number; style?: React.CSSProperties }) {
  return (
    <span
      className="absolute leading-none select-none"
      style={{ left: `${x}%`, top: `${y}%`, fontSize: `${size}vmin`, transform: 'translate(-50%, -50%)', ...style }}
    >
      {ch}
    </span>
  );
}

function Fishing({ p }: { p: number }) {
  const rise1 = easeOut(prog(p, 1200, 1400));
  const insectY = 92 - rise1 * 50 + Math.sin(p / 260) * (rise1 > 0.98 ? 3 : 0);
  const insectX = 62 + Math.sin(p / 380) * 4 * rise1;
  const rodTilt = -18 + Math.sin(p / 500) * 6 - rise1 * 14;
  const splash = prog(p, 1250, 700);
  return (
    <>
      {/* 물 */}
      <div className="absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-b from-sky-400/80 to-blue-700" />
      {[0, 1, 2].map((i) => (
        <E key={i} ch="🌊" x={((i * 40 + p / 40) % 120) - 10} y={70} size={8} style={{ opacity: 0.85 }} />
      ))}
      {/* 낚싯줄 */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1="36" y1="20" x2={insectX} y2={insectY - 7} stroke="white" strokeWidth="0.6" />
      </svg>
      <E ch="🎣" x={26} y={26} size={17} style={{ transform: `translate(-50%,-50%) rotate(${rodTilt}deg)` }} />
      <E ch="🪲" x={insectX} y={insectY} size={13} style={{ transform: `translate(-50%,-50%) rotate(${Math.sin(p / 200) * 12}deg)` }} />
      {splash > 0 && splash < 1 && (
        <E ch="💦" x={62} y={68 - splash * 12} size={9 + splash * 5} style={{ opacity: 1 - splash }} />
      )}
      {p > 2700 && <E ch="✨" x={78} y={30} size={7} style={{ opacity: 0.5 + 0.5 * Math.sin(p / 180) }} />}
    </>
  );
}

function House({ p }: { p: number }) {
  const drop = pop(p, 300, 800);
  const crawl = easeOut(prog(p, 1300, 2500));
  const into = prog(p, 3800, 600);
  return (
    <>
      <div className="absolute inset-x-0 bottom-0 h-[26%] bg-gradient-to-b from-amber-700 to-amber-950" />
      {[12, 30, 72, 88].map((x, i) => (
        <E key={x} ch="🌱" x={x} y={74} size={6 * pop(p, 4300 + i * 120, 500)} />
      ))}
      <E ch="🏠" x={60} y={-20 + drop * 72} size={26} />
      <E
        ch="🐛"
        x={8 + crawl * 40}
        y={68}
        size={13 * (1 - into * 0.8)}
        style={{ opacity: 1 - into, transform: `translate(-50%,-50%) scaleY(${1 + Math.sin(p / 120) * 0.12})` }}
      />
      {into > 0.6 && <E ch="✨" x={60} y={36} size={9 * pop(p, 4200, 500)} />}
      {into > 0.6 && <E ch="💛" x={74} y={24 - (p % 1200) / 60} size={6} style={{ opacity: 1 - (p % 1200) / 1200 }} />}
    </>
  );
}

function Exhibit({ p }: { p: number }) {
  const bugs = [
    { ch: '🦋', x: 30, y: 32 },
    { ch: '🪲', x: 70, y: 32 },
    { ch: '🐞', x: 70, y: 70 },
    { ch: '🦗', x: 30, y: 70 },
  ];
  const step = Math.floor(Math.max(0, p - 600) / 1300) % bugs.length;
  const local = (Math.max(0, p - 600) % 1300) / 1300;
  const from = bugs[step];
  const to = bugs[(step + 1) % bugs.length];
  const m = easeOut(clamp((local - 0.55) / 0.45));
  const gx = from.x + (to.x - from.x) * m;
  const gy = from.y + (to.y - from.y) * m;
  return (
    <>
      {bugs.map((b, i) => {
        const near = Math.hypot(b.x - gx, b.y - gy) < 10;
        const s = pop(p, 200 + i * 120, 500) * (near ? 1.55 : 1);
        return <E key={b.ch} ch={b.ch} x={b.x} y={b.y} size={11 * s} style={{ filter: near ? 'drop-shadow(0 0 2vmin #fde68a)' : undefined }} />;
      })}
      {p > 600 && <E ch="🔍" x={gx + 7} y={gy + 7} size={15} />}
    </>
  );
}

function Touch({ p }: { p: number }) {
  const walk = (p % 3200) / 3200;
  const bx = 28 + walk * 44;
  const by = 46 - Math.sin(walk * Math.PI) * 10;
  return (
    <>
      <E ch="🖐️" x={50} y={62} size={40 * pop(p, 200, 700)} />
      {p > 700 && (
        <E ch="🪲" x={bx} y={by} size={11} style={{ transform: `translate(-50%,-50%) rotate(${90 + Math.sin(p / 150) * 10}deg)` }} />
      )}
      {[0, 1, 2].map((i) => {
        const k = ((p + i * 700) % 2100) / 2100;
        if (p < 1200) return null;
        return <E key={i} ch="💕" x={30 + i * 20} y={34 - k * 26} size={5 + k * 2} style={{ opacity: 1 - k }} />;
      })}
    </>
  );
}

// ── ⚔️ 곤충 AI 배틀 = 아이들이 만든 카드를 잔뜩 (12/24 Jin "만든 곤충들 카드사진을 많이 띄워줘") ──
type WallCard = { id: string; name: string; src: string };
/** 인터넷이 없거나 아직 카드가 적을 때 쓰는 예시 카드 (우리 public/ 그림) */
const SAMPLE_CARDS: WallCard[] = [
  { id: 's1', name: '슈퍼 매가 사마귀', src: '/promo/card-2.jpg' },
  { id: 's2', name: '왕턱이', src: '/bots/stag.jpg' },
  { id: 's3', name: '무당벌레', src: '/promo/card-1.jpg' },
  { id: 's4', name: '날쌘 사마귀', src: '/bots/mantis.jpg' },
  { id: 's5', name: '팔랑나비', src: '/bots/butterfly.jpg' },
  { id: 's6', name: '사슴벌레', src: '/series/insect.jpg' },
  { id: 's7', name: '합체곤충 키메라', src: '/bots/boss.jpg' },
];
const WALL_MAX = 18;

/** 최근 곤충 카드 그림 — 🛝 로라바운스 아이 것만 (12/25 Jin "여기 로라바운스만"). 그림은 기기에 저장(lib/image-cache) → 한 번 받으면 인터넷이 끊겨도 나온다. */
async function loadWallCards(): Promise<WallCard[]> {
  try {
    const worlds = await loadWorldMap();
    // 쿼리에서 로라바운스 번호 아이만 (번호 범위를 아직 안 넣었으면 0장 → 예시 카드)
    const { data, error } = await filterWorldQuery(supabase.from('insects').select('id, player_id, nickname'), worlds, 'lora')
      .order('created_at', { ascending: false })
      .limit(WALL_MAX);
    if (error) throw error;
    const pick = data || [];
    const imgs = await loadInsectImages(pick.map((r: any) => r.id));
    return pick.filter((r: any) => imgs.has(r.id)).map((r: any) => ({ id: r.id, name: r.nickname || '곤충', src: imgs.get(r.id) as string }));
  } catch {
    return [];
  }
}

// ── 🏆 로라바운스 지금 순위 TOP 10 (12/25 Jin) ──────────────────
// /live?venue=lora 와 같은 기준: 장소 시작(12/25 0시)부터 · 로라바운스 번호 아이만 · 아이별 최고 점수.
// 실패하면 앞에 받은 순위를 그대로 보여준다(인터넷이 잠깐 끊겨도 영상은 계속).
type RankRow = { player_id: string; insect_id: string; nickname: string; kid: string; level: number; score: number; src?: string };
const RANK_SHOW = 10;
const RANK_REFRESH_MS = 90_000;

async function loadLoraRanking(): Promise<RankRow[] | null> {
  try {
    const worlds = await loadWorldMap();
    let q = supabase
      .from('battles')
      .select('player_id, insect_id, score, insects!battles_insect_id_fkey(nickname, level)')
      .gte('created_at', worldSeasonFrom('lora'));
    q = filterWorldQuery(q, worlds, 'lora'); // 쿼리에서 로라바운스 아이만 (일산 기록에 밀려 잘리지 않게)
    const { data, error } = await q.order('score', { ascending: false }).limit(1000);
    if (error) throw error;
    const best = new Map<string, RankRow>();
    (data || []).forEach((r: any) => {
      const cur = best.get(r.player_id);
      if (!cur || r.score > cur.score) {
        best.set(r.player_id, {
          player_id: r.player_id,
          insect_id: r.insect_id,
          nickname: r.insects?.nickname || '이름없음',
          kid: '',
          level: r.insects?.level ?? 1,
          score: Math.round(r.score),
        });
      }
    });
    const ranked = Array.from(best.values()).sort((a, b) => b.score - a.score).slice(0, RANK_SHOW);
    const [kids, imgs] = await Promise.all([loadKidNames(ranked.map((r) => r.player_id)), loadInsectImages(ranked.slice(0, 3).map((r) => r.insect_id))]);
    ranked.forEach((r) => {
      r.kid = kids.get(r.player_id) || '';
      r.src = imgs.get(r.insect_id);
    });
    return ranked;
  } catch {
    return null;
  }
}

const MEDAL = ['🥇', '🥈', '🥉'];
const PODIUM_TONE = ['border-amber-300', 'border-slate-200', 'border-orange-400'];

function RankingScene({ p, rows, wide, ratio }: { p: number; rows: RankRow[]; wide: boolean; ratio: number }) {
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  // 시상대 순서 2위 · 1위 · 3위, 3위 → 2위 → 1위 순서로 톡
  const order = [1, 0, 2].filter((i) => top[i]);
  const at = (i: number) => 900 + (2 - i) * 450;
  // 4:3 처럼 덜 넓은 가로 화면은 카드·줄을 조금 작게 (양 끝에 안 붙게)
  const snug = wide && ratio < 1.55;
  const cardW = wide ? (snug ? 16 : 20) : 24;
  return (
    <div className="flex flex-col items-center text-center px-[4vmin]" style={{ width: '100vw', marginTop: wide ? '2vmin' : 0 }}>
      <FitLine as="div" className="font-black text-amber-300 card-font-title" style={{ fontSize: '4.6vmin', ...rise(p, 0) }}>
        🛝 {VENUE}
      </FitLine>
      <FitLine as="h2" className="font-black leading-[1.1] text-white card-font tracking-tight drop-shadow-[0_0.6vmin_0_rgba(0,0,0,0.35)]" style={{ fontSize: wide ? '9vmin' : '10vmin', ...rise(p, 250, 6) }}>
        🏆 지금 랭킹 TOP 10
      </FitLine>
      {rows.length === 0 ? (
        <div className="mt-[6vmin] flex flex-col items-center" style={{ opacity: pop(p, 800, 600) }}>
          <span style={{ fontSize: '22vmin', transform: `translateY(${-Math.abs(Math.sin(p / 380)) * 3}vmin)` }} className="leading-none">
            👑
          </span>
          <FitLine className="mt-[3vmin] font-black text-amber-200 card-font" style={{ fontSize: '6vmin' }}>
            아직 기록이 없어!
          </FitLine>
          <FitLine className="mt-[1vmin] font-black text-white card-font" style={{ fontSize: '7vmin' }}>
            첫 번째 1위가 되어 봐! 💪
          </FitLine>
        </div>
      ) : (
        <div className={`mt-[2.4vmin] flex ${wide ? 'flex-row items-center gap-[5vmin]' : 'flex-col items-center gap-[3vmin]'}`}>
          {/* 1~3위 카드 */}
          <div className="flex items-end justify-center gap-[2.4vmin]">
            {order.map((i) => {
              const r = top[i];
              const k = pop(p, at(i), 650);
              const w = i === 0 ? cardW * 1.2 : cardW;
              return (
                <div key={r.player_id} className="flex flex-col items-center" style={{ width: `${w}vmin`, opacity: clamp(k), transform: `scale(${k})`, transformOrigin: 'bottom center' }}>
                  <span className="leading-none" style={{ fontSize: i === 0 ? '8vmin' : '6vmin', transform: i === 0 ? `translateY(${-Math.abs(Math.sin(p / 420)) * 1.2}vmin)` : undefined }}>
                    {i === 0 ? '👑' : MEDAL[i]}
                  </span>
                  <div
                    className={`relative mt-[0.6vmin] w-full overflow-hidden rounded-[1.6vmin] border-[0.7vmin] ${PODIUM_TONE[i]} bg-black/40 ${i === 0 ? 'aura-gold' : ''}`}
                    style={{ height: `${w * 1.25}vmin` }}
                  >
                    {r.src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.src} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center" style={{ fontSize: `${w * 0.45}vmin` }}>
                        🐞
                      </span>
                    )}
                    <span className="absolute left-[0.8vmin] top-[0.8vmin] rounded-full bg-black/70 px-[1.2vmin] py-[0.2vmin] font-black text-white card-font-title" style={{ fontSize: '2.6vmin' }}>
                      {i + 1}위
                    </span>
                  </div>
                  <div className="mt-[0.8vmin] w-full">
                    <FitLine className="font-black text-white card-font" style={{ fontSize: i === 0 ? '3.6vmin' : '3vmin' }}>
                      🐞 {r.nickname}
                    </FitLine>
                    {r.kid && r.kid !== r.nickname && (
                      <FitLine className="font-bold text-slate-200" style={{ fontSize: '2.3vmin' }}>
                        👦 {r.kid}
                      </FitLine>
                    )}
                    <FitLine className="font-black text-amber-200 card-font" style={{ fontSize: '2.6vmin' }}>
                      LV.{r.level} · {r.score.toLocaleString()}점
                    </FitLine>
                  </div>
                </div>
              );
            })}
          </div>
          {/* 4~10위 줄 */}
          {rest.length > 0 && (
            <div className="flex flex-col gap-[0.9vmin]" style={{ width: wide ? (snug ? '54vmin' : '58vmin') : '84vmin' }}>
              {rest.map((r, j) => {
                const rank = j + 4;
                return (
                  <div
                    key={r.player_id}
                    className="flex items-center gap-[1.6vmin] rounded-[1.4vmin] bg-white/10 border-[0.3vmin] border-white/25 px-[1.8vmin] py-[0.7vmin]"
                    style={slideIn(p, 2600 + j * 220)}
                  >
                    <span className="w-[6.5vmin] flex-none text-left font-black text-amber-300 card-font-title" style={{ fontSize: '3.4vmin' }}>
                      {rank}위
                    </span>
                    <div className="min-w-0 flex-1 text-left">
                      <FitLine left className="font-black text-white card-font" style={{ fontSize: '3.2vmin' }}>
                        🐞 {r.nickname}
                        {r.kid && r.kid !== r.nickname ? <span className="ml-[1.2vmin] font-bold text-slate-300" style={{ fontSize: '2.3vmin' }}>👦 {r.kid}</span> : null}
                      </FitLine>
                    </div>
                    <span className="flex-none font-black text-amber-200 card-font" style={{ fontSize: '2.8vmin' }}>
                      LV.{r.level} · {r.score.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function WallRow({ cards, p, dir, y, w }: { cards: WallCard[]; p: number; dir: 1 | -1; y: number; w: number }) {
  const gap = 2.6;
  const step = w + gap;
  const total = cards.length * step;
  // 화면(가로 최대 약 180vmin)을 늘 채우게 카드 줄을 여러 번 이어 붙인다
  const copies = Math.max(2, Math.ceil(220 / total) + 1);
  const shift = ((p / 1000) * 9 * dir) % total;
  const base = dir === 1 ? -total + shift : shift;
  const list = Array.from({ length: copies }).flatMap(() => cards);
  return (
    <div className="absolute left-0" style={{ top: `${y}%`, transform: `translateX(${base}vmin)` }}>
      {list.map((c, i) => {
        const k = pop(p, 300 + (i % cards.length) * 70, 500);
        return (
          <div key={i} className="absolute" style={{ left: `${i * step}vmin`, width: `${w}vmin`, transform: `scale(${k}) rotate(${((i % 3) - 1) * 3}deg)`, opacity: clamp(k) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={c.src}
              alt=""
              className="block w-full rounded-[1.4vmin] object-cover border-[0.55vmin] border-amber-300 shadow-[0_0.8vmin_2.4vmin_rgba(0,0,0,0.6)]"
              style={{ height: `${w * 1.25}vmin` }}
            />
            <span className="mt-[0.6vmin] block truncate text-center font-bold text-white card-font" style={{ fontSize: '2.4vmin' }}>
              {c.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function CardWallScene({ scene, n, p, cards, wide }: { scene: Scene; n: number; p: number; cards: WallCard[]; wide: boolean }) {
  // 가로 화면 = 2줄, 세로 화면 = 3줄 (카드가 적으면 같은 카드를 줄마다 다시 씀)
  const rowsN = wide ? 2 : 3;
  const per = Math.ceil(cards.length / rowsN);
  const rows = Array.from({ length: rowsN }).map((_, i) => (cards.length >= rowsN * 3 ? cards.slice(i * per, (i + 1) * per) : cards));
  const w = wide ? 18 : 24;
  return (
    <div className="absolute inset-0">
      <div className={`absolute inset-x-0 ${wide ? 'top-[9%]' : 'top-[12%]'} flex flex-col items-center text-center px-[4vmin]`}>
        <FitLine as="div">
        <span className="inline-flex items-center gap-[2vmin]">
          <span
            className="rounded-full bg-white px-[2.2vmin] py-[0.5vmin] font-black text-slate-900 card-font-title"
            style={{ fontSize: '3.6vmin', opacity: pop(p, 100, 500), transform: `scale(${pop(p, 100, 500)})` }}
          >
            체험 {n}
          </span>
          <h2 className="font-black leading-[1.05] text-white card-font tracking-tight drop-shadow-[0_0.6vmin_0_rgba(0,0,0,0.35)]" style={{ fontSize: '9vmin', ...rise(p, 250) }}>
            {scene.emoji} {scene.title}
          </h2>
        </span>
        </FitLine>
        <FitLine className="mt-[0.8vmin] font-bold text-amber-200 card-font" style={{ fontSize: '4.4vmin', ...rise(p, 700) }}>
          {scene.line}
        </FitLine>
        {scene.sub && (
          <FitLine className="mt-[0.4vmin] font-black text-white card-font" style={{ fontSize: '3.4vmin', ...rise(p, 1200) }}>
            🃏 {scene.sub}
          </FitLine>
        )}
      </div>
      {rows.map((row, i) => (
        <WallRow key={i} cards={row} p={p} dir={i % 2 ? -1 : 1} y={wide ? 33 + i * 28 : 30 + i * 21} w={w} />
      ))}
    </div>
  );
}

const CONFETTI = Array.from({ length: 26 }).map((_, i) => ({
  x: (i * 37) % 100,
  delay: (i * 211) % 2400,
  speed: 2400 + ((i * 97) % 1400),
  ch: ['🎉', '✨', '⭐', '🎊'][i % 4],
}));

// ── 장면 화면 ───────────────────────────────────────────────
function Illustration({ scene, p, size }: { scene: Scene; p: number; size: number }) {
  const k = pop(p, 0, 700);
  return (
    <div
      className="relative flex-none overflow-hidden rounded-full border-[0.9vmin] border-white/90 bg-white/10 shadow-[0_0_6vmin_rgba(255,255,255,0.15)]"
      style={{ width: `${size}vmin`, height: `${size}vmin`, transform: `scale(${0.6 + 0.4 * k})`, opacity: clamp(k * 1.5) }}
    >
      {scene.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={scene.photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
      ) : scene.key === 'fishing' ? (
        <Fishing p={p} />
      ) : scene.key === 'house' ? (
        <House p={p} />
      ) : scene.key === 'exhibit' ? (
        <Exhibit p={p} />
      ) : scene.key === 'touch' ? (
        <Touch p={p} />
      ) : null}
    </div>
  );
}

function ExperienceScene({ scene, n, p, wide, ratio }: { scene: Scene; n: number; p: number; wide: boolean; ratio: number }) {
  // 4:3 처럼 덜 넓은 화면은 원을 줄여서 글 자리를 넓힌다
  const C = wide && ratio < 1.6 ? 42 : 52;
  const left = wide;
  return (
    <div className={`flex items-center justify-center gap-[6vmin] px-[6vmin] ${wide ? 'flex-row' : 'flex-col'}`}>
      <Illustration scene={scene} p={p} size={C} />
      <div
        className={`flex flex-col ${wide ? 'items-start text-left' : 'items-center text-center'}`}
        style={{ width: wide ? `calc(100vw - ${C + 18}vmin)` : 'calc(100vw - 10vmin)' }}
      >
        <span
          className="rounded-full bg-white px-[2.4vmin] py-[0.6vmin] font-black text-slate-900 card-font-title"
          style={{ fontSize: '4.2vmin', opacity: pop(p, 200, 500), transform: `scale(${pop(p, 200, 500)})` }}
        >
          체험 {n}
        </span>
        <FitLine
          as="h2"
          left={left}
          className="mt-[2vmin] font-black leading-[1.15] text-white card-font tracking-tight drop-shadow-[0_0.6vmin_0_rgba(0,0,0,0.35)]"
          style={{ fontSize: wide ? '13vmin' : '11vmin', ...slideIn(p, 350) }}
        >
          {scene.emoji} {scene.title}
        </FitLine>
        {scene.line && (
          <FitLine left={left} className="mt-[2.4vmin] font-bold text-amber-200 card-font" style={{ fontSize: '5.4vmin', ...rise(p, 900) }}>
            {scene.line}
          </FitLine>
        )}
        {scene.sub && (
          <FitLine left={left} className="mt-[1.2vmin] font-semibold text-white/85 card-font" style={{ fontSize: '4.2vmin', ...rise(p, 1400) }}>
            {scene.sub}
          </FitLine>
        )}
      </div>
    </div>
  );
}

function IntroScene({ p, wide }: { p: number; wide: boolean }) {
  const items = SCENES.filter((s) => s.key !== 'intro' && !s.part);
  return (
    <div className="flex flex-col items-center text-center px-[5vmin]" style={{ width: '100vw' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BRAND.mark.white} alt="" style={{ height: wide ? '18vmin' : '22vmin', width: 'auto', transform: `scale(${pop(p, 0, 800)}) rotate(${Math.sin(p / 700) * 4}deg)` }} />
      <span
        className="mt-[2vmin] rounded-full bg-amber-400 px-[3vmin] py-[0.8vmin] font-black text-slate-900 card-font-title"
        style={{ fontSize: '5vmin', ...rise(p, 500) }}
      >
        🛝 {VENUE}
      </span>
      <FitLine as="h1" className="mt-[2vmin] font-black text-white card-font tracking-tight drop-shadow-[0_0.6vmin_0_rgba(0,0,0,0.35)]" style={{ fontSize: '12vmin', ...rise(p, 900, 8) }}>
        곤충본부 곤충 체험!
      </FitLine>
      <FitLine className="mt-[1vmin] font-bold text-emerald-200 card-font" style={{ fontSize: '5vmin', ...rise(p, 1400) }}>
        오늘 여기서 할 수 있는 것
      </FitLine>
      {/* 가로 화면 = 한 줄(넘치면 줄임) · 세로 화면 = 두 줄 */}
      <Chips wide={wide}>
        {items.map((s, i) => {
          const k = pop(p, 1900 + i * 260, 500);
          return (
            <div
              key={s.key}
              className="flex flex-col items-center rounded-[2.4vmin] bg-white/12 border-[0.4vmin] border-white/40 px-[2vmin] py-[1.4vmin]"
              style={{ opacity: clamp(k), transform: `scale(${k}) translateY(${Math.sin(p / 300 + i) * 0.6}vmin)`, minWidth: '17vmin' }}
            >
              <span style={{ fontSize: '8vmin' }} className="leading-none">
                {s.emoji}
              </span>
              <span className="mt-[0.8vmin] font-bold text-white card-font" style={{ fontSize: '2.8vmin', whiteSpace: 'nowrap' }}>
                {s.key === 'prize' ? '랭킹 선물' : s.title}
              </span>
            </div>
          );
        })}
      </Chips>
    </div>
  );
}

function Chips({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  if (!wide) return <div className="mt-[3vmin] flex flex-wrap justify-center gap-[2.4vmin]">{children}</div>;
  return (
    <FitLine as="div" className="mt-[3vmin]">
      <span className="inline-flex gap-[2.4vmin]">{children}</span>
    </FitLine>
  );
}

function PrizeScene({ p, wide }: { p: number; wide: boolean }) {
  const bounce = Math.abs(Math.sin(p / 380)) * 3;
  return (
    <>
      {CONFETTI.map((c, i) => {
        if (p < c.delay) return null;
        const k = ((p - c.delay) % c.speed) / c.speed;
        return (
          <span
            key={i}
            className="absolute leading-none"
            style={{ left: `${c.x}%`, top: `${-8 + k * 116}%`, fontSize: '4.5vmin', transform: `rotate(${k * 540}deg)`, opacity: 0.9 }}
          >
            {c.ch}
          </span>
        );
      })}
      <div className={`relative flex items-center justify-center gap-[6vmin] px-[6vmin] ${wide ? 'flex-row' : 'flex-col'}`}>
        <div className="relative flex-none" style={{ width: '44vmin', height: '44vmin' }}>
          <div
            className="absolute inset-0 rounded-full"
            style={{
              background: 'conic-gradient(from 0deg, rgba(253,224,71,0.0), rgba(253,224,71,0.55), rgba(253,224,71,0.0), rgba(253,224,71,0.55), rgba(253,224,71,0.0))',
              transform: `rotate(${p / 18}deg) scale(${pop(p, 0, 700)})`,
            }}
          />
          <E ch="🎁" x={50} y={52} size={30 * pop(p, 200, 800)} style={{ transform: `translate(-50%, calc(-50% - ${bounce}vmin))` }} />
          <E ch="🏆" x={82} y={22} size={11 * pop(p, 900, 500)} />
        </div>
        <div
          className={`flex flex-col ${wide ? 'items-start text-left' : 'items-center text-center'}`}
          style={{ width: wide ? `calc(100vw - ${44 + 18}vmin)` : 'calc(100vw - 10vmin)' }}
        >
          <span
            className="rounded-full bg-white px-[3vmin] py-[0.8vmin] font-black text-rose-600 card-font-title"
            style={{ fontSize: '6vmin', opacity: pop(p, 300, 500), transform: `scale(${pop(p, 300, 500)})` }}
          >
            📅 {PRIZE_UNTIL}
          </span>
          <FitLine left={wide} className="mt-[2.4vmin] font-bold text-white card-font" style={{ fontSize: '5.4vmin', ...rise(p, 800) }}>
            🛝 {VENUE} 곤충 AI 배틀
          </FitLine>
          <FitLine
            as="h2"
            left={wide}
            className="mt-[1vmin] font-black leading-[1.15] text-amber-300 card-font tracking-tight drop-shadow-[0_0.7vmin_0_rgba(0,0,0,0.4)]"
            style={{ fontSize: wide ? '12vmin' : '11vmin', ...slideIn(p, 1200) }}
          >
            랭킹 10위 안에 들면
          </FitLine>
          <h2
            className="font-black leading-[1.15] text-white card-font tracking-tight drop-shadow-[0_0.7vmin_0_rgba(0,0,0,0.4)]"
            style={{ fontSize: wide ? '15vmin' : '13vmin', transform: `scale(${pop(p, 1900, 700)})`, transformOrigin: wide ? 'left center' : 'center' }}
          >
            🎁 선물!
          </h2>
          <FitLine left={wide} className="mt-[2vmin] font-bold text-amber-100 card-font" style={{ fontSize: '4.2vmin', ...rise(p, 2800) }}>
            지금 바로 도전해 봐! 💪
          </FitLine>
        </div>
      </div>
    </>
  );
}

// 안내 종이 한 장 — 위 띠·아래 진행 칸 사이에 꽉 차게, 톡 커지며 들어와서 아주 천천히 다가옴
function PosterScene({ src, p, ms }: { src: string; p: number; ms: number }) {
  const zoom = 0.9 + 0.1 * backOut(prog(p, 0, 700)) + 0.03 * (p / ms);
  return (
    <div className="relative flex items-center justify-center" style={{ height: 'min(75vh, 127vw)', aspectRatio: '1414 / 2000' }}>
      <div
        className="absolute rounded-full"
        style={{
          inset: '-12%',
          background: 'radial-gradient(circle, rgba(253,224,71,0.35), rgba(253,224,71,0) 65%)',
          transform: `scale(${1 + 0.05 * Math.sin(p / 500)})`,
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="relative h-full w-full rounded-[1.2vmin] bg-white object-contain shadow-[0_2vmin_6vmin_rgba(0,0,0,0.55)]"
        style={{ transform: `scale(${zoom})`, opacity: prog(p, 0, 300) }}
      />
    </div>
  );
}

// ── 페이지 ──────────────────────────────────────────────────
export default function LoraPromoPage() {
  const [raw, setT] = useState(0);
  const t = raw % LOOP_MS;
  const loopN = Math.floor(raw / LOOP_MS);
  const [render, setRender] = useState(false);
  const [wide, setWide] = useState(true);
  const [ratio, setRatio] = useState(16 / 9);
  const [hint, setHint] = useState(true);
  const [wallCards, setWallCards] = useState<WallCard[]>(SAMPLE_CARDS);
  const [ranking, setRanking] = useState<RankRow[]>([]);

  useEffect(() => {
    const isRender = new URLSearchParams(window.location.search).get('render') === '1';
    setRender(isRender);
    const onSize = () => {
      setWide(window.innerWidth >= window.innerHeight * 1.05);
      setRatio(window.innerWidth / window.innerHeight);
    };
    onSize();
    window.addEventListener('resize', onSize);
    let raf = 0;
    if (isRender) {
      (window as any).__loopMs = LOOP_MS;
      (window as any).__scenes = SCENES.map((x) => [x.key, x.ms]);
      (window as any).__seek = (ms: number) =>
        new Promise<void>((resolve) => {
          setT(Math.max(0, ms));
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    } else {
      const start = performance.now();
      const tick = (now: number) => {
        setT(now - start);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    // 아이들 카드 (render=1 은 예시 카드만 — MP4 가 늘 같게). 적으면 예시 카드로 채운다.
    if (!isRender || new URLSearchParams(window.location.search).get('cards') === 'live') {
      void loadWallCards().then((real) => {
        if (real.length) setWallCards(real.length >= 10 ? real : [...real, ...SAMPLE_CARDS].slice(0, 10));
      });
    }
    // 🏆 로라바운스 순위 — 처음 한 번 + 1분 30초마다 (실패하면 앞 순위 그대로). render=1 은 ?cards=live 일 때만.
    let rankTimer = 0;
    if (!isRender || new URLSearchParams(window.location.search).get('cards') === 'live') {
      const pull = () => void loadLoraRanking().then((r) => r && setRanking(r));
      pull();
      if (!isRender) rankTimer = window.setInterval(pull, RANK_REFRESH_MS);
    }
    const hintTimer = window.setTimeout(() => setHint(false), 8000);
    return () => {
      window.clearInterval(rankTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onSize);
      window.clearTimeout(hintTimer);
    };
  }, []);

  useWakeLock(!render);

  const { scene, index, p } = useMemo(() => {
    let acc = 0;
    for (let i = 0; i < SCENES.length; i++) {
      if (t < acc + SCENES[i].ms) return { scene: SCENES[i], index: i, p: t - acc };
      acc += SCENES[i].ms;
    }
    return { scene: SCENES[0], index: 0, p: 0 };
  }, [t]);

  const fade = Math.min(prog(p, 0, 350), 1 - prog(p, scene.ms - 400, 400));
  const n = index; // intro 가 0번이라 체험 1 = index 1

  const toggleFull = () => {
    if (render) return;
    setHint(false);
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } catch {
      /* 전체 화면이 안 되는 기기 */
    }
  };

  return (
    <main
      onClick={toggleFull}
      className="fixed inset-0 overflow-hidden text-white select-none card-font"
      style={{ background: `linear-gradient(180deg, ${scene.bg[0]}, ${scene.bg[1]})`, cursor: hint ? 'pointer' : 'none' }}
    >
      {/* 둥둥 떠다니는 빛 */}
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="absolute rounded-full"
          style={{
            width: '46vmin',
            height: '46vmin',
            left: `${10 + i * 25 + Math.sin(t / 2600 + i) * 6}%`,
            top: `${20 + Math.cos(t / 3100 + i * 2) * 25}%`,
            background: 'radial-gradient(circle, rgba(255,255,255,0.10), rgba(255,255,255,0) 70%)',
            transform: 'translate(-50%,-50%)',
          }}
        />
      ))}

      {/* 위 띠 */}
      <header className="absolute top-0 inset-x-0 flex items-center justify-between px-[3vmin] py-[2vmin] z-10">
        <span className="rounded-full bg-black/35 px-[2.2vmin] py-[0.8vmin] font-black card-font-title" style={{ fontSize: '3.6vmin' }}>
          🛝 {VENUE}
        </span>
        <span className="flex items-center gap-[1.2vmin] rounded-full bg-black/35 px-[2.2vmin] py-[0.6vmin] font-black card-font-title" style={{ fontSize: '3.6vmin' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.mark.white} alt="" style={{ height: '4.6vmin', width: 'auto' }} />
          곤충본부
        </span>
      </header>

      {/* 장면 */}
      <section className="absolute inset-0 flex items-center justify-center" style={{ opacity: fade }}>
        {scene.key === 'intro' ? (
          <IntroScene p={p} wide={wide} />
        ) : scene.key === 'battle' ? (
          <CardWallScene scene={scene} n={n} p={p} cards={wallCards} wide={wide} />
        ) : scene.key === 'transform' ? (
          <TransformShow key={`t-${loopN}`} pairs={SHOW_PAIRS} only="pairs" embedded />
        ) : scene.key === 'compare' ? (
          <TransformShow key={`c-${loopN}`} pairs={SHOW_PAIRS} only="compare" embedded />
        ) : scene.poster ? (
          <PosterScene key={scene.key} src={scene.poster} p={p} ms={scene.ms} />
        ) : scene.key === 'ranking' ? (
          <RankingScene p={p} rows={ranking} wide={wide} ratio={ratio} />
        ) : scene.key === 'prize' ? (
          <PrizeScene p={p} wide={wide} />
        ) : (
          <ExperienceScene key={scene.key} scene={scene} n={n} p={p} wide={wide} ratio={ratio} />
        )}
      </section>

      {/* 아래 진행 칸 */}
      <footer className="absolute bottom-[2.4vmin] inset-x-0 flex justify-center gap-[1.4vmin] z-10">
        {SCENES.slice(1).filter((s) => !s.part).map((s) => {
          const on = s.key === scene.key || s.key === scene.part;
          return (
            <span
              key={s.key}
              className={`flex items-center justify-center rounded-full ${on ? 'bg-white' : 'bg-white/20'}`}
              style={{ width: on ? '9vmin' : '6vmin', height: '6vmin', fontSize: on ? '4.2vmin' : '3.2vmin', transition: render ? undefined : 'all 0.3s' }}
            >
              {s.emoji}
            </span>
          );
        })}
      </footer>

      {hint && !render && (
        <div className="absolute bottom-[11vmin] inset-x-0 flex justify-center z-20 pointer-events-none">
          <span className="rounded-full bg-black/70 px-[3vmin] py-[1vmin] font-bold" style={{ fontSize: '3vmin' }}>
            👆 화면을 누르면 전체 화면 (한 번 더 누르면 원래대로)
          </span>
        </div>
      )}

      {/* 글씨 미리 받기 — 한글 글씨체는 글자 묶음별로 나뉘어 있어서, 늦게 나오는 제목 글자('틀' 등)가 처음엔 □ 로 보일 수 있다.
          처음에 모든 문구를 안 보이게 한 번 그려 두면 글자 묶음을 다 받아 두고, 그 뒤엔 인터넷이 끊겨도 된다. */}
      <div aria-hidden className="absolute -left-[9999px] top-0 opacity-0 pointer-events-none">
        <span className="card-font-title">{ALL_TEXT}</span>
        <span className="card-font">{ALL_TEXT}</span>
      </div>

      {/* 그림 미리 받기 */}
      <div className="hidden">
        {IMAGES.map((src) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt="" />
        ))}
      </div>
    </main>
  );
}

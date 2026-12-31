'use client';

// 📸 엽서 사진 — 내가 만든 곤충이랑 같이 찍기 (2026-12-02 Jin, 부산 촬영부스)
//
// 초록 화면 앞에서 아이를 찍으면 → 초록을 지우고(lib/chroma-key) → 그 아이 곤충(곤충만 오린 것, lib/cutout)과
// 합쳐 → 캐논 셀피 **엽서 용지(100×148mm)** 크기 JPG → Canon PRINT 앱에서 엽서 크기로 뽑는다 (셀피 카드와 같은 길).
//
// - 카메라 화면이 **곧 엽서 미리보기**다. **📺 큰 화면**을 누르면 모니터에 꽉 차게 → 아이가 자기 모습을 보면서
//   세로/가로·배경을 직접 고른다 (노트북+웹캠을 모니터에 연결하거나, 폰 화면을 TV 로 미러링).
// - 배경: 내 카드 흐리게(기본) · 내 카드 그대로 · 출신지 5곳 + 번개 (lib/photo-backgrounds).
// - 찍은 뒤 손가락(마우스)으로 아이·곤충을 끌어 옮기고, 두 손가락으로 크기. 버튼으로도 된다.
// - ☁️ 보호자 동의를 받고 찍으므로 **엽서를 서버에 보관**한다(/api/booth-photo, 화면에서는 못 읽는 표).
//   다른 기기(직원 폰)에서 같은 아이를 열면 "보관된 엽서" 에 떠서 바로 셀피로 보낼 수 있다. 동의 안 하면 ☁️ 끄기.
//
// 크기: 엽서 세로 1200×1776 (100×148mm ≈ 305dpi) / 가로 1776×1200.
// 셀피 테두리 없음 인쇄는 가장자리 1~2mm 가 잘린다 → 글자는 가장자리에서 4mm 안쪽에만.

import { venueInfo } from '@/lib/venue';
import { useVenueOfTicket } from '@/lib/use-venue';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { Insect, Player } from '@/lib/types';
import { displayTicket } from '@/lib/ticket';
import { tierForVisit } from '@/lib/card';
import { SITE_URL } from '@/lib/site';
import { eventFor } from '@/lib/event-config';
import { cutoutInsect } from '@/lib/cutout';
import { decoOf } from '@/lib/deco';
import { openBoothChannel, saveBoothPhoto, kstDay, type BoothMsg } from '@/lib/booth-screen';
import { chromaKey, KeyStrength } from '@/lib/chroma-key';
import { drawPhotoBg, photoBg, PhotoBgKey, PHOTO_BGS } from '@/lib/photo-backgrounds';
import { readAdminCode } from '@/lib/ticket-pin-client';
import { CARD_BODY_FAMILY, CARD_TITLE_FAMILY } from '@/app/fonts';

/** 찍기 전 3·2·1 카운트 (초). 0 = 누르면 바로 찍힘 (12/26 Jin) */
const SHOOT_COUNTDOWN: number = 0;

type Orient = 'portrait' | 'landscape';
type LayerKey = 'kid' | 'insect';
interface Layer {
  /** 가운데 x (엽서 폭 기준 0~1) */
  cx: number;
  /** 발끝 y (엽서 높이 기준 0~1) */
  by: number;
  /** 크기 (엽서 높이 기준). 아이 = 사진 높이, 곤충 = 긴 변 */
  s: number;
}
type Layers = Record<LayerKey, Layer>;
interface Saved {
  id: string;
  created_at: string;
  orient: string;
  image_base64: string;
}

const SIZE: Record<Orient, [number, number]> = {
  portrait: [1200, 1776],
  landscape: [1776, 1200],
};

/**
 * 🖼️ 액자용 (12/5 Jin, 4x6 스탠딩 페이퍼프레임 — 창이 사진보다 작아 가장자리가 가려짐):
 * 엽서(100×148mm) 안에서 액자 창에 보이는 자리(세로 기준 mm)에만 엽서를 그리고 바깥은 흰 여백.
 * 창은 사진으로 잰 약 89×139mm — 처음엔 2mm씩 안쪽(85×135)으로 했다가,
 * 12/5 Jin 이 뽑아보니 여유가 있어서 "10% 더 크게" → 폭 85×1.1 = 93.5, 높이는 종이(148)가 끝이라 146(위아래 1mm).
 * 창이 다르면 이 두 숫자만 바꾸면 된다.
 */
const FRAME_VIEW_MM = { w: 93.5, h: 146 };
const POSTCARD_MM = { w: 100, h: 148 };
function frameInset(W: number, H: number) {
  const land = W > H;
  const pw = land ? POSTCARD_MM.h : POSTCARD_MM.w;
  const vw = land ? FRAME_VIEW_MM.h : FRAME_VIEW_MM.w;
  const vh = land ? FRAME_VIEW_MM.w : FRAME_VIEW_MM.h;
  const k = W / pw; // px per mm
  const w = Math.round(vw * k);
  const h = Math.round(vh * k);
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}
const FRAMED_KEY = 'g7bb-postcard-framed';
// 아이는 아래 이름 띠 뒤로 발이 숨게(사진 아래 잘린 자리가 안 보이게), 곤충은 이름 띠 바로 위
const DEFAULTS: Record<Orient, Layers> = {
  portrait: {
    kid: { cx: 0.34, by: 1.0, s: 0.8 },
    insect: { cx: 0.66, by: 0.83, s: 0.62 },
  },
  landscape: {
    kid: { cx: 0.3, by: 1.0, s: 0.95 },
    insect: { cx: 0.67, by: 0.8, s: 0.62 },
  },
};

interface Props {
  insect: Insect;
  owner: Pick<Player, 'display_name' | 'ticket_code'> | null;
  visit: number;
  order: number;
  pin: string | null;
  /** 열리자마자 카메라 켜기 (12/5 Jin "자동으로 사진촬영 준비") — 지난번에 고른 카메라로 */
  autoStart?: boolean;
}

/** 지난번에 고른 카메라 (기기에 기억, 12/5) */
const CAM_KEY = 'g7bb-booth-cam';
/** 🖨️ ✅ 이걸로! 누르면 이 컴퓨터로 바로 인쇄 · 인쇄 크기 % (기기에 기억, 12/5) */
const PC_AUTO_KEY = 'g7bb-booth-pcprint';
const PC_SCALE_KEY = 'g7bb-booth-printscale';

/**
 * 🖨️ 엽서를 이 컴퓨터 프린터로 (셀피를 윈도우 프린터로 연결한 노트북). 숨은 iframe 에 엽서 한 장만 넣고 그 창만 인쇄 —
 * 포스터 화면의 A3 인쇄 설정(@page)과 안 섞인다. 크롬을 `--kiosk-printing` 으로 켜면 인쇄 창 없이 기본 프린터로 바로 나간다.
 * scale = 셀피 '테두리 없음' 이 가장자리를 조금 잘라먹을 때 줄이는 값(%).
 */
function printPostcardOnPc(url: string, landscape: boolean, scale: number) {
  const [w, h] = landscape ? [148, 100] : [100, 148];
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  const doc = f.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><style>
@page { size: ${w}mm ${h}mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.p { width: ${w}mm; height: ${h}mm; display: flex; align-items: center; justify-content: center; overflow: hidden; }
img { width: ${(w * scale) / 100}mm; height: ${(h * scale) / 100}mm; display: block; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body><div class="p"><img id="i" src="${url}"></div></body></html>`);
  doc.close();
  const img = doc.getElementById('i') as HTMLImageElement;
  const go = () => {
    try {
      f.contentWindow!.focus();
      f.contentWindow!.print();
    } catch {}
    setTimeout(() => f.remove(), 60_000);
  };
  if (img.complete) setTimeout(go, 50);
  else {
    img.onload = () => setTimeout(go, 50);
    img.onerror = go;
  }
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = reject;
    r.readAsDataURL(b);
  });
}

async function boothApi(payload: Record<string, unknown>) {
  const res = await fetch('/api/booth-photo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: readAdminCode(), ...payload }),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) throw new Error(data?.error || `서버 오류 (${res.status})`);
  return data;
}

/** 엽서 맨 위 글씨 (로고 옆) — 12/5 Jin "꾸러기 빼고 로고와 G7BB 만" → 같은 날 "G7BB 탐험대" */
const POSTCARD_TITLE = 'G7BB 탐험대';

/** 🏷️ 엽서에 넣을 글씨 묶음 — 마지막에 직원이 끄고 켠다 */
type Marks = { logo: boolean; name: boolean; kid: boolean; foot: boolean };
const ALL_MARKS: Marks = { logo: true, name: true, kid: true, foot: true };
const NO_MARKS: Marks = { logo: false, name: false, kid: false, foot: false };
const MARK_ITEMS: { key: keyof Marks; label: string }[] = [
  { key: 'logo', label: '위 로고·G7BB' },
  { key: 'name', label: 'LV·곤충 이름' },
  { key: 'kid', label: '닉네임·종류' },
  { key: 'foot', label: '행사·번호·QR' },
];

export default function PhotoPostcard({ insect, owner, visit, order, pin, autoStart }: Props) {
  const [orient, setOrient] = useState<Orient>('portrait');
  const [bg, setBg] = useState<PhotoBgKey>('blur');
  const [strength, setStrength] = useState<KeyStrength>('normal');
  const [layers, setLayers] = useState<Layers>(DEFAULTS.portrait);
  const [front, setFront] = useState<LayerKey>('kid');
  const [sel, setSel] = useState<LayerKey>('kid');
  const [flip, setFlip] = useState(false);
  // ↻ 카메라 영상 돌리기 (폰을 세로로 세웠는데 영상이 옆으로 누워 들어올 때, 12/3 Jin)
  const [rot, setRot] = useState(0);
  const [big, setBig] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [live, setLive] = useState(false);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState('');
  const [dark, setDark] = useState(false); // 카메라 영상이 새까맘 (폰에서 허락 안 누름·다른 앱이 카메라 사용 중·카메라 끄기 키)
  const [note, setNote] = useState('');
  const [cutState, setCutState] = useState<'loading' | 'ok' | 'fail'>('loading');
  const [saving, setSaving] = useState(false);
  // ✅ 이걸로! 로 만든 엽서 — 화면에 띄워두고 📤·⬇️·꾹 눌러 저장 (12/3 Jin: 폰에서 "다운로드할 수 없는 형식")
  // 서버에 올리는 동안 기다리면 폰이 "버튼을 누른 순간"을 잊어서 공유 창이 막히고, 다운로드로 넘어가 실패했다.
  // 그래서 만들고 바로 보여준 뒤, 공유·저장은 직원이 버튼을 새로 눌러서 한다.
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [hasShot, setHasShot] = useState(false);
  // 🧪 테스트용: 곤충 자리에 인터넷에서 받은 그림 넣기 (화면에서만, DB 곤충은 그대로)
  const [override, setOverride] = useState<{ src: string; key: string; name: string } | null>(null);
  const [keep, setKeep] = useState(true); // ☁️ 서버 보관 (보호자 동의)
  const [onScreen, setOnScreen] = useState(true); // 📺 부스 모니터 갤러리에 보이기 (보호자 동의)
  const [screenSeen, setScreenSeen] = useState(false); // 부스 모니터 창이 열려 있나
  const [saved, setSaved] = useState<Saved[] | null>(null);
  const [savedErr, setSavedErr] = useState('');
  const [thumbs, setThumbs] = useState<Partial<Record<PhotoBgKey, string>>>({});
  const [tick, setTick] = useState(0); // 다시 그리기 신호
  // 🏷️ 엽서에 넣을 글씨 — 마지막에 직원이 끌 수 있다 (12/5 Jin "로고나 글씨, 닉네임까지 다 지울지 선택")
  const [marks, setMarks] = useState<Marks>(ALL_MARKS);
  // 🖼️ 액자용 — 기기에 기억 (부스는 늘 같은 액자를 쓰니까)
  const [framed, setFramed] = useState(false);
  // 🖨️ 컴퓨터로 바로 인쇄 (12/5 Jin: "엽서는 컴퓨터에서 직접 인쇄해 — 설정을 저장해두고 매번 자동으로") — 기기에 기억
  const [pcAuto, setPcAuto] = useState(false);
  const [printScale, setPrintScale] = useState(100);
  useEffect(() => {
    try {
      setFramed(localStorage.getItem(FRAMED_KEY) === '1');
      setPcAuto(localStorage.getItem(PC_AUTO_KEY) === '1');
      const sc = Number(localStorage.getItem(PC_SCALE_KEY));
      if (sc >= 80 && sc <= 110) setPrintScale(sc);
    } catch {}
  }, []);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const qrBoxRef = useRef<Box | null>(null); // 엽서의 QR 자리 (0~1 비율)
  const cropRef = useRef<Box | null>(null); // 카메라 영상에서 검은 띠를 뺀 진짜 화면 자리
  const procRef = useRef<HTMLCanvasElement | null>(null); // 카메라 한 장면(작게, 초록 지움)
  const rawRef = useRef<HTMLCanvasElement | null>(null); // 찍은 사진 원본 (세기를 바꾸면 다시 지운다)
  const kidRef = useRef<HTMLCanvasElement | null>(null); // 찍은 사진 (초록 지움, 큰 것)
  const blurRef = useRef<HTMLCanvasElement | null>(null); // 흐린 배경 재료
  const fullRef = useRef<HTMLImageElement | null>(null); // 곤충 그림 통째
  const cutRef = useRef<HTMLImageElement | null>(null);
  const cutBoxRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null); // 오린 곤충이 원래 그림의 어디였나
  const softRef = useRef<HTMLCanvasElement | null>(null); // 가장자리를 흐리게 지운 카드 그림 (🃏 내 카드 그대로)
  const markRef = useRef<HTMLImageElement | null>(null);
  const qrRef = useRef<HTMLImageElement | null>(null);
  const bgCache = useRef(new Map<string, HTMLCanvasElement>());
  const fontRef = useRef('sans-serif');
  const titleFontRef = useRef('sans-serif');
  // 🎀 아이가 꾸민 스티커 (다른 그림으로 바꿔 끼웠으면 안 붙인다)
  const deco = decoOf(insect.stats);
  const [decoOn, setDecoOn] = useState(true);
  const decoRef = useRef(deco);
  decoRef.current = decoOn && !override ? deco : null;
  const stateRef = useRef({ layers, front, flip, orient, strength, bg, rot, marks, framed });
  stateRef.current = { layers, front, flip, orient, strength, bg, rot, marks, framed };

  const insectAspect = () => (cutRef.current ? cutRef.current.naturalWidth / cutRef.current.naturalHeight : 1);
  const tier = tierForVisit(visit, insect.level);
  const ticket = owner?.ticket_code ?? null;
  const kidName = owner?.display_name && owner.display_name !== insect.nickname ? owner.display_name : '';
  // 🛝 로라바운스 번호 아이는 장소 이름 (12/24, lib/venue.ts)
  const venueKey = useVenueOfTicket(ticket);
  const eventName = venueKey ? venueInfo(venueKey).name : eventFor(insect.created_at).name;
  const frameColors = (tier.frame.match(/#[0-9a-f]{6}/gi) || ['#3f4a63', '#4a5570']).slice(0, 6);
  const previewScale = big ? 0.8 : 0.5;

  // 🃏 엽서 글씨 (12/5 Jin B안): 제목·LV·곤충 이름 = 도현체, 나머지 = 본고딕 (app/fonts.ts).
  // 캔버스는 글씨 파일이 다 받아진 뒤에 그려야 그 글씨로 나온다 → 받은 다음 다시 그리기.
  useEffect(() => {
    fontRef.current = CARD_BODY_FAMILY;
    titleFontRef.current = CARD_TITLE_FAMILY;
    const sample = `${POSTCARD_TITLE} LV.0123456789 ${insect.nickname ?? ''}`;
    const sub = `${owner?.display_name ?? ''}의 곤충 · ${insect.species ?? ''} ${eventFor(insect.created_at).name} No.0123456789`;
    Promise.all([
      document.fonts.load(`400 40px ${CARD_TITLE_FAMILY}`, sample),
      document.fonts.load(`700 40px ${CARD_BODY_FAMILY}`, sub),
      document.fonts.load(`800 40px ${CARD_BODY_FAMILY}`, sub),
    ])
      .catch(() => {})
      .then(() => setTick((t) => t + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 곤충 그림 · 곤충만 오리기 · 로고 · QR 준비 ──
  useEffect(() => {
    let dead = false;
    const src = override?.src ?? `data:${insect.mime_type || 'image/jpeg'};base64,${insect.image_base64}`;
    const cutKey = override?.key ?? insect.id;
    setCutState('loading');
    cutRef.current = null;
    cutBoxRef.current = null;
    softRef.current = null;
    bgCache.current.clear();
    loadImg(src)
      .then((im) => {
        if (dead) return;
        fullRef.current = im;
        softRef.current = featherImage(im);
        const tiny = document.createElement('canvas');
        tiny.width = 24;
        tiny.height = 24;
        tiny.getContext('2d')!.drawImage(im, 0, 0, 24, 24);
        blurRef.current = tiny;
        bgCache.current.clear();
        setTick((t) => t + 1);
      })
      .catch(() => {});
    cutoutInsect(cutKey, src, 1024)
      .then(async (c) => {
        if (dead) return;
        if (!c) return setCutState('fail');
        cutRef.current = await loadImg(c.src);
        cutBoxRef.current = c.box ?? null;
        setCutState('ok');
        setTick((t) => t + 1);
      })
      .catch(() => !dead && setCutState('fail'));
    loadImg('/brand/mark-white.png')
      .then((im) => {
        markRef.current = im;
        setTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [insect.id, insect.image_base64, insect.mime_type, override]);

  useEffect(() => {
    qrRef.current = null;
    if (!ticket) return;
    const url = `${SITE_URL}/start?t=${ticket}${pin ? `&k=${pin}` : ''}`;
    QRCode.toDataURL(url, { margin: 1, width: 300 })
      .then(loadImg)
      .then((im) => {
        qrRef.current = im;
        setTick((t) => t + 1);
      })
      .catch(() => {});
  }, [ticket, pin]);

  // 배경 고르기 작은 그림 (곤충 그림이 오면 한 번)
  useEffect(() => {
    const out: Partial<Record<PhotoBgKey, string>> = {};
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 160;
    const x = c.getContext('2d')!;
    for (const b of PHOTO_BGS) {
      drawPhotoBg(x, 120, 160, b.key, fullRef.current, blurRef.current);
      out[b.key] = c.toDataURL('image/jpeg', 0.8);
    }
    setThumbs(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick > 0 && !!fullRef.current]);

  const bgCanvas = useCallback((key: PhotoBgKey, W: number, H: number) => {
    const id = `${key}|${W}|${H}|${fullRef.current ? 1 : 0}`;
    let c = bgCache.current.get(id);
    if (!c) {
      c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      // 🃏 내 카드 그대로: 바탕은 흐리게와 같고, 카드 그림은 곤충 자리에 따로 얹는다 (작은 고르기 그림만 카드 통째)
      drawPhotoBg(c.getContext('2d')!, W, H, key === 'card' ? 'blur' : key, fullRef.current, blurRef.current);
      if (bgCache.current.size > 12) bgCache.current.clear();
      bgCache.current.set(id, c);
    }
    return c;
  }, []);

  // ── 엽서 그리기 (미리보기·저장 같은 함수) ──
  const drawCard = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number, kid: HTMLCanvasElement | null) => {
      const { layers: L, front: fr, flip: fl, bg: bgKey, marks: mk } = stateRef.current;
      const u = Math.min(W, H) / 1000;
      const font = fontRef.current;
      const tfont = titleFontRef.current;
      ctx.clearRect(0, 0, W, H);
      // 1) 배경
      ctx.drawImage(bgCanvas(bgKey, W, H), 0, 0);

      // 2) 아이 · 곤충 (뒤 → 앞)
      const withInsect = photoBg(bgKey).insectLayer;
      const order: LayerKey[] = fr === 'kid' ? ['insect', 'kid'] : ['kid', 'insect'];
      for (const k of order) {
        if (k === 'insect' && !withInsect) continue;
        const r = layerRect(k, L[k], W, H, kid, insectAspect());
        if (!r) continue;
        if (k === 'kid' && kid) {
          ctx.save();
          if (fl) {
            ctx.translate(r.x + r.w / 2, 0);
            ctx.scale(-1, 1);
            ctx.translate(-(r.x + r.w / 2), 0);
          }
          ctx.drawImage(kid, r.x, r.y, r.w, r.h);
          ctx.restore();
        }
        if (k === 'insect' && bgKey === 'card' && softRef.current) {
          // 🃏 카드 그림 통째를, 그 안의 곤충이 오린 곤충과 같은 크기·자리가 되게 줄여서 (가장자리는 바탕에 스며들게)
          const b = (cutRef.current && cutBoxRef.current) || { x: 0, y: 0, w: 1, h: 1 };
          const fw = r.w / b.w;
          const fh = r.h / b.h;
          ctx.drawImage(softRef.current, r.x - b.x * fw, r.y - b.y * fh, fw, fh);
        } else if (k === 'insect') {
          if (cutRef.current) {
            ctx.save();
            ctx.shadowColor = 'rgba(255,255,255,0.35)';
            ctx.shadowBlur = 30 * u;
            ctx.drawImage(cutRef.current, r.x, r.y, r.w, r.h);
            ctx.restore();
          } else if (fullRef.current) {
            // 오리기 전·실패 → 카드처럼 네모 그림
            const pad = 10 * u;
            roundRect(ctx, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2, 24 * u);
            ctx.fillStyle = frameGradient(ctx, r.x, r.y, r.w, r.h, frameColors);
            ctx.fill();
            ctx.save();
            roundRect(ctx, r.x, r.y, r.w, r.h, 16 * u);
            ctx.clip();
            ctx.drawImage(fullRef.current, r.x, r.y, r.w, r.h);
            ctx.restore();
          }
        }
        // 🎀 꾸미기모드 스티커 (12/31 Jin "꾸민 내용과 같이 촬영") — 그림에 붙인 자리 그대로 곤충을 따라다닌다
        const dc = decoRef.current;
        if (k === 'insect' && dc) {
          const b = (cutRef.current && cutBoxRef.current) || { x: 0, y: 0, w: 1, h: 1 };
          const fw = r.w / b.w;
          const fh = r.h / b.h;
          for (const it of dc.items) {
            ctx.save();
            ctx.translate(r.x - b.x * fw + (it.x / 100) * fw, r.y - b.y * fh + (it.y / 100) * fh);
            ctx.rotate(((it.r ?? 0) * Math.PI) / 180);
            ctx.font = `${(it.s / 100) * fw}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#000';
            ctx.shadowColor = 'rgba(0,0,0,0.4)';
            ctx.shadowBlur = 8 * u;
            ctx.fillText(it.e, 0, 0);
            ctx.restore();
          }
        }
      }

      // 3) 머리 띠 — 로고 + G7BB (12/5 Jin "꾸러기 빼고 로고와 G7BB 만")
      const safe = 0.045 * Math.min(W, H) + 14 * u; // 테두리 + 4mm 안쪽
      const topH = 92 * u;
      if (mk.logo) {
        const tg = ctx.createLinearGradient(0, 0, 0, safe + topH + 30 * u);
        tg.addColorStop(0, 'rgba(2,6,23,0.85)');
        tg.addColorStop(1, 'rgba(2,6,23,0)');
        ctx.fillStyle = tg;
        ctx.fillRect(0, 0, W, safe + topH + 30 * u);
        const markS = 84 * u;
        ctx.font = `900 ${66 * u}px ${tfont}`;
        const tw = ctx.measureText(POSTCARD_TITLE).width;
        const total = (markRef.current ? markS + 16 * u : 0) + tw;
        let x = (W - total) / 2;
        const ty = safe + topH / 2;
        if (markRef.current) {
          ctx.drawImage(markRef.current, x, ty - markS / 2, markS, markS);
          x += markS + 16 * u;
        }
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 12 * u;
        ctx.fillText(POSTCARD_TITLE, x, ty);
        ctx.shadowBlur = 0;
      }

      // 4) 아래 이름 띠 — 끈 줄은 빼고 남은 줄만 아래로 모은다. 다 끄면 띠도 없음.
      const land = W > H;
      const showQr = mk.foot && !!qrRef.current;
      const rows: ('name' | 'sub' | 'foot')[] = [];
      if (mk.name) rows.push('name');
      const sub = [kidName ? `${kidName}의 곤충` : null, insect.species].filter(Boolean).join(' · ');
      if (mk.kid && sub) rows.push('sub');
      if (mk.foot) rows.push('foot');
      qrBoxRef.current = null;
      if (rows.length) {
        const ROW_H = { name: 66, sub: 74, foot: land ? 60 : 72 } as const;
        const textH = (rows.reduce((a, r) => a + ROW_H[r], 0) + (land ? 22 : 50)) * u;
        const qrS = showQr ? ((land ? 210 : 250) - 20) * u : 0;
        const panelH = Math.max(textH, qrS ? qrS + 20 * u : 0);
        const py = H - safe - panelH;
        const pg = ctx.createLinearGradient(0, py - 60 * u, 0, H);
        pg.addColorStop(0, 'rgba(2,6,23,0)');
        pg.addColorStop(0.25, 'rgba(2,6,23,0.93)');
        pg.addColorStop(1, 'rgba(2,6,23,0.96)');
        ctx.fillStyle = pg;
        ctx.fillRect(0, py - 60 * u, W, H - py + 60 * u);
        const textW = W - safe * 2 - (qrS ? qrS + 24 * u : 0);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        // 글씨는 띠 아래쪽에 붙인다 (QR 이 더 커서 띠가 길어져도 글씨는 아래에 모임)
        let y = H - safe - (land ? 22 : 50) * u - rows.reduce((a, r) => a + ROW_H[r], 0) * u;
        for (const r of rows) {
          if (r === 'name') {
            const lv = `LV.${insect.level ?? 1}`;
            ctx.font = `900 ${42 * u}px ${tfont}`;
            const lvW = ctx.measureText(lv).width + 30 * u;
            roundRect(ctx, safe, y + 8 * u, lvW, 54 * u, 27 * u);
            ctx.fillStyle = frameGradient(ctx, safe, y, lvW, 54 * u, frameColors);
            ctx.fill();
            ctx.fillStyle = tier.ink;
            ctx.fillText(lv, safe + 15 * u, y + 50 * u);
            ctx.fillStyle = '#fff';
            fitText(ctx, insect.nickname || '내 곤충', safe + lvW + 18 * u, y + 54 * u, textW - lvW - 18 * u, 66 * u, 900, tfont);
          } else if (r === 'sub') {
            ctx.fillStyle = '#e2e8f0';
            fitText(ctx, sub, safe, y + 54 * u, textW, 42 * u, 700, font);
          } else {
            ctx.fillStyle = '#fcd34d';
            const foot = [eventName, ticket ? `No.${displayTicket(ticket)}` : null].filter(Boolean).join('  ·  ');
            fitText(ctx, foot, safe, y + 54 * u, textW, 34 * u, 800, font);
          }
          y += ROW_H[r] * u;
        }
        if (showQr && qrS) {
          const qx = W - safe - qrS;
          const qy = py + 10 * u;
          // 부스 모니터에는 이 자리를 가린다 (QR 에 번호·비밀번호가 들어 있어서)
          qrBoxRef.current = { x: (qx - 8 * u) / W, y: (qy - 8 * u) / H, w: (qrS + 16 * u) / W, h: (qrS + 16 * u) / H };
          ctx.fillStyle = '#fff';
          roundRect(ctx, qx - 6 * u, qy - 6 * u, qrS + 12 * u, qrS + 12 * u, 10 * u);
          ctx.fill();
          ctx.drawImage(qrRef.current!, qx, qy, qrS, qrS);
        }
      }

      // 5) 등급 테두리 (카드와 같은 색)
      const bw = 0.03 * Math.min(W, H);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      roundRect(ctx, bw, bw, W - bw * 2, H - bw * 2, 30 * u, true);
      ctx.fillStyle = frameGradient(ctx, 0, 0, W, H, frameColors);
      ctx.fill('evenodd');
      ctx.restore();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [insect.id, insect.nickname, insect.level, insect.species, kidName, eventName, ticket, tier.key, bgCanvas],
  );
  /** 🖼️ 액자용이면 창 자리에만 엽서를 그리고 바깥은 흰 여백 (QR 가림 자리도 바깥 기준으로 고친다) */
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number, kid: HTMLCanvasElement | null) => {
      if (!stateRef.current.framed) return drawCard(ctx, W, H, kid);
      const f = frameInset(W, H);
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.beginPath();
      ctx.rect(f.x, f.y, f.w, f.h);
      ctx.clip();
      ctx.translate(f.x, f.y);
      drawCard(ctx, f.w, f.h, kid);
      ctx.restore();
      const b = qrBoxRef.current;
      if (b) qrBoxRef.current = { x: (f.x + b.x * f.w) / W, y: (f.y + b.y * f.h) / H, w: (b.w * f.w) / W, h: (b.h * f.h) / H };
    },
    [drawCard],
  );
  /** 아이·곤충 자리를 재는 판 크기 (액자용이면 창 크기) */
  function layoutSize(): [number, number] {
    const [W, H] = SIZE[orient];
    if (!framed) return [W, H];
    const f = frameInset(W, H);
    return [f.w, f.h];
  }

  // ── 미리보기 다시 그리기 (카메라가 꺼져 있을 때) ──
  useEffect(() => {
    if (live) return;
    const c = previewRef.current;
    if (!c) return;
    const [W, H] = SIZE[orient];
    c.width = Math.round(W * previewScale);
    c.height = Math.round(H * previewScale);
    draw(c.getContext('2d')!, c.width, c.height, kidRef.current);
  }, [live, orient, layers, front, flip, bg, tick, draw, hasShot, previewScale, marks, framed]);

  // ── 카메라 ──
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  }, []);
  useEffect(() => stopCamera, [stopCamera]);
  // 📸 열리자마자 카메라 켜기 — 지난번에 고른 카메라가 아직 있으면 그걸로 (12/5 Jin "자동으로 사진촬영 준비")
  useEffect(() => {
    if (!autoStart) return;
    let cam = '';
    try {
      cam = localStorage.getItem(CAM_KEY) || '';
    } catch {}
    (async () => {
      if (cam) {
        const list = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [] as MediaDeviceInfo[]);
        if (!list?.some((d) => d.kind === 'videoinput' && d.deviceId === cam)) cam = '';
      }
      if (cam) setDeviceId(cam);
      void startCamera(cam ? { device: cam } : {});
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startCamera(opts: { face?: 'environment' | 'user'; device?: string } = {}) {
    setMsg('');
    stopCamera();
    const face = opts.face ?? facing;
    const dev = opts.device ?? deviceId;
    try {
      const video: MediaTrackConstraints = {
        width: { ideal: 1920 },
        height: { ideal: 1920 },
      };
      if (dev) video.deviceId = { exact: dev };
      else video.facingMode = face;
      const stream = await navigator.mediaDevices.getUserMedia({
        video,
        audio: false,
      });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      // 아이 쪽을 보는 카메라(앞 카메라·노트북 웹캠)는 거울처럼 — 아이가 오른손을 들면 화면도 오른쪽
      const setting = stream.getVideoTracks()[0]?.getSettings?.();
      const mirror = setting?.facingMode ? setting.facingMode === 'user' : dev ? true : face === 'user';
      setFlip(mirror);
      setLive(true);
      setHasShot(false);
      setResult((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => setDevices(list.filter((d) => d.kind === 'videoinput')))
        .catch(() => {});
    } catch {
      setMsg('카메라를 못 켰어. 주소창 옆 🔒 에서 카메라 허용을 눌러주거나, "사진 파일 고르기"로 해줘.');
    }
  }

  // 카메라가 켜져 있는 동안: 장면마다 초록 지우고 엽서에 얹어 보여준다
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const [W, H] = SIZE[orient];
    if (!procRef.current) procRef.current = document.createElement('canvas');
    const p = procRef.current;
    const pctx = p.getContext('2d', { willReadFrequently: true })!;
    const procMax = big ? 720 : 440;
    let darkRun = 0;
    let darkShown = false;
    let frame = 0;
    cropRef.current = null;
    const loop = () => {
      const v = videoRef.current;
      const c = previewRef.current;
      if (v && v.videoWidth && c) {
        // 폰 연결 카메라는 세로 영상을 가로 틀에 넣고 남는 자리를 검게 채워 보낸다 → 0.5초마다 검은 띠를 재서 잘라낸다
        if (frame++ % 30 === 0) {
          const box = findContent(v, v.videoWidth, v.videoHeight);
          const old = cropRef.current;
          if (box && (!old || Math.abs(old.x - box.x) + Math.abs(old.y - box.y) + Math.abs(old.w - box.w) + Math.abs(old.h - box.h) > 8)) cropRef.current = box;
          if (!box && !old) cropRef.current = null;
        }
        const cb = cropRef.current ?? { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
        const cw = Math.round(W * previewScale);
        const ch = Math.round(H * previewScale);
        if (c.width !== cw || c.height !== ch) {
          c.width = cw;
          c.height = ch;
        }
        const r = stateRef.current.rot;
        const k = procMax / Math.max(cb.w, cb.h);
        const pw = Math.round((r % 180 ? cb.h : cb.w) * k);
        const ph = Math.round((r % 180 ? cb.w : cb.h) * k);
        if (p.width !== pw || p.height !== ph) {
          p.width = pw;
          p.height = ph;
        }
        drawRotated(pctx, v, cb.w, cb.h, r, pw, ph, cb.x, cb.y);
        const img = pctx.getImageData(0, 0, pw, ph);
        // 새까만 영상인지 (듬성듬성 재기) — 1.5초쯤 계속 까마면 안내
        let sum = 0;
        let n = 0;
        for (let i = 0; i < img.data.length; i += 4 * 97) {
          sum += img.data[i] + img.data[i + 1] + img.data[i + 2];
          n++;
        }
        const isDark = n > 0 && sum / n / 3 < 10;
        darkRun = isDark ? darkRun + 1 : 0;
        if (darkRun === 90) setDark(true);
        if (darkRun === 0 && darkShown) setDark(false);
        darkShown = darkRun >= 90;
        chromaKey(img, stateRef.current.strength);
        pctx.putImageData(img, 0, 0);
        draw(c.getContext('2d')!, cw, ch, p);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setDark(false);
    };
  }, [live, orient, draw, big, previewScale]);

  function keyRaw() {
    const raw = rawRef.current;
    if (!raw) return;
    const out = document.createElement('canvas');
    out.width = raw.width;
    out.height = raw.height;
    const x = out.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(raw, 0, 0);
    const img = x.getImageData(0, 0, out.width, out.height);
    chromaKey(img, stateRef.current.strength, true);
    x.putImageData(img, 0, 0);
    kidRef.current = out;
    setHasShot(true);
    setTick((t) => t + 1);
  }

  // 🔁 12/26 Jin "사진 찍을 때 카운트 없애달래": 누르면 바로 찍힘. 3·2·1 을 되살리려면 SHOOT_COUNTDOWN 을 3 으로.
  const shoot = useCallback(async () => {
    if (!streamRef.current || count) return;
    for (let n = SHOOT_COUNTDOWN; n >= 1; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 900));
    }
    setCount(0);
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const r = stateRef.current.rot;
    const cb = findContent(v, v.videoWidth, v.videoHeight) ?? cropRef.current ?? { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
    const raw = document.createElement('canvas');
    raw.width = r % 180 ? cb.h : cb.w;
    raw.height = r % 180 ? cb.w : cb.h;
    drawRotated(raw.getContext('2d')!, v, cb.w, cb.h, r, raw.width, raw.height, cb.x, cb.y);
    rawRef.current = raw;
    stopCamera();
    setNote('');
    keyRaw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, stopCamera]);

  /** 곤충 자리에 넣을 그림 파일 (테스트용) — 너무 크면 긴 변 1600px 로 줄여서 */
  function pickInsectFile(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadImg(url)
      .then((im) => {
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k);
        c.height = Math.round(im.naturalHeight * k);
        c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
        setOverride({ src: c.toDataURL('image/png'), key: `file-${file.name}-${file.size}-${file.lastModified}`, name: file.name });
        setMsg('');
      })
      .catch(() => setMsg('그 그림 파일을 못 읽었어. JPG·PNG 로 해줘.'))
      .finally(() => URL.revokeObjectURL(url));
  }

  function pickFile(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadImg(url)
      .then((im) => {
        stopCamera();
        const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight));
        const raw = document.createElement('canvas');
        raw.width = Math.round(im.naturalWidth * k);
        raw.height = Math.round(im.naturalHeight * k);
        raw.getContext('2d')!.drawImage(im, 0, 0, raw.width, raw.height);
        rawRef.current = raw;
        setFlip(false);
        setNote('');
        keyRaw();
      })
      .catch(() => setMsg('사진을 못 열었어. JPG·PNG 로 골라줘.'))
      .finally(() => URL.revokeObjectURL(url));
  }

  // 세기를 바꾸면 찍은 사진도 다시 지운다
  useEffect(() => {
    if (rawRef.current && !live) keyRaw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strength]);

  /** ↻ 90° 돌리기 — 카메라가 켜져 있으면 영상을, 찍은 뒤면 찍은 사진을 돌린다 */
  function rotate() {
    if (live) {
      setRot((r) => (r + 90) % 360);
      return;
    }
    const raw = rawRef.current;
    if (!raw) return;
    const out = document.createElement('canvas');
    out.width = raw.height;
    out.height = raw.width;
    drawRotated(out.getContext('2d')!, raw, raw.width, raw.height, 90, out.width, out.height);
    rawRef.current = out;
    keyRaw();
  }

  function changeOrient(o: Orient) {
    setOrient(o);
    setLayers(DEFAULTS[o]);
  }

  // ── 📺 부스 모니터 창으로 보내기 (lib/booth-screen.ts) ──
  const chanRef = useRef<BroadcastChannel | null>(null);
  const helloAt = useRef(0);
  useEffect(() => {
    const ch = openBoothChannel();
    chanRef.current = ch;
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<BoothMsg>) => {
      if (e.data?.type === 'hello') {
        helloAt.current = Date.now();
        setScreenSeen(true);
      }
    };
    const t = window.setInterval(() => setScreenSeen(Date.now() - helloAt.current < 6000), 3000);
    return () => {
      window.clearInterval(t);
      ch.close();
      chanRef.current = null;
    };
  }, []);
  // 미리보기를 JPEG 로 보내기 — 카메라 켜짐 1초 8장, 아니면 1초 1장. 모니터 창이 없으면 안 만든다.
  const liveRef = useRef(live);
  liveRef.current = live;
  useEffect(() => {
    let busy = false;
    let last = 0;
    const t = window.setInterval(() => {
      const ch = chanRef.current;
      const c = previewRef.current;
      if (!ch || !c || !c.width || busy || Date.now() - helloAt.current > 6000) return;
      const gap = liveRef.current ? 120 : 900;
      if (Date.now() - last < gap) return;
      last = Date.now();
      busy = true;
      maskQr(c).toBlob(
        (blob) => {
          busy = false;
          if (blob) {
            try {
              ch.postMessage({ type: 'frame', blob, live: liveRef.current, name: insect.nickname || '' } satisfies BoothMsg);
            } catch {
              // 창이 닫혔으면 그냥 넘어간다
            }
          }
        },
        'image/jpeg',
        0.72,
      );
    }, 60);
    return () => window.clearInterval(t);
  }, [insect.nickname]);
  useEffect(() => {
    try {
      chanRef.current?.postMessage({ type: 'count', n: count } satisfies BoothMsg);
    } catch {
      // 없어도 된다
    }
  }, [count]);
  function openScreen() {
    window.open('/admin/booth-screen', 'g7bb-booth-screen', 'popup,width=1280,height=760');
  }

  // ── 큰 화면 (모니터) ──
  async function toggleBig(on: boolean) {
    setBig(on);
    try {
      if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
      if (!on && document.fullscreenElement) await document.exitFullscreen?.();
    } catch {
      // 전체 화면이 안 되는 기기도 화면 배치는 바뀐다
    }
  }
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setBig(false);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  // 큰 화면에서 스페이스바 = 찍기
  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && live) {
        e.preventDefault();
        shoot();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [big, live, shoot]);

  // ── 끌어서 옮기기 · 두 손가락 크기 ──
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{
    key: LayerKey;
    startDist: number;
    startS: number;
  } | null>(null);
  function toUnit(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const u = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    if (!framed) return u;
    // 액자용: 엽서 전체 기준 → 창 안 기준
    const [W, H] = SIZE[orient];
    const f = frameInset(W, H);
    return { x: (u.x * W - f.x) / f.w, y: (u.y * H - f.y) / f.h };
  }
  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toUnit(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) {
      const [W, H] = layoutSize();
      const kidSrc = live ? procRef.current : kidRef.current;
      const cand: LayerKey[] = [front, front === 'kid' ? 'insect' : 'kid'];
      const hit = cand.find((k) => {
        if (k === 'insect' && !photoBg(bg).insectLayer) return false;
        const r = layerRect(k, layers[k], W, H, kidSrc, insectAspect());
        if (!r || p.x * W < r.x || p.x * W > r.x + r.w || p.y * H < r.y || p.y * H > r.y + r.h) return false;
        // 아이 사진은 네모가 엽서를 거의 다 덮는다(가로 엽서·웹캠은 특히) → 초록을 지운 투명한 자리를 누르면 뒤의 곤충을 고른다 (12/5 Jin)
        if (k === 'kid' && kidSrc) return opaqueAt(kidSrc, (p.x * W - r.x) / r.w, (p.y * H - r.y) / r.h, flip);
        return true;
      });
      const key = hit ?? sel;
      setSel(key);
      drag.current = { key, startDist: 0, startS: layers[key].s };
    } else if (pointers.current.size === 2 && drag.current) {
      const [a, b] = Array.from(pointers.current.values());
      drag.current.startDist = Math.hypot(a.x - b.x, a.y - b.y);
      drag.current.startS = layers[drag.current.key].s;
    }
  }
  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !drag.current) return;
    const p = toUnit(e);
    pointers.current.set(e.pointerId, p);
    const key = drag.current.key;
    if (pointers.current.size >= 2 && drag.current.startDist > 0) {
      const [a, b] = Array.from(pointers.current.values());
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / drag.current.startDist;
      const s = clamp(drag.current.startS * ratio, 0.15, 2.2);
      setLayers((L) => ({ ...L, [key]: { ...L[key], s } }));
    } else {
      const n = pointers.current.size || 1;
      const dx = (p.x - prev.x) / n;
      const dy = (p.y - prev.y) / n;
      setLayers((L) => ({
        ...L,
        [key]: {
          ...L[key],
          cx: clamp(L[key].cx + dx, -0.3, 1.3),
          by: clamp(L[key].by + dy, 0.2, 1.6),
        },
      }));
    }
  }
  function onUp(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) drag.current = null;
  }
  function resize(k: number) {
    setLayers((L) => ({
      ...L,
      [sel]: { ...L[sel], s: clamp(L[sel].s * k, 0.15, 2.2) },
    }));
  }

  // ── 저장 ──
  function renderCanvas(): HTMLCanvasElement {
    const [W, H] = SIZE[orient];
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    draw(c.getContext('2d')!, W, H, kidRef.current);
    return c;
  }
  /** 부스 모니터용: QR 자리를 가린 복사본 (지나가는 사람이 찍어서 그 아이로 들어가지 못하게) */
  function maskQr(src: HTMLCanvasElement): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const x = out.getContext('2d')!;
    x.drawImage(src, 0, 0);
    const b = qrBoxRef.current;
    if (b) {
      const rx = b.x * out.width;
      const ry = b.y * out.height;
      const rw = b.w * out.width;
      const rh = b.h * out.height;
      x.fillStyle = '#0f172a';
      roundRect(x, rx, ry, rw, rh, Math.min(rw, rh) * 0.1);
      x.fill();
      x.fillStyle = '#94a3b8';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = `800 ${Math.round(rh * 0.2)}px ${fontRef.current}`;
      x.fillText('🔒 QR', rx + rw / 2, ry + rh / 2);
    }
    return out;
  }
  const fileName = `G7BB_postcard_${ticket ?? 'insect'}_${order}.jpg`;

  async function giveFile(blob: Blob, name: string, share: boolean) {
    const file = new File([blob], name, { type: 'image/jpeg' });
    if (share && canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'G7BB 엽서' });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  const loadSaved = useCallback(async () => {
    if (!ticket && !insect.player_id) return;
    setSavedErr('');
    try {
      const data = await boothApi({
        action: 'list',
        ticket: ticket ?? undefined,
        playerId: ticket ? undefined : insect.player_id,
      });
      setSaved(data.photos || []);
    } catch (err: any) {
      setSaved([]);
      setSavedErr(err?.message || '못 불러왔어.');
    }
  }, [ticket, insect.player_id]);
  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  /** ✅ 이걸로! — 서버 보관(동의했으면) + 이 기기에 저장/공유 */
  async function finish(share: boolean) {
    setSaving(true);
    setMsg('');
    setNote('');
    try {
      const canvas = renderCanvas();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92));
      if (!blob) throw new Error('no blob');
      const resultUrl = URL.createObjectURL(blob);
      setResult((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { blob, url: resultUrl };
      });
      // 🖨️ 이 컴퓨터로 바로 인쇄 (켜 둔 기기만)
      if (pcAuto && !canShare) printPostcardOnPc(resultUrl, orient === 'landscape', printScale);
      const screenBlob = onScreen ? await new Promise<Blob | null>((resolve) => maskQr(canvas).toBlob((b) => resolve(b), 'image/jpeg', 0.85)) : null;
      if (screenBlob) {
        const photo = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          day: kstDay(),
          at: Date.now(),
          name: [insect.nickname, kidName].filter(Boolean).join(' · '),
          blob: screenBlob,
        };
        void saveBoothPhoto(photo).then(() => {
          try {
            chanRef.current?.postMessage({ type: 'done', photo } satisfies BoothMsg);
          } catch {
            // 모니터 창이 없어도 된다 (다음에 열면 보임)
          }
        });
      }
      if (keep) {
        try {
          await boothApi({
            action: 'save',
            image: await blobToBase64(blob),
            ticket,
            playerId: insect.player_id,
            insectId: insect.id,
            orient,
            bg,
          });
          setNote('☁️ 서버에 보관했어! 다른 기기에서 이 아이를 열어도 아래 "보관된 엽서" 에 있어.');
          loadSaved();
        } catch (err: any) {
          setMsg(`☁️ 서버 보관 실패: ${err?.message || ''} — 아래 버튼으로 이 기기에 저장해줘.`);
        }
      }
      void share;
    } catch {
      setMsg('엽서 그림을 못 만들었어. 한 번 더 눌러줘.');
    } finally {
      setSaving(false);
    }
  }

  async function removeSaved(id: string) {
    if (!window.confirm('이 엽서를 서버에서 지울까? (보호자가 지워달라고 했을 때)')) return;
    try {
      await boothApi({ action: 'delete', id });
      setSaved((s) => (s || []).filter((p) => p.id !== id));
    } catch (err: any) {
      setSavedErr(err?.message || '못 지웠어.');
    }
  }

  /** 🖼️ 이미 만든 엽서 그림을 액자 창 안에 통째로 줄여 넣는다 (바깥은 흰 여백) — 보관된 옛 엽서용 */
  async function framedCopy(blob: Blob): Promise<Blob> {
    const url = URL.createObjectURL(blob);
    try {
      const im = await loadImg(url);
      const land = im.naturalWidth > im.naturalHeight;
      const [W, H] = SIZE[land ? 'landscape' : 'portrait'];
      const f = frameInset(W, H);
      const k = Math.min(f.w / im.naturalWidth, f.h / im.naturalHeight);
      const w = Math.round(im.naturalWidth * k);
      const h = Math.round(im.naturalHeight * k);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const x = c.getContext('2d')!;
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, W, H);
      x.imageSmoothingQuality = 'high';
      x.drawImage(im, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h);
      return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', 0.92));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function giveSaved(list: Saved[], first: number) {
    const files: File[] = [];
    for (let i = 0; i < list.length; i++) {
      let b = savedBlob(list[i]);
      if (framed) b = await framedCopy(b).catch(() => b);
      files.push(new File([b], `G7BB_postcard_${ticket ?? 'insect'}_${first + i + 1}${framed ? '_frame' : ''}.jpg`, { type: 'image/jpeg' }));
    }
    if (canShare && navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: 'G7BB 엽서' });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    // PC: 한 장씩 받기 (여러 장이면 크롬이 "여러 파일 다운로드 허용?" 을 한 번 물어봄 → 허용)
    files.forEach((f, i) => setTimeout(() => giveFile(f, f.name, false), i * 400));
  }

  function savedBlob(p: Saved): Blob {
    const bytes = atob(p.image_base64);
    const buf = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
    return new Blob([buf], { type: 'image/jpeg' });
  }

  // 💬 카카오톡 안 브라우저는 만든 그림 파일 저장을 막는다 ("지원하지 않는 파일 형식", 12/3 Jin) → 크롬으로 열게 안내
  const inKakao = typeof navigator !== 'undefined' && /KAKAOTALK/i.test(navigator.userAgent);
  const openOutside = () => {
    try {
      window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(window.location.href)}`;
    } catch {
      // 안 되면 안내 글대로 직접 연다
    }
  };
  // 공유 화면은 폰·태블릿에서만 (PC 는 파일로 바로 받기)
  const canShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: coarse)').matches;
  const insectShown = photoBg(bg).insectLayer;
  const btn = big ? 'py-3 rounded-xl text-base font-bold' : 'py-2.5 rounded-xl text-sm font-bold';
  const btnBg = big ? 'bg-slate-800' : 'bg-slate-900'; // 작은 화면은 상자가 slate-800 이라 한 단계 어둡게
  const chip = (on: boolean) => `${btn} ${on ? 'bg-sky-400 text-slate-900' : btnBg}`;

  // ── 화면 ──
  const preview = (
    <div
      className={big ? 'relative flex-1 min-w-0 min-h-0 flex items-center justify-center p-3' : 'relative mx-auto w-full'}
      style={big ? undefined : { maxWidth: orient === 'portrait' ? 380 : 560 }}
    >
      <canvas
        ref={previewRef}
        className={`rounded-lg shadow-2xl touch-none select-none ${big ? '' : 'w-full'}`}
        style={
          big
            ? {
                maxWidth: '100%',
                maxHeight: 'calc(100vh - 24px)',
                width: 'auto',
                height: 'auto',
              }
            : undefined
        }
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {count > 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className={`${big ? 'text-[16rem]' : 'text-[7rem]'} font-black text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.9)]`}>{count}</span>
        </div>
      )}
      {!live && !hasShot && (
        <div className="absolute inset-x-0 bottom-[22%] flex justify-center pointer-events-none">
          <span className={`bg-black/60 text-white font-bold px-4 py-2 rounded-full ${big ? 'text-2xl' : 'text-sm'}`}>👇 카메라 켜고 아이를 찍어줘</span>
        </div>
      )}
    </div>
  );

  const orientRow = (
    <div className="grid grid-cols-2 gap-2">
      <button className={chip(orient === 'portrait')} onClick={() => changeOrient('portrait')}>
        📱 세로 엽서
      </button>
      <button className={chip(orient === 'landscape')} onClick={() => changeOrient('landscape')}>
        🖼️ 가로 엽서
      </button>
      <button
        className={`col-span-2 ${chip(framed)}`}
        onClick={() => {
          const v = !framed;
          setFramed(v);
          try {
            localStorage.setItem(FRAMED_KEY, v ? '1' : '0');
          } catch {}
          setResult((old) => {
            if (old) URL.revokeObjectURL(old.url);
            return null;
          });
        }}
      >
        {framed ? '✅' : '⬜'} 🖼️ 액자에 넣을 거야 (가장자리 안 가려지게 줄이기)
      </button>
    </div>
  );

  const bgRow = (
    <div>
      <p className={`${big ? 'text-base' : 'text-xs'} text-slate-300 mb-1.5 font-bold`}>🎨 배경 고르기</p>
      <div className="grid grid-cols-4 gap-1.5">
        {PHOTO_BGS.map((b) => (
          <button
            key={b.key}
            onClick={() => setBg(b.key)}
            className={`rounded-lg overflow-hidden border-2 ${bg === b.key ? 'border-amber-300' : 'border-transparent'} bg-slate-800`}
            aria-label={b.label}
          >
            {thumbs[b.key] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbs[b.key]} alt="" className="w-full aspect-[3/4] object-cover block" />
            ) : (
              <div className="w-full aspect-[3/4]" />
            )}
            <span className={`block ${big ? 'text-xs' : 'text-[10px]'} leading-tight py-1 px-0.5`}>
              {b.emoji} {b.label}
            </span>
          </button>
        ))}
      </div>
      {bg === 'card' && (
        <p className="text-[11px] text-slate-400 mt-1">🃏 카드 그림을 곤충 크기에 맞춰 줄였어 — 🐞 곤충을 골라 ➕➖·끌기로 크기·자리를 바꿔.</p>
      )}
    </div>
  );

  const shootControls = live ? (
    <>
      <button
        onClick={shoot}
        disabled={!!count}
        className={`bg-rose-500 text-white font-black rounded-xl disabled:opacity-60 ${big ? 'text-3xl py-6' : 'text-lg py-4'}`}
      >
        📸 찍기{SHOOT_COUNTDOWN ? ` (${Array.from({ length: SHOOT_COUNTDOWN }, (_, i) => SHOOT_COUNTDOWN - i).join('·')})` : ''}{big ? ' · 스페이스바' : ''}
      </button>
      <div className="grid grid-cols-2 gap-2">
        {devices.length > 1 ? (
          <select
            className={`${btnBg} rounded-xl px-2 text-sm`}
            value={deviceId}
            onChange={(e) => {
              setDeviceId(e.target.value);
              try {
                localStorage.setItem(CAM_KEY, e.target.value);
              } catch {}
              startCamera({ device: e.target.value });
            }}
          >
            <option value="">📷 카메라 고르기</option>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `카메라 ${i + 1}`}
              </option>
            ))}
          </select>
        ) : (
          <button
            className={`${btn} ${btnBg}`}
            onClick={() => {
              const f = facing === 'user' ? 'environment' : 'user';
              setFacing(f);
              setDeviceId('');
              startCamera({ face: f, device: '' });
            }}
          >
            🔄 앞/뒤 카메라
          </button>
        )}
        <button className={`${btn} ${btnBg}`} onClick={stopCamera}>
          ✖ 카메라 끄기
        </button>
      </div>
    </>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      <button onClick={() => startCamera()} className={`col-span-2 bg-rose-500 text-white font-black rounded-xl ${big ? 'text-2xl py-5' : 'text-lg py-4'}`}>
        {hasShot ? '🔁 다시 찍기' : '📷 카메라 켜기'}
      </button>
      {!big && (
        <label className={`${btn} ${btnBg} text-center cursor-pointer col-span-2`}>
          🖼️ 사진 파일 고르기 <span className="font-normal text-slate-400">(카메라가 안 켜질 때)</span>
          <input type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
        </label>
      )}
    </div>
  );

  const screenLink = (
    <div className={`flex flex-wrap items-center gap-2 ${big ? 'text-sm' : 'text-xs'}`}>
      <button onClick={openScreen} className="bg-sky-700 hover:bg-sky-600 text-white font-bold px-3 py-1.5 rounded-lg">
        📺 부스 모니터 화면 열기
      </button>
      <span className={screenSeen ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
        {screenSeen ? '● 모니터에 실시간으로 보내는 중' : '새 창을 모니터로 끌어다 놓고 그 창에서 F11 (전체 화면)'}
      </span>
    </div>
  );

  const kakaoBanner = inKakao && (
    <div className="bg-amber-300 text-slate-900 rounded-xl p-3 flex flex-col gap-2 text-sm">
      <p className="font-black">💬 카카오톡 안에서 열었어 — 여기선 엽서 저장이 막혀!</p>
      <p className="text-xs">찍고 서버에 보관하는 건 되는데, 이 폰에 저장·셀피로 보내기는 크롬(또는 삼성 인터넷)에서만 돼.</p>
      <button onClick={openOutside} className="bg-slate-900 text-amber-300 font-black rounded-lg py-2.5">
        🌐 크롬으로 열기
      </button>
      <p className="text-[11px]">버튼이 안 되면: 오른쪽 위 ⋮ → "다른 브라우저로 열기"</p>
    </div>
  );
  const toggleMark = (k: keyof Marks | 'all' | 'none') => {
    setMarks((m) => (k === 'all' ? ALL_MARKS : k === 'none' ? NO_MARKS : { ...m, [k]: !m[k] }));
    // 이미 만든 엽서는 옛 글씨라 치운다 → ✅ 이걸로! 를 다시 누르게
    setResult((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
  };
  const marksRow = (
    <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-2 flex flex-col gap-1.5">
      <p className={`${big ? 'text-base' : 'text-xs'} text-slate-300 font-bold`}>🏷️ 엽서에 넣을 글씨 (끄면 지워져)</p>
      <div className="grid grid-cols-2 gap-1.5">
        {MARK_ITEMS.map((it) => (
          <button key={it.key} className={chip(marks[it.key])} onClick={() => toggleMark(it.key)}>
            {marks[it.key] ? '✅' : '⬜'} {it.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button className={`${btnBg} rounded-lg py-1.5 text-xs font-bold`} onClick={() => toggleMark('all')}>
          🏷️ 전부 넣기
        </button>
        <button className={`${btnBg} rounded-lg py-1.5 text-xs font-bold`} onClick={() => toggleMark('none')}>
          🧹 사진만 (전부 지우기)
        </button>
      </div>
    </div>
  );
  const finishControls = hasShot && !live && (
    <div className="flex flex-col gap-2">
      {marksRow}
      <button
        onClick={() => finish(canShare && !big)}
        disabled={saving}
        className={`bg-emerald-500 text-slate-900 font-black rounded-xl disabled:opacity-50 ${big ? 'text-2xl py-5' : 'text-lg py-4'}`}
      >
        {saving ? '만드는 중…' : `✅ 이걸로! 엽서 만들기`}
      </button>
      <label className={`flex items-center gap-2 ${big ? 'text-base' : 'text-xs'} text-slate-300`}>
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="w-5 h-5" />
        ☁️ 서버에 보관 (보호자 동의 받음) — 동의 안 하면 끄기
      </label>
      <label className={`flex items-center gap-2 ${big ? 'text-base' : 'text-xs'} text-slate-300`}>
        <input type="checkbox" checked={onScreen} onChange={(e) => setOnScreen(e.target.checked)} className="w-5 h-5" />
        📺 부스 모니터 &quot;오늘 찍은 엽서&quot; 에 보이기 — 보호자가 싫다고 하면 끄기
      </label>
      {!canShare && (
        <div className={`rounded-xl border-2 ${pcAuto ? 'border-sky-400 bg-sky-400/10' : 'border-slate-700'} px-3 py-2 flex flex-col gap-1.5`}>
          <label className={`flex items-center gap-2 ${big ? 'text-base' : 'text-xs'} text-slate-200 font-bold`}>
            <input
              type="checkbox"
              checked={pcAuto}
              onChange={(e) => {
                setPcAuto(e.target.checked);
                try {
                  localStorage.setItem(PC_AUTO_KEY, e.target.checked ? '1' : '0');
                } catch {}
              }}
              className="w-5 h-5"
            />
            🖨️ ✅ 이걸로! 누르면 이 컴퓨터로 바로 인쇄 (이 노트북에 기억)
          </label>
          <div className={`flex items-center gap-2 ${big ? 'text-base' : 'text-xs'} text-slate-300`}>
            인쇄 크기
            {[-1, 1].map((d) => (
              <button
                key={d}
                className={`${btnBg} rounded-lg px-3 py-1 font-black`}
                onClick={() =>
                  setPrintScale((v) => {
                    const n = Math.min(110, Math.max(80, v + d));
                    try {
                      localStorage.setItem(PC_SCALE_KEY, String(n));
                    } catch {}
                    return n;
                  })
                }
              >
                {d < 0 ? '➖' : '➕'}
              </button>
            ))}
            <b className="text-white">{printScale}%</b>
            <span className="text-slate-500">가장자리가 잘려 나오면 ➖ (97~98% 쯤)</span>
          </div>
        </div>
      )}
      {result && (
        <div className="bg-slate-950/60 border-2 border-emerald-500 rounded-xl p-3 flex flex-col gap-2">
          <p className={`font-black text-emerald-300 ${big ? 'text-lg' : ''}`}>🎉 엽서 완성!</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={result.url} alt="완성된 엽서" className="w-full rounded-lg" style={{ maxHeight: big ? '40vh' : undefined, objectFit: 'contain' }} />
          <div className={`grid ${canShare ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
            {canShare && (
              <button className="bg-emerald-500 text-slate-900 font-black rounded-xl py-3" onClick={() => giveFile(result.blob, fileName, true)}>
                📤 셀피로 · 사진첩
              </button>
            )}
            <button className={`${btnBg} border-2 border-emerald-500 font-black rounded-xl py-3`} onClick={() => giveFile(result.blob, fileName, false)}>
              ⬇️ 파일로 받기
            </button>
          </div>
          {!canShare && (
            <button
              className="bg-sky-400 text-slate-900 font-black rounded-xl py-3"
              onClick={() => printPostcardOnPc(result.url, orient === 'landscape', printScale)}
            >
              🖨️ 이 컴퓨터로 인쇄 {pcAuto ? '(한 번 더)' : ''}
            </button>
          )}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {inKakao ? <b className="text-amber-300">💬 카카오톡 안이라 저장이 막혀 — 위 노란 상자의 "크롬으로 열기"를 눌러줘. </b> : null}안 되면 위 엽서
            그림을 <b>꾹 눌러서 "이미지 저장"</b>. 카카오톡 안에서 연 화면이면 저장이 막힐 수 있어 → 크롬이나 삼성 인터넷으로 열어줘.
          </p>
        </div>
      )}
    </div>
  );

  const fineControls = (
    <>
      <p className={`${big ? 'text-sm' : 'text-xs'} text-slate-400`}>🟩 초록 지우기</p>
      <div className="grid grid-cols-3 gap-2">
        {(['weak', 'normal', 'strong'] as const).map((k) => (
          <button key={k} className={chip(strength === k)} onClick={() => setStrength(k)}>
            {k === 'weak' ? '약하게' : k === 'normal' ? '보통' : '세게'}
          </button>
        ))}
      </div>
      {!big && (
        <p className="text-[11px] text-slate-400 leading-relaxed">
          옷·머리가 같이 지워지면 <b>약하게</b>, 초록이 남으면 <b>세게</b>. 초록 옷을 입은 친구는 옷이 지워져 — 겉옷을 벗거나 다른 색 옷으로.
        </p>
      )}
      <p className={`${big ? 'text-sm' : 'text-xs'} text-slate-400`}>
        ✋ 크기·자리를 바꿀 것 고르기 <span className="text-slate-500">(사진에서 눌러도 바뀜 · 끌어서 옮기기 · 두 손가락 크기)</span>
      </p>
      <div className={`grid ${insectShown ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
        <button className={chip(sel === 'kid')} onClick={() => setSel('kid')}>
          🧒 아이
        </button>
        {insectShown && (
          <button className={chip(sel === 'insect')} onClick={() => setSel('insect')}>
            🐞 곤충
          </button>
        )}
      </div>
      <button className={`${btn} ${btnBg}`} onClick={rotate} disabled={!live && !hasShot}>
        ↻ 사진이 옆으로 누웠으면 돌리기 (90°){rot ? ` · 지금 ${rot}°` : ''}
      </button>
      <div className="grid grid-cols-4 gap-2">
        <button className={`${btn} ${btnBg}`} onClick={() => resize(1 / 1.1)}>
          ➖ {sel === 'kid' ? '🧒' : '🐞'} 작게
        </button>
        <button className={`${btn} ${btnBg}`} onClick={() => resize(1.1)}>
          ➕ {sel === 'kid' ? '🧒' : '🐞'} 크게
        </button>
        <button className={`${btn} ${btnBg}`} onClick={() => setFront((f) => (f === 'kid' ? 'insect' : 'kid'))}>
          {front === 'kid' ? '🐞 앞으로' : '🧒 앞으로'}
        </button>
        <button className={`${btn} ${btnBg}`} onClick={() => setFlip((f) => !f)}>
          ↔️ 거울
        </button>
      </div>
      {!!deco?.items.length && !override && (
        <button
          className={`${btn} ${decoOn ? 'bg-pink-300 text-pink-950' : btnBg}`}
          aria-pressed={decoOn}
          onClick={() => {
            setDecoOn((v) => !v);
            setTick((t) => t + 1);
          }}
        >
          🎀 꾸민 스티커 {decoOn ? '보이는 중' : '숨김'}
        </button>
      )}
      <button className={`${btn} ${btnBg}`} onClick={() => setLayers(DEFAULTS[orient])}>
        ↩️ 자리 처음대로
      </button>
    </>
  );

  const status = (
    <>
      <p className={`${big ? 'text-sm' : 'text-[11px]'} text-slate-400`}>
        {cutState === 'loading'
          ? '✂️ 곤충만 오려내는 중… (이 기기에서 처음이면 30초쯤 — 그동안 카메라를 켜도 돼)'
          : cutState === 'ok'
            ? '✅ 곤충 준비 끝'
            : '⚠️ 곤충 오리기가 안 돼서 카드 모양으로 넣었어. 그대로 뽑아도 돼.'}
      </p>
      <div className={`flex flex-wrap items-center gap-2 ${big ? 'text-sm' : 'text-xs'}`}>
        <label className="cursor-pointer bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold px-3 py-1.5 rounded-lg">
          🧪 곤충 자리에 다른 그림 넣기
          <input type="file" accept="image/*" className="hidden" onChange={(e) => (pickInsectFile(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        {override && (
          <>
            <span className="text-amber-300 break-all">지금: {override.name} (테스트용 · 곤충 기록은 그대로)</span>
            <button className="bg-slate-700 px-3 py-1.5 rounded-lg font-bold" onClick={() => setOverride(null)}>
              ↩️ 원래 곤충으로
            </button>
          </>
        )}
      </div>
      {live && dark && (
        <div className="rounded-lg border border-amber-400 bg-amber-950/70 p-2 text-sm text-amber-100" style={{ wordBreak: 'keep-all' }}>
          <b>⬛ 카메라 화면이 새까매!</b> 카메라가 켜지긴 했는데 영상이 안 들어오고 있어.
          <br />① 폰을 연결했으면 <b>폰 잠금을 풀고</b> 알림의 <b>&quot;카메라 사용 시작&quot;</b> 누르기
          <br />② 폰·노트북에서 <b>카메라 앱·미러링·영상통화</b>가 켜져 있으면 끄기 (카메라는 한 곳만 쓸 수 있어)
          <br />③ 갤럭시북 내장 카메라면 <b>카메라 끄기 키(Fn+F10)</b> 풀기
          <br />④ 위 <b>카메라 고르기</b>에서 다른 카메라로 바꿔보기
        </div>
      )}
      {msg && <p className="text-sm text-red-400">{msg}</p>}
      {note && <p className="text-sm text-emerald-300">{note}</p>}
    </>
  );

  // 카메라(video)는 화면 배치가 바뀌어도 같은 자리에 두어야 끊기지 않는다
  const video = <video ref={videoRef} playsInline muted className="hidden" />;
  if (big) {
    return (
      <>
        {video}
        <div className="fixed inset-0 z-[60] bg-slate-950 flex" style={{ wordBreak: 'keep-all' }}>
          {preview}
          <aside className="w-[24rem] max-w-[40vw] shrink-0 overflow-y-auto bg-slate-900 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="font-black text-lg">
                📸 {insect.nickname} <span className="text-sm font-normal text-slate-400">{kidName}</span>
              </p>
              <button className="text-sm bg-slate-800 px-3 py-1.5 rounded-lg" onClick={() => toggleBig(false)}>
                ✖ 작은 화면
              </button>
            </div>
            {kakaoBanner}
            {shootControls}
            {finishControls}
            {orientRow}
            {bgRow}
            {fineControls}
            {status}
            {screenLink}
          </aside>
        </div>
      </>
    );
  }

  return (
    <>
      {video}
      <div className="flex flex-col gap-3">
        <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2 text-sm">
          {kakaoBanner}
          <button onClick={() => toggleBig(true)} className="bg-violet-500 text-white font-black py-3 rounded-xl">
            📺 큰 화면으로 (모니터 · 아이가 보면서 고르기)
          </button>
          {screenLink}
          {orientRow}
          {status}
        </div>

        {preview}

        <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2">
          {shootControls}
          {finishControls}
          {bgRow}
          {fineControls}
        </div>

        <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-sm">☁️ 보관된 엽서 {saved ? `(${saved.length}장)` : ''}</p>
            <button className="text-xs bg-slate-900 px-3 py-1.5 rounded-lg" onClick={loadSaved}>
              🔄 새로고침
            </button>
          </div>
          {savedErr && <p className="text-xs text-red-400">{savedErr}</p>}
          {saved && !saved.length && !savedErr && <p className="text-xs text-slate-400">아직 없어. 찍고 "✅ 이걸로!" 를 누르면 여기 생겨.</p>}
          <div className="grid grid-cols-3 gap-2">
            {(saved || []).map((p, i) => (
              <div key={p.id} className="bg-slate-900 rounded-lg p-1.5 flex flex-col gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/jpeg;base64,${p.image_base64}`} alt="" className="w-full rounded" />
                <span className="text-[10px] text-slate-400 text-center">
                  {new Date(p.created_at).toLocaleString('ko-KR', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <button
                  className="text-xs bg-emerald-500 text-slate-900 font-bold rounded py-1"
                  onClick={() => giveSaved([p], i)}
                >
                  {framed ? '🖼️ ' : ''}
                  {canShare ? '📤 셀피로' : '⬇️ 받기'}
                </button>
                <button className="text-[10px] text-slate-400 underline" onClick={() => removeSaved(p.id)}>
                  🗑️ 지우기
                </button>
              </div>
            ))}
          </div>
          {saved && saved.length > 0 && (
            <>
              <button className="bg-emerald-500 text-slate-900 font-black rounded-xl py-2.5 text-sm" onClick={() => giveSaved(saved, 0)}>
                {framed ? '🖼️ 액자용으로 ' : ''}전부 {canShare ? '📤 보내기' : '⬇️ 받기'} ({saved.length}장)
              </button>
              <p className="text-[11px] text-slate-400">
                {framed
                  ? '🖼️ 액자용이 켜져 있어서 옛 엽서도 액자 창 안에 쏙 들어가게 줄여서 줘 (바깥은 흰 여백).'
                  : '액자에 넣을 거면 위 "🖼️ 액자에 넣을 거야" 를 켜면 옛 엽서도 줄여서 줘.'}
              </p>
            </>
          )}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            캐논 셀피 <b>엽서 용지(100×148mm)</b> 크기 JPG. Canon PRINT 앱에서 용지 <b>엽서 크기</b>로 뽑으면 돼. 노트북(큰 화면)으로 찍었으면 직원 폰에서 같은
            아이를 열고 여기서 📤 → Canon PRINT.
            <br />
            🔒 보관된 엽서는 직원 암호로만 볼 수 있어 (아이 화면에서는 안 보임).
          </p>
        </div>
      </div>
    </>
  );
}

// ── 그리기 도우미 ──
/** src(sw×sh)를 rot(0·90·180·270)도 돌려 outW×outH 캔버스에 꽉 차게 그린다 */
function drawRotated(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, rot: number, outW: number, outH: number, sx = 0, sy = 0) {
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const dw = rot % 180 ? outH : outW;
  const dh = rot % 180 ? outW : outH;
  ctx.drawImage(src, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

type Box = { x: number; y: number; w: number; h: number };

let probe: HTMLCanvasElement | null = null;
/**
 * 영상 둘레의 **완전히 까만 띠**(레터박스)를 빼고 진짜 화면이 있는 자리를 찾는다.
 * 줄(세로줄·가로줄)마다 제일 밝은 점이 아주 어두우면(24 미만) 띠로 본다 — 어두운 진짜 장면도 밝은 점이 하나쯤은 있어서 안 잘린다.
 * 전부 까마면 null (그때는 "카메라 화면이 새까매" 안내가 뜬다). 띠가 없으면 영상 전체.
 */
function findContent(src: CanvasImageSource, sw: number, sh: number): Box | null {
  const S = 160;
  const k = S / Math.max(sw, sh);
  const w = Math.max(1, Math.round(sw * k));
  const h = Math.max(1, Math.round(sh * k));
  if (!probe) probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const x = probe.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const colMax = new Uint8Array(w);
  const rowMax = new Uint8Array(h);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const i = (yy * w + xx) * 4;
      const v = Math.max(d[i], d[i + 1], d[i + 2]);
      if (v > colMax[xx]) colMax[xx] = v;
      if (v > rowMax[yy]) rowMax[yy] = v;
    }
  const T = 24;
  let x0 = 0;
  while (x0 < w && colMax[x0] < T) x0++;
  let x1 = w - 1;
  while (x1 > x0 && colMax[x1] < T) x1--;
  let y0 = 0;
  while (y0 < h && rowMax[y0] < T) y0++;
  let y1 = h - 1;
  while (y1 > y0 && rowMax[y1] < T) y1--;
  if (x0 >= w || y0 >= h || x1 - x0 < w * 0.15 || y1 - y0 < h * 0.15) return null;
  // 가장자리 흐린 줄 한 칸씩 더 안쪽으로
  const bx = Math.min(sw, Math.round((x0 + (x0 > 0 ? 1 : 0)) / k));
  const by = Math.min(sh, Math.round((y0 + (y0 > 0 ? 1 : 0)) / k));
  const ex = Math.max(bx + 1, Math.round((x1 + 1 - (x1 < w - 1 ? 1 : 0)) / k));
  const ey = Math.max(by + 1, Math.round((y1 + 1 - (y1 < h - 1 ? 1 : 0)) / k));
  return { x: bx, y: by, w: Math.min(sw, ex) - bx, h: Math.min(sh, ey) - by };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** 카드 그림 가장자리를 투명하게 흐려서 (흐린 바탕에 스며들게) — 🃏 내 카드 그대로 */
function featherImage(im: HTMLImageElement) {
  const S = 1024;
  const w = im.naturalWidth >= im.naturalHeight ? S : Math.round((S * im.naturalWidth) / im.naturalHeight);
  const h = im.naturalWidth >= im.naturalHeight ? Math.round((S * im.naturalHeight) / im.naturalWidth) : S;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.drawImage(im, 0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';
  const edge = 0.1;
  const gx = x.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgba(0,0,0,0)');
  gx.addColorStop(edge, 'rgba(0,0,0,1)');
  gx.addColorStop(1 - edge, 'rgba(0,0,0,1)');
  gx.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gx;
  x.fillRect(0, 0, w, h);
  const gy = x.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(edge, 'rgba(0,0,0,1)');
  gy.addColorStop(1 - edge, 'rgba(0,0,0,1)');
  gy.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gy;
  x.fillRect(0, 0, w, h);
  return c;
}

/** 아이 사진(초록 지운 것)의 그 자리가 비어 있지 않은가 — u·v 는 사진 안 0~1 위치. 못 읽으면 true(예전처럼 네모 전체) */
function opaqueAt(c: HTMLCanvasElement, u: number, v: number, mirrored: boolean) {
  try {
    const x = Math.floor((mirrored ? 1 - u : u) * c.width);
    const y = Math.floor(v * c.height);
    if (x < 0 || y < 0 || x >= c.width || y >= c.height) return false;
    return c.getContext('2d')!.getImageData(x, y, 1, 1).data[3] > 40;
  } catch {
    return true;
  }
}

/** 아이·곤충이 엽서 위 어디에 얼마나 크게 그려지는지 (px). insectAspect = 곤충 그림 폭/높이 */
function layerRect(k: LayerKey, l: Layer, W: number, H: number, kid: HTMLCanvasElement | null, insectAspect = 1) {
  let w: number;
  let h: number;
  if (k === 'kid') {
    if (!kid) return null;
    h = l.s * H;
    w = (h * kid.width) / kid.height;
  } else {
    // 곤충은 긴 변 = s (넓적한 곤충이 너무 커지지 않게)
    const long = l.s * H;
    if (insectAspect >= 1) {
      w = long;
      h = long / insectAspect;
    } else {
      h = long;
      w = long * insectAspect;
    }
  }
  return { x: l.cx * W - w / 2, y: l.by * H - h, w, h };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, keepPath = false) {
  if (!keepPath) ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function frameGradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, colors: string[]) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  colors.forEach((c, i) => g.addColorStop(colors.length === 1 ? 0 : i / (colors.length - 1), c));
  return g;
}

/** 폭에 맞을 때까지 글자를 줄여서 쓴다 */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, weight: number, font: string) {
  let s = size;
  ctx.font = `${weight} ${s}px ${font}`;
  while (s > size * 0.5 && ctx.measureText(text).width > maxW) {
    s *= 0.92;
    ctx.font = `${weight} ${s}px ${font}`;
  }
  ctx.fillText(text, x, y, maxW);
}

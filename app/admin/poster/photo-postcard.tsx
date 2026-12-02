'use client';

// 📸 엽서 사진 — 내가 만든 곤충이랑 같이 찍기 (2026-12-02 Jin, 부산 촬영부스)
//
// 초록 화면 앞에서 직원 폰으로 아이를 찍으면 → 초록을 지우고(lib/chroma-key) → 그 아이 곤충(곤충만 오린 것, lib/cutout)과
// 합쳐 → 캐논 셀피 **엽서 용지(100×148mm)** 크기 JPG 로 저장 → Canon PRINT 앱에서 엽서 크기로 뽑는다 (셀피 카드와 같은 길).
//
// - 카메라 화면이 **곧 엽서 미리보기**다 (아이가 곤충 옆에 서는 자리를 보고 찍을 수 있게). 찍을 때 3·2·1.
// - 찍은 뒤 손가락으로 아이·곤충을 끌어서 옮기고, 두 손가락으로 크기 조절. 버튼으로도 된다.
// - 🔒 아이 사진은 이 폰 화면 안에서만 만든다. **서버로 안 보내고 저장도 안 한다** (아동 개인정보).
//   남는 건 직원이 저장한 엽서 그림 파일뿐 → 뽑은 뒤 폰 사진첩에서 지우면 된다.
//
// 크기: 엽서 세로 1200×1776 (100×148mm 에 약 305dpi) / 가로 1776×1200.
// 셀피 테두리 없음 인쇄는 가장자리 1~2mm 가 잘린다 → 글자는 가장자리에서 4mm 안쪽에만.

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { Insect, Player } from '@/lib/types';
import { displayTicket } from '@/lib/ticket';
import { tierForVisit } from '@/lib/card';
import { GAME_NAME } from '@/lib/brand';
import { SITE_URL } from '@/lib/site';
import { eventFor } from '@/lib/event-config';
import { cutoutInsect } from '@/lib/cutout';
import { chromaKey, KeyStrength } from '@/lib/chroma-key';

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

const SIZE: Record<Orient, [number, number]> = { portrait: [1200, 1776], landscape: [1776, 1200] };
const PREVIEW_SCALE = 0.5;
// 아이는 아래 이름 띠 뒤로 발이 숨게(사진 아래 잘린 자리가 안 보이게), 곤충은 이름 띠 바로 위
const DEFAULTS: Record<Orient, Layers> = {
  portrait: { kid: { cx: 0.34, by: 1.0, s: 0.8 }, insect: { cx: 0.66, by: 0.83, s: 0.62 } },
  landscape: { kid: { cx: 0.3, by: 1.0, s: 0.95 }, insect: { cx: 0.67, by: 0.8, s: 0.62 } },
};

interface Props {
  insect: Insect;
  owner: Pick<Player, 'display_name' | 'ticket_code'> | null;
  visit: number;
  order: number;
  pin: string | null;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

export default function PhotoPostcard({ insect, owner, visit, order, pin }: Props) {
  const [orient, setOrient] = useState<Orient>('portrait');
  const [strength, setStrength] = useState<KeyStrength>('normal');
  const [layers, setLayers] = useState<Layers>(DEFAULTS.portrait);
  const [front, setFront] = useState<LayerKey>('kid');
  const [sel, setSel] = useState<LayerKey>('kid');
  const [flip, setFlip] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [live, setLive] = useState(false);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState('');
  const [cutState, setCutState] = useState<'loading' | 'ok' | 'fail'>('loading');
  const [saving, setSaving] = useState(false);
  const [hasShot, setHasShot] = useState(false);
  const [tick, setTick] = useState(0); // 다시 그리기 신호

  const previewRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const procRef = useRef<HTMLCanvasElement | null>(null); // 카메라 한 장면(작게, 초록 지움)
  const rawRef = useRef<HTMLCanvasElement | null>(null); // 찍은 사진 원본 (세기를 바꾸면 다시 지운다)
  const kidRef = useRef<HTMLCanvasElement | null>(null); // 찍은 사진 (초록 지움, 큰 것)
  const bgRef = useRef<HTMLCanvasElement | null>(null); // 흐린 배경
  const fullRef = useRef<HTMLImageElement | null>(null); // 곤충 그림 통째 (오리기 실패 때)
  const cutRef = useRef<HTMLImageElement | null>(null);
  const markRef = useRef<HTMLImageElement | null>(null);
  const qrRef = useRef<HTMLImageElement | null>(null);
  const stateRef = useRef({ layers, front, flip, orient, strength });
  stateRef.current = { layers, front, flip, orient, strength };

  const insectAspect = () => (cutRef.current ? cutRef.current.naturalWidth / cutRef.current.naturalHeight : 1);
  const tier = tierForVisit(visit, insect.level);
  const ticket = owner?.ticket_code ?? null;
  const kidName = owner?.display_name && owner.display_name !== insect.nickname ? owner.display_name : '';
  const eventName = eventFor(insect.created_at).name;
  const frameColors = (tier.frame.match(/#[0-9a-f]{6}/gi) || ['#3f4a63', '#4a5570']).slice(0, 6);

  // ── 곤충 그림 · 곤충만 오리기 · 로고 · QR 준비 ──
  useEffect(() => {
    let dead = false;
    const src = `data:${insect.mime_type || 'image/jpeg'};base64,${insect.image_base64}`;
    setCutState('loading');
    cutRef.current = null;
    loadImg(src)
      .then((im) => {
        if (dead) return;
        fullRef.current = im;
        // 흐린 배경 = 곤충 그림을 아주 작게 줄였다 키우기 (사파리는 canvas blur 가 안 되는 기기가 있어서)
        const tiny = document.createElement('canvas');
        tiny.width = 24;
        tiny.height = 24;
        tiny.getContext('2d')!.drawImage(im, 0, 0, 24, 24);
        bgRef.current = tiny;
        setTick((t) => t + 1);
      })
      .catch(() => {});
    cutoutInsect(insect.id, src, 1024)
      .then(async (c) => {
        if (dead) return;
        if (!c) return setCutState('fail');
        cutRef.current = await loadImg(c.src);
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
  }, [insect.id, insect.image_base64, insect.mime_type]);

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

  // ── 엽서 그리기 (미리보기·저장 같은 함수) ──
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number, kid: HTMLCanvasElement | null) => {
      const { layers: L, front: fr, flip: fl } = stateRef.current;
      const u = Math.min(W, H) / 1000;
      const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
      ctx.clearRect(0, 0, W, H);
      // 1) 배경
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, W, H);
      if (bgRef.current) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const side = Math.max(W, H) * 1.15;
        ctx.globalAlpha = 0.85;
        ctx.drawImage(bgRef.current, (W - side) / 2, (H - side) / 2, side, side);
        ctx.globalAlpha = 1;
      }
      const shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(2,6,23,0.25)');
      shade.addColorStop(0.6, 'rgba(2,6,23,0.05)');
      shade.addColorStop(1, 'rgba(2,6,23,0.55)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);
      // 가운데 은은한 빛
      const glow = ctx.createRadialGradient(W * 0.55, H * 0.45, 0, W * 0.55, H * 0.45, Math.max(W, H) * 0.6);
      glow.addColorStop(0, 'rgba(255,255,255,0.18)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 2) 아이 · 곤충 (뒤 → 앞)
      const order: LayerKey[] = fr === 'kid' ? ['insect', 'kid'] : ['kid', 'insect'];
      for (const k of order) {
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
        if (k === 'insect') {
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
      }

      // 3) 머리 띠 — 게임 이름
      const safe = 0.045 * Math.min(W, H) + 14 * u; // 테두리 + 4mm 안쪽
      const topH = 92 * u;
      const tg = ctx.createLinearGradient(0, 0, 0, safe + topH + 30 * u);
      tg.addColorStop(0, 'rgba(2,6,23,0.85)');
      tg.addColorStop(1, 'rgba(2,6,23,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, W, safe + topH + 30 * u);
      const markS = 74 * u;
      ctx.font = `900 ${52 * u}px ${font}`;
      const title = GAME_NAME;
      const tw = ctx.measureText(title).width;
      const total = (markRef.current ? markS + 16 * u : 0) + tw;
      let x = (W - total) / 2;
      const ty = safe + topH / 2;
      if (markRef.current) {
        ctx.drawImage(markRef.current, x, ty - markS / 2, markS, markS);
        x += markS + 16 * u;
      }
      ctx.fillStyle = '#fff';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 12 * u;
      ctx.fillText(title, x, ty);
      ctx.shadowBlur = 0;

      // 4) 아래 이름 띠
      const panelH = (W > H ? 210 : 250) * u;
      const py = H - safe - panelH;
      const pg = ctx.createLinearGradient(0, py - 60 * u, 0, H);
      pg.addColorStop(0, 'rgba(2,6,23,0)');
      pg.addColorStop(0.25, 'rgba(2,6,23,0.93)');
      pg.addColorStop(1, 'rgba(2,6,23,0.96)');
      ctx.fillStyle = pg;
      ctx.fillRect(0, py - 60 * u, W, H - py + 60 * u);
      const qrS = qrRef.current ? panelH - 20 * u : 0;
      const textW = W - safe * 2 - (qrS ? qrS + 24 * u : 0);
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      // LV 뱃지
      const lv = `LV.${insect.level ?? 1}`;
      ctx.font = `900 ${40 * u}px ${font}`;
      const lvW = ctx.measureText(lv).width + 30 * u;
      roundRect(ctx, safe, py + 8 * u, lvW, 54 * u, 27 * u);
      ctx.fillStyle = frameGradient(ctx, safe, py, lvW, 54 * u, frameColors);
      ctx.fill();
      ctx.fillStyle = tier.ink;
      ctx.fillText(lv, safe + 15 * u, py + 50 * u);
      // 곤충 이름
      ctx.fillStyle = '#fff';
      fitText(ctx, insect.nickname || '내 곤충', safe + lvW + 18 * u, py + 54 * u, textW - lvW - 18 * u, 64 * u, 900, font);
      // 아이 · 종류
      ctx.fillStyle = '#e2e8f0';
      const sub = [kidName ? `${kidName}의 곤충` : null, insect.species].filter(Boolean).join(' · ');
      fitText(ctx, sub, safe, py + 128 * u, textW, 42 * u, 700, font);
      // 행사 · 번호
      ctx.fillStyle = '#fcd34d';
      const foot = [eventName, ticket ? `No.${displayTicket(ticket)}` : null].filter(Boolean).join('  ·  ');
      fitText(ctx, foot, safe, py + (W > H ? 188 : 200) * u, textW, 34 * u, 800, font);
      if (qrRef.current && qrS) {
        const qx = W - safe - qrS;
        const qy = py + 10 * u;
        ctx.fillStyle = '#fff';
        roundRect(ctx, qx - 6 * u, qy - 6 * u, qrS + 12 * u, qrS + 12 * u, 10 * u);
        ctx.fill();
        ctx.drawImage(qrRef.current, qx, qy, qrS, qrS);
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
    [insect.id, insect.nickname, insect.level, insect.species, kidName, eventName, ticket, tier.key],
  );

  // ── 미리보기 다시 그리기 (카메라가 꺼져 있을 때) ──
  useEffect(() => {
    if (live) return;
    const c = previewRef.current;
    if (!c) return;
    const [W, H] = SIZE[orient];
    c.width = Math.round(W * PREVIEW_SCALE);
    c.height = Math.round(H * PREVIEW_SCALE);
    draw(c.getContext('2d')!, c.width, c.height, kidRef.current);
  }, [live, orient, layers, front, flip, tick, draw, hasShot]);

  // ── 카메라 ──
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  async function startCamera(face = facing) {
    setMsg('');
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: face, width: { ideal: 1920 }, height: { ideal: 1920 } },
        audio: false,
      });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setFlip(face === 'user');
      setLive(true);
    } catch {
      setMsg('카메라를 못 켰어. 주소창 옆 🔒 에서 카메라 허용을 눌러주거나, 아래 "사진 파일 고르기"로 해줘.');
    }
  }

  // 카메라가 켜져 있는 동안: 장면마다 초록 지우고 엽서에 얹어 보여준다
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const c = previewRef.current!;
    const [W, H] = SIZE[orient];
    c.width = Math.round(W * PREVIEW_SCALE);
    c.height = Math.round(H * PREVIEW_SCALE);
    const ctx = c.getContext('2d')!;
    if (!procRef.current) procRef.current = document.createElement('canvas');
    const p = procRef.current;
    const pctx = p.getContext('2d', { willReadFrequently: true })!;
    const loop = () => {
      const v = videoRef.current;
      if (v && v.videoWidth) {
        const k = 420 / Math.max(v.videoWidth, v.videoHeight);
        p.width = Math.round(v.videoWidth * k);
        p.height = Math.round(v.videoHeight * k);
        pctx.drawImage(v, 0, 0, p.width, p.height);
        const img = pctx.getImageData(0, 0, p.width, p.height);
        chromaKey(img, stateRef.current.strength);
        pctx.putImageData(img, 0, 0);
        draw(ctx, c.width, c.height, p);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [live, orient, draw]);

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

  async function shoot() {
    if (!live || count) return;
    for (let n = 3; n >= 1; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 800));
    }
    setCount(0);
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const raw = document.createElement('canvas');
    raw.width = v.videoWidth;
    raw.height = v.videoHeight;
    raw.getContext('2d')!.drawImage(v, 0, 0);
    rawRef.current = raw;
    stopCamera();
    keyRaw();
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

  function changeOrient(o: Orient) {
    setOrient(o);
    setLayers(DEFAULTS[o]);
  }

  // ── 끌어서 옮기기 · 두 손가락 크기 ──
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ key: LayerKey; startDist: number; startS: number } | null>(null);
  function toUnit(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function onDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toUnit(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) {
      const [W, H] = SIZE[orient];
      const kidSrc = live ? procRef.current : kidRef.current;
      const hit = ([front, front === 'kid' ? 'insect' : 'kid'] as LayerKey[]).find((k) => {
        const r = layerRect(k, layers[k], W, H, kidSrc, insectAspect());
        return r && p.x * W >= r.x && p.x * W <= r.x + r.w && p.y * H >= r.y && p.y * H <= r.y + r.h;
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
      setLayers((L) => ({ ...L, [key]: { ...L[key], s: clamp(drag.current!.startS * ratio, 0.15, 2.2) } }));
    } else {
      const dx = (p.x - prev.x) / (pointers.current.size || 1);
      const dy = (p.y - prev.y) / (pointers.current.size || 1);
      setLayers((L) => ({ ...L, [key]: { ...L[key], cx: clamp(L[key].cx + dx, -0.3, 1.3), by: clamp(L[key].by + dy, 0.2, 1.6) } }));
    }
  }
  function onUp(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) drag.current = null;
  }
  function resize(k: number) {
    setLayers((L) => ({ ...L, [sel]: { ...L[sel], s: clamp(L[sel].s * k, 0.15, 2.2) } }));
  }

  // ── 저장 ──
  async function render(): Promise<Blob | null> {
    const [W, H] = SIZE[orient];
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    draw(c.getContext('2d')!, W, H, kidRef.current);
    return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/jpeg', 0.95));
  }
  const fileName = `G7BB_postcard_${ticket ?? 'insect'}_${order}.jpg`;
  async function save(share: boolean) {
    setSaving(true);
    setMsg('');
    try {
      const blob = await render();
      if (!blob) throw new Error('no blob');
      const file = new File([blob], fileName, { type: 'image/jpeg' });
      if (share && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'G7BB 엽서' });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err: any) {
      if (err?.name !== 'AbortError') setMsg('엽서 그림을 못 만들었어. 한 번 더 눌러줘.');
    } finally {
      setSaving(false);
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
  const btn = 'py-2.5 rounded-xl text-sm font-bold';
  const chip = (on: boolean) => `${btn} ${on ? 'bg-sky-400 text-slate-900' : 'bg-slate-900'}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <button className={chip(orient === 'portrait')} onClick={() => changeOrient('portrait')}>
            📱 세로 엽서
          </button>
          <button className={chip(orient === 'landscape')} onClick={() => changeOrient('landscape')}>
            🖼️ 가로 엽서
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          {cutState === 'loading'
            ? '✂️ 곤충만 오려내는 중… (이 폰에서 처음이면 30초쯤 — 그동안 카메라를 켜도 돼)'
            : cutState === 'ok'
              ? '✅ 곤충 오리기 끝 — 손가락으로 아이·곤충을 끌어서 옮기고, 두 손가락으로 크기를 바꿔.'
              : '⚠️ 곤충 오리기가 안 돼서 카드 모양으로 넣었어. 그대로 뽑아도 돼.'}
        </p>
      </div>

      <div className="relative mx-auto w-full" style={{ maxWidth: orient === 'portrait' ? 380 : 560 }}>
        <canvas
          ref={previewRef}
          className="w-full rounded-lg shadow-2xl touch-none select-none"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        {count > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-[7rem] font-black text-white drop-shadow-[0_0_20px_rgba(0,0,0,0.8)]">{count}</span>
          </div>
        )}
        {!live && !hasShot && (
          <div className="absolute inset-x-0 bottom-[22%] flex justify-center pointer-events-none">
            <span className="bg-black/60 text-white text-sm font-bold px-3 py-1.5 rounded-full">👇 카메라 켜고 아이를 찍어줘</span>
          </div>
        )}
        <video ref={videoRef} playsInline muted className="hidden" />
      </div>

      {msg && <p className="text-center text-sm text-red-400">{msg}</p>}

      <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2">
        {live ? (
          <>
            <button onClick={shoot} disabled={!!count} className="bg-rose-500 text-white text-lg font-black py-4 rounded-xl disabled:opacity-60">
              📸 찍기 (3·2·1)
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                className={`${btn} bg-slate-900`}
                onClick={() => {
                  const f = facing === 'user' ? 'environment' : 'user';
                  setFacing(f);
                  startCamera(f);
                }}
              >
                🔄 앞/뒤 카메라
              </button>
              <button className={`${btn} bg-slate-900`} onClick={stopCamera}>
                ✖ 카메라 끄기
              </button>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => startCamera()} className="col-span-2 bg-rose-500 text-white text-lg font-black py-4 rounded-xl">
              {hasShot ? '🔁 다시 찍기' : '📷 카메라 켜기'}
            </button>
            <label className={`${btn} bg-slate-900 text-center cursor-pointer col-span-2`}>
              🖼️ 사진 파일 고르기 <span className="font-normal text-slate-400">(카메라가 안 켜질 때)</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
            </label>
          </div>
        )}

        <p className="text-xs text-slate-400 mt-1">🟩 초록 지우기</p>
        <div className="grid grid-cols-3 gap-2">
          {(['weak', 'normal', 'strong'] as const).map((k) => (
            <button key={k} className={chip(strength === k)} onClick={() => setStrength(k)}>
              {k === 'weak' ? '약하게' : k === 'normal' ? '보통' : '세게'}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          옷·머리가 같이 지워지면 <b>약하게</b>, 초록이 남으면 <b>세게</b>. 초록 옷을 입은 친구는 옷이 지워져 — 겉옷을 벗거나 다른 색 옷으로.
        </p>

        <p className="text-xs text-slate-400 mt-1">
          ✋ 고른 것: <b className="text-white">{sel === 'kid' ? '🧒 아이' : '🐞 곤충'}</b> (사진에서 누르면 바뀜)
        </p>
        <div className="grid grid-cols-4 gap-2">
          <button className={`${btn} bg-slate-900`} onClick={() => resize(1 / 1.1)}>
            ➖ 작게
          </button>
          <button className={`${btn} bg-slate-900`} onClick={() => resize(1.1)}>
            ➕ 크게
          </button>
          <button className={`${btn} bg-slate-900`} onClick={() => setFront((f) => (f === 'kid' ? 'insect' : 'kid'))}>
            {front === 'kid' ? '🐞 앞으로' : '🧒 앞으로'}
          </button>
          <button className={`${btn} bg-slate-900`} onClick={() => setFlip((f) => !f)}>
            ↔️ 아이 뒤집기
          </button>
        </div>
        <button className={`${btn} bg-slate-900`} onClick={() => setLayers(DEFAULTS[orient])}>
          ↩️ 자리 처음대로
        </button>
      </div>

      <div className="bg-slate-800 rounded-2xl p-3 flex flex-col gap-2">
        <div className={`grid ${canShare ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
          {canShare && (
            <button onClick={() => save(true)} disabled={saving || live} className="bg-emerald-500 text-slate-900 font-black py-3 rounded-xl disabled:opacity-50">
              📤 사진에 저장 · 셀피로 보내기
            </button>
          )}
          <button
            onClick={() => save(false)}
            disabled={saving || live}
            className={`${canShare ? 'bg-slate-900 border-2 border-emerald-500' : 'bg-emerald-500 text-slate-900'} font-black py-3 rounded-xl disabled:opacity-50`}
          >
            {saving ? '만드는 중…' : '⬇️ 엽서 그림 저장'}
          </button>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          캐논 셀피 <b>엽서 용지(100×148mm)</b> 크기 JPG ({SIZE[orient].join('×')}). Canon PRINT 앱에서 용지 <b>엽서 크기</b>로 뽑으면 돼.
          {canShare ? ' 📤 를 누르면 공유 화면에서 "이미지 저장" 이나 Canon PRINT 를 바로 고를 수 있어.' : ''}
          <br />🔒 아이 사진은 서버에 안 올라가. 뽑은 뒤엔 폰 사진첩에서 지워줘.
        </p>
      </div>
    </div>
  );
}

// ── 그리기 도우미 ──
function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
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

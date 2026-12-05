// 🖼️ 📸 엽서 사진 배경 (2026-12-02 Jin: "뒷배경을 카드대로 할 건지, 자기가 고를 건지")
//
// - 🃏 카드 그대로 = 그 아이 곤충 그림(AI 가 만든 배경 포함)을 그대로 깐다 → 곤충이 이미 그림 안에 있어서 오린 곤충은 안 얹는다.
// - 🌫️ 카드 흐리게 = 곤충 그림을 흐리게 깔고, 오린 곤충을 크게 얹는다 (기본).
// - 나머지 = 게임 출신지 5곳 + 번개 — **그림 파일 없이 코드로 그린다** (저작권 걱정 0, 용량 0).
//   그림 파일을 받으면 `public/photo-bg/` 에 넣고 BG_IMAGES 에 한 줄 더하면 된다.
//
// 별·물방울처럼 흩뿌리는 것은 정해진 씨앗으로 굴려서 미리보기와 저장본이 똑같다.

export type PhotoBgKey = 'blur' | 'card' | 'space' | 'heat' | 'forest' | 'water' | 'mountain' | 'storm';

export interface PhotoBg {
  key: PhotoBgKey;
  label: string;
  emoji: string;
  /** 오린 곤충을 얹나 (카드 그대로는 곤충이 그림 안에 이미 있다) */
  insectLayer: boolean;
}

export const PHOTO_BGS: PhotoBg[] = [
  { key: 'blur', label: '내 카드 흐리게', emoji: '🌫️', insectLayer: true },
  // 12/5 Jin "내 카드 그대로도 곤충이 흐리게처럼 작게" → 곤충 자리(🐞)에 카드 그림을 곤충 크기에 맞춰 줄여 얹는다 (바탕은 흐리게와 같음)
  { key: 'card', label: '내 카드 그대로', emoji: '🃏', insectLayer: true },
  { key: 'space', label: '운석 우주', emoji: '☄️', insectLayer: true },
  { key: 'heat', label: '뜨거운 사막', emoji: '🌡️', insectLayer: true },
  { key: 'forest', label: '숲 속', emoji: '🌳', insectLayer: true },
  { key: 'water', label: '물가', emoji: '💧', insectLayer: true },
  { key: 'mountain', label: '높은 산', emoji: '⛰️', insectLayer: true },
  { key: 'storm', label: '번개 폭풍', emoji: '⚡', insectLayer: true },
];

export function photoBg(key: PhotoBgKey): PhotoBg {
  return PHOTO_BGS.find((b) => b.key === key) ?? PHOTO_BGS[0];
}

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function vgrad(ctx: CanvasRenderingContext2D, H: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  stops.forEach(([p, c]) => g.addColorStop(p, c));
  return g;
}

/** 산·언덕 실루엣 한 줄 */
function ridge(ctx: CanvasRenderingContext2D, W: number, H: number, base: number, amp: number, color: string, rnd: () => number, jag = 6) {
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, base);
  const n = jag;
  for (let i = 1; i <= n; i++) {
    const x = (W * i) / n;
    const peak = base - amp * (0.4 + rnd() * 0.6);
    ctx.lineTo(x - W / n / 2, peak);
    ctx.lineTo(x, base - amp * rnd() * 0.3);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * 배경을 그린다. card·blur 는 곤충 그림(insect)이 필요하고, 나머지는 코드로 그린다.
 * blurSrc = 곤충 그림을 아주 작게 줄인 캔버스 (키우면 흐려진다 — 사파리는 canvas blur 가 안 되는 기기가 있어서)
 */
export function drawPhotoBg(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  key: PhotoBgKey,
  insect: HTMLImageElement | null,
  blurSrc: HTMLCanvasElement | null,
) {
  const u = Math.min(W, H) / 1000;
  const rnd = seeded(7);
  ctx.save();
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, W, H);

  if (key === 'card' && insect) {
    // 정사각형 그림을 엽서에 꽉 차게 (가운데 기준)
    const s = Math.max(W, H);
    ctx.drawImage(insect, (W - s) / 2, (H - s) / 2, s, s);
  } else if (key === 'blur' || key === 'card') {
    if (blurSrc) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const side = Math.max(W, H) * 1.15;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(blurSrc, (W - side) / 2, (H - side) / 2, side, side);
      ctx.globalAlpha = 1;
    }
    const glow = ctx.createRadialGradient(W * 0.55, H * 0.45, 0, W * 0.55, H * 0.45, Math.max(W, H) * 0.6);
    glow.addColorStop(0, 'rgba(255,255,255,0.18)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  } else if (key === 'space') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#05061a'],
      [0.6, '#1b1450'],
      [1, '#3a1c5c'],
    ]);
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const r = rnd() * 2.6 * u + 0.6 * u;
      ctx.globalAlpha = 0.4 + rnd() * 0.6;
      ctx.fillStyle = rnd() > 0.85 ? '#a5f3fc' : '#ffffff';
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 행성
    const px = W * 0.8;
    const py = H * 0.2;
    const pr = 170 * u;
    const pg = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, '#fbbf24');
    pg.addColorStop(0.6, '#c2410c');
    pg.addColorStop(1, '#431407');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(253,230,138,0.6)';
    ctx.lineWidth = 10 * u;
    ctx.beginPath();
    ctx.ellipse(px, py, pr * 1.6, pr * 0.35, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    // 떨어지는 운석
    for (let i = 0; i < 4; i++) {
      const x = W * (0.1 + rnd() * 0.7);
      const y = H * (0.08 + rnd() * 0.4);
      const len = (220 + rnd() * 200) * u;
      const tg = ctx.createLinearGradient(x, y, x - len, y - len * 0.55);
      tg.addColorStop(0, 'rgba(255,237,180,0.95)');
      tg.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.strokeStyle = tg;
      ctx.lineWidth = (8 + rnd() * 8) * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len, y - len * 0.55);
      ctx.stroke();
      ctx.fillStyle = '#fff7d6';
      ctx.beginPath();
      ctx.arc(x, y, 9 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    // 바닥 운석 구덩이
    ridge(ctx, W, H, H * 0.86, 70 * u, '#1e1033', rnd, 5);
  } else if (key === 'heat') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#7c2d12'],
      [0.45, '#ea580c'],
      [0.75, '#fbbf24'],
      [1, '#fde68a'],
    ]);
    ctx.fillRect(0, 0, W, H);
    const sx = W * 0.5;
    const sy = H * 0.42;
    const sr = 230 * u;
    const sg = ctx.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr * 2.2);
    sg.addColorStop(0, 'rgba(255,251,235,1)');
    sg.addColorStop(0.25, 'rgba(254,240,138,0.9)');
    sg.addColorStop(1, 'rgba(254,240,138,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
    // 아지랑이 줄
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 5 * u;
    for (let i = 0; i < 8; i++) {
      const y = H * (0.55 + i * 0.03);
      ctx.beginPath();
      for (let x = 0; x <= W; x += 20 * u) ctx.lineTo(x, y + Math.sin(x / (40 * u) + i) * 6 * u);
      ctx.stroke();
    }
    // 모래 언덕
    const dune = (base: number, color: string, ph: number) => {
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 10 * u) ctx.lineTo(x, base + Math.sin((x / W) * Math.PI * 1.6 + ph) * 60 * u);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    dune(H * 0.74, '#c2410c', 0.5);
    dune(H * 0.84, '#9a3412', 2.2);
  } else if (key === 'forest') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#052e16'],
      [0.5, '#166534'],
      [1, '#0b2b14'],
    ]);
    ctx.fillRect(0, 0, W, H);
    // 빛줄기
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = W * (0.15 + i * 0.18);
      const g = ctx.createLinearGradient(x, 0, x + W * 0.2, H);
      g.addColorStop(0, 'rgba(253,224,71,0.22)');
      g.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 50 * u, 0);
      ctx.lineTo(x + W * 0.25, H);
      ctx.lineTo(x + W * 0.12, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // 나무 줄기 (뒤 → 앞)
    for (let layer = 0; layer < 2; layer++) {
      ctx.fillStyle = layer ? '#03170a' : 'rgba(6,40,20,0.85)';
      for (let i = 0; i < 6; i++) {
        const w = (layer ? 70 : 40) * u * (0.7 + rnd() * 0.6);
        const x = rnd() * W;
        ctx.fillRect(x - w / 2, 0, w, H);
      }
    }
    // 잎 덩어리
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${20 + rnd() * 40},${90 + rnd() * 80},${30 + rnd() * 30},0.55)`;
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H * 0.35, (60 + rnd() * 110) * u, 0, Math.PI * 2);
      ctx.fill();
    }
    // 반딧불
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(253,224,71,0.85)';
      ctx.beginPath();
      ctx.arc(rnd() * W, H * (0.3 + rnd() * 0.6), (3 + rnd() * 4) * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ridge(ctx, W, H, H * 0.88, 40 * u, '#02140a', rnd, 10);
  } else if (key === 'water') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#7dd3fc'],
      [0.35, '#0284c7'],
      [1, '#082f49'],
    ]);
    ctx.fillRect(0, 0, W, H);
    // 물결 빛
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 14; i++) {
      const y = H * (0.1 + i * 0.065);
      ctx.lineWidth = (3 + rnd() * 5) * u;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 15 * u) ctx.lineTo(x, y + Math.sin(x / (55 * u) + i * 1.7) * 10 * u);
      ctx.stroke();
    }
    // 물방울
    for (let i = 0; i < 45; i++) {
      const r = (6 + rnd() * 22) * u;
      ctx.strokeStyle = 'rgba(224,242,254,0.7)';
      ctx.lineWidth = 3 * u;
      ctx.fillStyle = 'rgba(224,242,254,0.12)';
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // 수풀
    ctx.strokeStyle = '#14532d';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W;
      const h = (180 + rnd() * 260) * u;
      ctx.lineWidth = (8 + rnd() * 8) * u;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.quadraticCurveTo(x + (rnd() - 0.5) * 120 * u, H - h * 0.6, x + (rnd() - 0.5) * 80 * u, H - h);
      ctx.stroke();
    }
  } else if (key === 'mountain') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#1e3a8a'],
      [0.5, '#60a5fa'],
      [1, '#e0f2fe'],
    ]);
    ctx.fillRect(0, 0, W, H);
    // 구름
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      const cx = rnd() * W;
      const cy = H * (0.1 + rnd() * 0.35);
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.ellipse(cx + (k - 1.5) * 50 * u, cy + (rnd() - 0.5) * 20 * u, 70 * u, 34 * u, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ridge(ctx, W, H, H * 0.62, 320 * u, '#64748b', rnd, 4);
    // 눈 덮인 꼭대기 느낌 — 밝은 산 한 줄
    ridge(ctx, W, H, H * 0.72, 260 * u, '#334155', rnd, 5);
    ridge(ctx, W, H, H * 0.84, 160 * u, '#1e293b', rnd, 7);
  } else if (key === 'storm') {
    ctx.fillStyle = vgrad(ctx, H, [
      [0, '#0f0a2e'],
      [0.6, '#312e81'],
      [1, '#111827'],
    ]);
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(30,27,75,0.7)';
      ctx.beginPath();
      ctx.ellipse(rnd() * W, H * rnd() * 0.3, (150 + rnd() * 160) * u, (60 + rnd() * 50) * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const bolt = (x0: number, len: number, wdt: number) => {
      ctx.save();
      ctx.shadowColor = '#a5b4fc';
      ctx.shadowBlur = 40 * u;
      ctx.strokeStyle = '#eef2ff';
      ctx.lineWidth = wdt;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let x = x0;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < len) {
        y += (40 + rnd() * 60) * u;
        x += (rnd() - 0.5) * 120 * u;
        ctx.lineTo(x, y);
        if (rnd() > 0.75) {
          // 갈래
          ctx.moveTo(x, y);
          ctx.lineTo(x + (rnd() - 0.5) * 200 * u, y + 120 * u);
          ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };
    bolt(W * 0.2, H * 0.75, 9 * u);
    bolt(W * 0.78, H * 0.6, 7 * u);
    bolt(W * 0.5, H * 0.4, 4 * u);
    ridge(ctx, W, H, H * 0.88, 80 * u, '#0b0820', rnd, 6);
  }
  ctx.restore();
}

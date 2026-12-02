// 🟩 초록 화면 지우기 (크로마키) — 📸 엽서 사진 (2026-12-02 Jin, 부산 촬영부스)
//
// 브라우저 안에서만 한다 → 아이 얼굴 사진은 **서버로 안 나간다** (저장도 안 함).
// 픽셀마다 "초록이 빨강·파랑보다 얼마나 센가(d)" 를 보고, 많이 세면 투명, 조금 세면 반투명.
// 가장자리에 묻은 초록빛(스필)은 초록을 빨강·파랑 중 큰 값까지 눌러서 없앤다.

export type KeyStrength = 'weak' | 'normal' | 'strong';

/**
 * "초록이 얼마나 센가" 점수(0~255)가 이만큼이면 지우기 시작 → 이만큼이면 완전히 투명.
 * 점수 = (초록 − 빨강·파랑 중 큰 값) ÷ 초록 밝기 — 밝기로 나눠서 **그늘진 어두운 초록**도 지워진다.
 */
const RANGE: Record<KeyStrength, [number, number]> = {
  weak: [45, 100], // 초록 옷·머리 그림자가 지워질 때
  normal: [30, 75],
  strong: [18, 55], // 조명이 어두워 초록이 칙칙할 때
};

export function chromaKey(img: ImageData, strength: KeyStrength = 'normal', soften = false): void {
  const [t0, t1] = RANGE[strength];
  const d = img.data;
  const span = t1 - t0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const m = r > b ? r : b;
    const diff = g - m;
    if (diff <= 0) continue;
    // 초록 빛 빼기 (머리카락 끝·어깨에 묻은 초록)
    d[i + 1] = m;
    const score = (diff * 255) / (g > 80 ? g : 80); // 아주 어두운 곳(머리카락)은 80 으로 나눠 잡티가 안 지워지게
    if (score <= t0) continue;
    const a = score >= t1 ? 0 : 255 * (1 - (score - t0) / span);
    // 거의 투명한 초록 얼룩은 깨끗이 지우기 (배경에 뿌옇게 남는 것 막기)
    if (a < 60) {
      d[i + 3] = 0;
      continue;
    }
    if (a < d[i + 3]) d[i + 3] = a;
  }
  if (soften) softenAlpha(img);
}

/** 가장자리를 1px 부드럽게 (톱니 줄이기) — 큰 사진 한 번만 */
function softenAlpha(img: ImageData) {
  const { width: w, height: h, data: d } = img;
  const src = new Uint8ClampedArray(w * h);
  for (let p = 0; p < w * h; p++) src[p] = d[p * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const c = src[p];
      // 완전히 안쪽·바깥쪽은 그대로 (빠르게)
      const n = src[p - 1] + src[p + 1] + src[p - w] + src[p + w];
      if ((c === 255 && n === 1020) || (c === 0 && n === 0)) continue;
      d[p * 4 + 3] = (c * 4 + n) / 8;
    }
  }
}

/** 투명이 아닌 부분만 딱 맞게 잘라 새 캔버스로 (사람 둘레). 다 투명이면 null */
export function cropToAlpha(src: HTMLCanvasElement): HTMLCanvasElement | null {
  const w = src.width;
  const h = src.height;
  const a = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2)
      if (a[(y * w + x) * 4 + 3] > 60) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < x0 || y1 < y0) return null;
  x0 = Math.max(0, x0 - 2);
  y0 = Math.max(0, y0 - 2);
  x1 = Math.min(w - 1, x1 + 2);
  y1 = Math.min(h - 1, y1 + 2);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

// 🎀 꾸미기모드 (12/31 Jin "여자아이들을 위해서 내 곤충·공룡 꾸미기 · 꾸민 모습 그대로 인쇄 · 꾸민 내용과 같이 촬영")
//
// 저장: insects.stats.deco (jsonb, 마이그레이션 없음). 그림 원본은 안 건드린다 → 포스터·피규어용 원본은 그대로, 꾸미기는 언제든 지울 수 있다.
// 자리·크기는 전부 **정사각형 그림에 대한 %** 라 앱 카드·셀피 카드·엽서 어디서나 같은 자리에 붙는다.
import { supabase } from '@/lib/supabaseClient';

export interface DecoItem {
  /** 이모지 스티커 */
  e: string;
  /** 가운데 자리 (그림 폭·높이 %) */
  x: number;
  y: number;
  /** 크기 (그림 폭 %) */
  s: number;
  /** 기울기 (도) */
  r?: number;
}
export interface Deco {
  items: DecoItem[];
  /** 테두리 색 key (DECO_FRAMES) */
  frame?: string;
}

export const DECO_MAX = 12;
export const DECO_STICKERS = ['👑', '🎀', '💖', '⭐', '🌸', '🕶️', '🌈', '✨', '🎩', '🍀', '💎', '🦋', '🎈', '🍓', '🔥', '⚡'];
export const DECO_FRAMES: { key: string; label: string; css: string }[] = [
  { key: 'pink', label: '분홍', css: '#f9a8d4' },
  { key: 'purple', label: '보라', css: '#c4b5fd' },
  { key: 'sky', label: '하늘', css: '#7dd3fc' },
  { key: 'gold', label: '금색', css: '#fbbf24' },
  { key: 'mint', label: '민트', css: '#6ee7b7' },
];
export function frameCss(key: string | undefined): string | null {
  return DECO_FRAMES.find((f) => f.key === key)?.css ?? null;
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

/** 저장된 값을 안전하게 읽는다. 꾸민 게 없으면 null */
export function decoOf(stats: any): Deco | null {
  const d = stats?.deco;
  if (!d || typeof d !== 'object') return null;
  const items: DecoItem[] = (Array.isArray(d.items) ? d.items : [])
    .filter((i: any) => i && DECO_STICKERS.includes(i.e))
    .slice(0, DECO_MAX)
    .map((i: any) => ({ e: i.e, x: num(i.x, 0, 100, 50), y: num(i.y, 0, 100, 50), s: num(i.s, 6, 60, 20), r: num(i.r, -180, 180, 0) }));
  const frame = frameCss(d.frame) ? (d.frame as string) : undefined;
  return items.length || frame ? { items, frame } : null;
}

/** 저장 — 레벨업 포인트 같은 다른 stats 는 최신 값 그대로 */
export async function saveDeco(insectId: string, deco: Deco): Promise<void> {
  const { data, error } = await supabase.from('insects').select('stats').eq('id', insectId).maybeSingle();
  if (error || !data) throw error ?? new Error('내 카드를 못 찾았어.');
  const stats: any = { ...((data as any).stats ?? {}) };
  if (deco.items.length || deco.frame) stats.deco = deco;
  else delete stats.deco;
  const { error: e2 } = await supabase.from('insects').update({ stats }).eq('id', insectId);
  if (e2) throw e2;
}

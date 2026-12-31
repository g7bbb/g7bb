import { Deco, frameCss } from '@/lib/deco';

/** 🎀 꾸민 것(테두리·스티커)을 정사각형 그림 위에 얹는다. size = 그림 폭(px) — 인쇄 카드처럼 폭이 정해진 곳. 없으면 부모 폭을 따라간다. */
export default function DecoLayer({ deco, size }: { deco: Deco | null | undefined; size?: number }) {
  if (!deco) return null;
  const u = (pct: number) => (size ? `${(size * pct) / 100}px` : `${pct}cqw`);
  const frame = frameCss(deco.frame);
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, containerType: size ? undefined : 'inline-size', pointerEvents: 'none' }}>
      {frame && <div style={{ position: 'absolute', inset: 0, border: `${u(3.5)} solid ${frame}`, borderRadius: u(7), boxSizing: 'border-box' }} />}
      {deco.items.map((i, k) => (
        <span
          key={k}
          style={{
            position: 'absolute',
            left: `${i.x}%`,
            top: `${i.y}%`,
            fontSize: u(i.s),
            lineHeight: 1,
            whiteSpace: 'nowrap',
            transform: `translate(-50%, -50%) rotate(${i.r ?? 0}deg)`,
            filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.45))',
          }}
        >
          {i.e}
        </span>
      ))}
    </div>
  );
}

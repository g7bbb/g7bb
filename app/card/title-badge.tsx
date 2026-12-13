'use client';

import { MINIGAMES, MinigameKind, TitleCounts } from '@/lib/duel-minigames';

// 🏅 미니게임 칭호 메달 (12/13 Jin "이긴 친구한테 '수액 빨리 먹기' 타이틀 → 카드에 배지처럼 멋있게")
// 동그란 메달(금속 테두리 + 빛이 한 바퀴 도는 반짝임) 가운데 이모지, 아래 리본에 칭호 이름, 여러 번이면 ×2.
// 인쇄용 셀피 카드(html-to-image)에서도 그대로 찍히게 전부 인라인 스타일 (반짝임 애니메이션만 CSS, 멈춘 모습도 예쁨).

export function TitleMedal({ kind, count = 1, size = 44, showName = true }: { kind: MinigameKind; count?: number; size?: number; showName?: boolean }) {
  const g = MINIGAMES[kind];
  const [light, mid, dark] = g.medal;
  const ring = Math.max(3, Math.round(size * 0.1));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: size * 1.9 }} title={`${g.title} — ${g.titleDesc}`}>
      <div style={{ position: 'relative', width: size, height: size }}>
        {/* 금속 테두리 */}
        <div
          className="medal-ring"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: `conic-gradient(from 200deg, ${light}, ${mid}, ${dark}, ${mid}, ${light}, ${mid}, ${dark}, ${light})`,
            boxShadow: `0 0 ${size * 0.25}px ${mid}cc, 0 ${size * 0.06}px ${size * 0.12}px rgba(0,0,0,0.6)`,
          }}
        />
        {/* 안쪽 판 */}
        <div
          style={{
            position: 'absolute',
            inset: ring,
            borderRadius: '50%',
            background: `radial-gradient(circle at 35% 30%, #ffffff40, ${dark} 70%, #0f172a 100%)`,
            border: `1px solid ${light}aa`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <span style={{ fontSize: size * 0.5, lineHeight: 1, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.7))' }}>{g.emoji}</span>
          {/* 반짝 지나가는 빛 */}
          <span className="medal-glint" />
        </div>
        {count > 1 && (
          <span
            style={{
              position: 'absolute',
              right: -size * 0.12,
              top: -size * 0.1,
              minWidth: size * 0.42,
              height: size * 0.42,
              padding: `0 ${size * 0.06}px`,
              borderRadius: size,
              background: '#ef4444',
              color: '#fff',
              border: '2px solid #fff',
              fontSize: size * 0.24,
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            ×{count}
          </span>
        )}
      </div>
      {showName && (
        <span
          style={{
            marginTop: -size * 0.08,
            position: 'relative',
            padding: `${size * 0.05}px ${size * 0.14}px`,
            borderRadius: size * 0.12,
            background: `linear-gradient(180deg, ${mid}, ${g.ribbon})`,
            border: `1px solid ${light}`,
            color: '#fff',
            fontSize: Math.max(9, size * 0.24),
            fontWeight: 900,
            lineHeight: 1.1,
            whiteSpace: 'nowrap',
            textShadow: '0 1px 2px rgba(0,0,0,0.7)',
            boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
            fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif',
          }}
        >
          {g.title}
        </span>
      )}
    </div>
  );
}

/** 곤충이 가진 칭호 메달 전부 (없으면 아무것도 안 그림) */
export function TitleBadges({ titles, size = 44, direction = 'column' }: { titles?: TitleCounts; size?: number; direction?: 'row' | 'column' }) {
  const keys = (Object.keys(MINIGAMES) as MinigameKind[]).filter((k) => (titles?.[k] ?? 0) > 0);
  if (!keys.length) return null;
  return (
    <div style={{ display: 'flex', flexDirection: direction, alignItems: 'center', gap: size * 0.18 }}>
      {keys.map((k) => (
        <TitleMedal key={k} kind={k} count={titles![k]} size={size} />
      ))}
    </div>
  );
}

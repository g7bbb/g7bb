'use client';

import { displayTicket } from '@/lib/ticket';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { statBarPercent } from '@/lib/insect-stats';
import { ENVIRONMENTS } from '@/lib/environments';
import { baseMoveFor, secondMoveFor, SECOND_MOVE_LEVEL } from '@/lib/special-moves';
import { tierForVisit } from '@/lib/card';
import { CURRENT_EVENT } from '@/lib/event-config';
import { venueInfo } from '@/lib/venue';
import { useVenueOfTicket } from '@/lib/use-venue';
import { isDinoSpecies } from '@/lib/species';
import type { InsectCardData } from './insect-card';
import { TitleBadges } from './title-badge';
import DecoLayer from './deco-layer';

// 🖨️ 캐논 셀피(CP1500) 카드 용지(54×86mm)에 딱 맞춘 인쇄용 카드 (2026-10-02 Jin).
//
// 앱 카드는 세로가 가로의 2.1배라 셀피 카드(1.6배)로 뽑으면 위아래가 잘렸다 (LV·회피력·QR 이 날아감).
// 그래서 처음부터 54:86 으로 그린다. 화면 1px = 0.1mm (540×860), 저장할 때 2배 → 1080×1720 (약 500dpi).
//
// - 테두리 없이(가장자리까지) 뽑으면 프린터가 1~2mm 를 먹는다 → 글자는 가장자리에서 **3mm(30px) 안쪽**에만.
// - 곤충 그림은 원래 정사각형이라 위쪽 54×54mm 에 **통째로** 들어간다 (앱 카드보다 덜 잘림).
// - 등급 색은 테두리 대신 그림 아래 띠·LV 에만 쓴다 (테두리는 가장자리라 고르지 않게 잘려 보인다).

export const SELPHY_W = 540;
export const SELPHY_H = 860;
const SAFE = 36; // 가장자리 안전 여백 (3.6mm)
// 🔁 12/6 Jin "맨 밑 공간이 최대한 없게, 곤충을 더 크게": 그림 칸을 정사각형(540)보다 세로로 길게 → 아래 까만 빈칸이 줄고 곤충이 커진다.
// 그림은 정사각형이라 칸을 채우면서 양옆이 조금 잘리고, IMG_ZOOM 만큼 한 번 더 당겨 곤충이 더 크게 보인다.
const IMG_H = 582;
const IMG_ZOOM = 1.07;
// 🦖 12/27 Jin 일산 "메가스피노 얼굴을 왼쪽 위 '일산 킨텍스'가 가려 — 5~8% 줄여서 얼굴 보이게, 다른 것도 다".
// 공룡 그림을 7% 줄이고 위를 띄워(행사장 이름 띠 아래로) 놓는다. 남는 자리는 흐린 같은 그림.
const DINO_SCALE = 0.93;
const DINO_TOP = 54;
const FEATHER_X = 'linear-gradient(to right, transparent, #000 5%, #000 95%, transparent)';
const FEATHER_Y = 'linear-gradient(to bottom, transparent, #000 5%, #000 95%, transparent)';
const BOTTOM_SAFE = 26; // 아래 여백 (2.6mm — 셀피가 1~2mm 먹어도 글자는 안 잘림)
const NAME_MAX = 53; // 곤충 이름 최대 크기 (전 46 → +15%), 한 줄에 안 들어가면 들어갈 때까지 줄임

const STAT_ROWS: { key: 'atk' | 'def' | 'hp' | 'int' | 'eva'; label: string; color: string }[] = [
  { key: 'hp', label: 'HP', color: '#4ade80' },
  { key: 'atk', label: '공격력', color: '#f87171' },
  { key: 'def', label: '수비력', color: '#60a5fa' },
  { key: 'int', label: '지능', color: '#c084fc' },
  { key: 'eva', label: '회피력', color: '#38bdf8' },
];

export default function SelphyCard({ data }: { data: InsectCardData }) {
  const [qr, setQr] = useState('');
  const tier = tierForVisit(data.visit, data.level);
  // 🛝 로라바운스 번호 아이 카드는 왼쪽 위가 '로라바운스 천호점' (12/24, lib/venue.ts)
  const venueKey = useVenueOfTicket(data.ticketCode);
  // 🎀 꾸민 카드도 그림을 통째로 (스티커·테두리가 안 잘리게, 12/31)
  const wide = isDinoSpecies(data.species) || !!data.deco;
  const framed = !!data.deco?.frame;
  const src = data.imageSrc ?? `data:${data.mime};base64,${data.image}`;
  const move = baseMoveFor(data.species);
  const move2 = secondMoveFor(data.species, data.level);
  const locked = move2 ? null : secondMoveFor(data.species, SECOND_MOVE_LEVEL);
  const env = ENVIRONMENTS.find((e) => e.key === data.origin || e.label === data.origin);
  const sub = [data.ownerName && data.ownerName !== data.nickname ? data.ownerName : null, data.species]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    if (!data.ticketCode) return;
    const url = `${data.qrOrigin ?? window.location.origin}/start?t=${data.ticketCode}${data.qrPin ? `&k=${data.qrPin}` : ''}`;
    QRCode.toDataURL(url, { margin: 1, width: 400 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [data.ticketCode, data.qrOrigin, data.qrPin]);

  const moves = [move, move2].filter(Boolean);

  // 곤충 이름: 최대 NAME_MAX px, 한 줄을 넘으면 들어갈 때까지 1px 씩 줄인다 (글씨체가 늦게 받아져도 다시 잼)
  const nameRef = useRef<HTMLDivElement>(null);
  const [nameSize, setNameSize] = useState(NAME_MAX);
  useLayoutEffect(() => {
    const fit = () => {
      const el = nameRef.current;
      if (!el) return;
      let size = NAME_MAX;
      el.style.fontSize = `${size}px`;
      while (size > 22 && el.scrollWidth > el.clientWidth) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
      setNameSize(size);
    };
    fit();
    let alive = true;
    document.fonts?.ready.then(() => alive && fit()).catch(() => {});
    return () => {
      alive = false;
    };
  }, [data.nickname]);

  return (
    <div
      style={{
        width: SELPHY_W,
        height: SELPHY_H,
        position: 'relative',
        overflow: 'hidden',
        background: tier.panel ?? '#020617',
        color: '#fff',
        fontFamily: 'var(--font-card-body), sans-serif',
        wordBreak: 'keep-all',
      }}
    >
      {/* ── 그림 (정사각형 통째로) ── */}
      <div style={{ position: 'absolute', left: 0, top: 0, width: SELPHY_W, height: IMG_H, overflow: 'hidden' }}>
        {wide ? (
          <>
            {/* 12/25 Jin 일산 "출력하면 가운데로 안 오고 잘려" — 공룡은 몸이 가로로 길어 AI 그림 양끝까지 꽉 찬다.
                곤충처럼 양옆을 잘라 키우면 머리·꼬리가 잘리니, 공룡은 그림 폭 그대로(정사각형) 위에 놓고
                아래 남는 띠는 같은 그림을 흐리게 깔아 채운다. 곤충은 그대로 (12/6 크게). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              aria-hidden
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) brightness(0.8)', transform: 'scale(1.15)' }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={data.nickname}
              style={{
                position: 'absolute',
                top: DINO_TOP,
                left: (SELPHY_W - SELPHY_W * DINO_SCALE) / 2,
                width: SELPHY_W * DINO_SCALE,
                height: SELPHY_W * DINO_SCALE,
                objectFit: 'contain',
                display: 'block',
                // 줄인 그림 테두리가 선처럼 보이지 않게 가장자리 5% 를 흐린 바탕에 스며들게
                ...(framed
                  ? { borderRadius: SELPHY_W * DINO_SCALE * 0.07 }
                  : {
                      WebkitMaskImage: `${FEATHER_X}, ${FEATHER_Y}`,
                      WebkitMaskComposite: 'source-in',
                      maskImage: `${FEATHER_X}, ${FEATHER_Y}`,
                      maskComposite: 'intersect',
                    }),
              }}
            />
          </>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={data.nickname}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: `scale(${IMG_ZOOM})` }}
          />
        )}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '42%',
            background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
          }}
        />

        {/* 🎀 꾸민 것 (어두운 띠 위에 얹어서 아래쪽 스티커도 밝게) */}
        {data.deco && (
          <div style={{ position: 'absolute', top: DINO_TOP, left: (SELPHY_W - SELPHY_W * DINO_SCALE) / 2, width: SELPHY_W * DINO_SCALE, height: SELPHY_W * DINO_SCALE }}>
            <DecoLayer deco={data.deco} size={SELPHY_W * DINO_SCALE} />
          </div>
        )}

        {/* 왼쪽 위 — 행사장 이름 (12/6 Jin: 인쇄 카드엔 레벨 대신 "부산 벡스코". 레벨은 앱 카드·포스터에만 — 뽑은 카드는 레벨이 올라도 안 바뀌니까) */}
        <div
          style={{
            position: 'absolute',
            top: SAFE,
            left: SAFE,
            padding: '8px 16px',
            borderRadius: 12,
            fontSize: 28,
            fontWeight: 900,
            fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif',
            lineHeight: 1,
            background: tier.frame,
            color: tier.ink,
            boxShadow: '0 2px 8px rgba(0,0,0,0.5)',
          }}
        >
          {venueKey ? venueInfo(venueKey).name : CURRENT_EVENT.venue ?? CURRENT_EVENT.short}
        </div>

        {/* 오른쪽 위 — 출신지 */}
        {env && (
          <div style={{ position: 'absolute', top: SAFE - 4, right: SAFE, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 34,
                background: 'rgba(2,6,23,0.72)',
                border: `3px solid ${tier.ink}`,
              }}
            >
              {env.emoji}
            </div>
            <span style={{ fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif', marginTop: 3, fontSize: 15, fontWeight: 800, textShadow: '0 1px 3px #000' }}>{env.label}</span>
          </div>
        )}

        {/* 오른쪽 — 🏅 미니게임 칭호 메달 (출신지 아래, 12/13 Jin) */}
        {data.titles && (
          <div style={{ position: 'absolute', right: SAFE - 18, top: SAFE + 92 }}>
            <TitleBadges titles={data.titles} size={58} />
          </div>
        )}

        {/* 왼쪽 아래 — 곤충 이름 */}
        <div style={{ position: 'absolute', left: SAFE, right: SAFE, bottom: framed ? 46 : 14 }} /* 🎀 테두리 안쪽으로 올려야 작은 글씨가 테두리 색에 안 묻힌다 */>
          <div
            ref={nameRef}
            style={{
              fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif',
              fontSize: nameSize,
              fontWeight: 900,
              lineHeight: 1.05,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textShadow: '0 2px 5px rgba(0,0,0,0.95)',
            }}
          >
            {data.nickname}
          </div>
          {sub && <div style={{ fontSize: 19, fontWeight: 700, color: '#cbd5e1', marginTop: 3 }}>{sub}</div>}
        </div>
      </div>

      {/* 등급 띠 */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: IMG_H, height: 6, background: tier.frame }} />

      {/* ── 아래: 필살기 · 능력치 · QR ── */}
      <div
        style={{
          position: 'absolute',
          left: SAFE,
          right: SAFE,
          top: IMG_H + 6 + 14,
          bottom: BOTTOM_SAFE,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {moves.map((m) => (
            <div
              key={m!.key}
              style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#0f172a', borderRadius: 10, padding: '8px 10px', minWidth: 0 }}
            >
              <span style={{ fontSize: 26, lineHeight: 1 }}>{m!.emoji}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif', fontSize: 19, fontWeight: 900, lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {m!.name}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#94a3b8' }}>{m!.kind === 'attack' ? '⚔️ 공격' : '🛡️ 수비'}</div>
              </div>
            </div>
          ))}
          {locked && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                border: '2px dashed #475569',
                borderRadius: 10,
                padding: '6px 10px',
                minWidth: 0,
              }}
            >
              <span style={{ fontSize: 24, lineHeight: 1 }}>🔒</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-card-title), var(--font-card-body), sans-serif', fontSize: 19, fontWeight: 900, lineHeight: 1.15, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {locked.name}
                </div>
                {/* 12/6 Jin: 인쇄 카드엔 레벨 얘기를 안 쓴다 ("LV3부터 열려!" 뺌) → 그 자리엔 흐린 공격/수비 표시 */}
                <div style={{ fontSize: 14, fontWeight: 700, color: '#64748b' }}>{locked.kind === 'attack' ? '⚔️ 공격' : '🛡️ 수비'}</div>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {STAT_ROWS.map((row) => (
              <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 60, fontSize: 17, fontWeight: 700, color: '#cbd5e1' }}>{row.label}</span>
                <div style={{ flex: 1, height: 9, borderRadius: 5, background: '#1e293b', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${statBarPercent(row.key, data.stats[row.key])}%`,
                      background: row.color,
                      borderRadius: 5,
                    }}
                  />
                </div>
                <span style={{ width: 40, textAlign: 'right', fontSize: 18, fontWeight: 900 }}>{data.stats[row.key]}</span>
              </div>
            ))}
            {!!data.stats.grit && (
              <div style={{ fontSize: 15, fontWeight: 800, color: '#fcd34d' }}>💪 성실함 +{data.stats.grit}</div>
            )}
          </div>

          {data.ticketCode && (
            <div style={{ width: 112, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              {qr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt={data.ticketCode} style={{ width: 112, height: 112, background: '#fff', borderRadius: 6 }} />
              )}
              <div style={{ fontSize: 19, fontWeight: 900, letterSpacing: 1 }}>{displayTicket(data.ticketCode)}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

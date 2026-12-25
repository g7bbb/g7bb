'use client';

// 📍 이 기기는 어디? — 🎪 행사 부스 / 🛝 로라바운스 천호점 (12/24, lib/venue.ts)
// 순위판(/live)·홍보 영상·🔔 새 카드 바로 인쇄가 이 값을 보고 그 장소 아이만 보여준다. 기기에 기억.
import { useEffect, useState } from 'react';
import { LORA, deviceVenue, setDeviceVenue, type VenueKey } from '@/lib/venue';

export default function VenuePicker({ onChange, compact = false }: { onChange?: (v: VenueKey | null) => void; compact?: boolean }) {
  const [venue, setVenue] = useState<VenueKey | null>(null);
  useEffect(() => setVenue(deviceVenue()), []);
  const pick = (v: VenueKey | null) => {
    setDeviceVenue(v);
    setVenue(v);
    onChange?.(v);
  };
  const btn = (on: boolean) =>
    `flex-1 rounded-xl border-2 font-black ${compact ? 'py-2 text-sm' : 'py-3 text-base'} ${
      on ? 'bg-amber-400 text-slate-900 border-amber-200' : 'bg-slate-800 text-slate-200 border-slate-600'
    }`;
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => pick(null)} className={btn(venue === null)}>
        🎪 행사 부스
      </button>
      <button type="button" onClick={() => pick('lora')} className={btn(venue === 'lora')}>
        {LORA.emoji} {LORA.short}
      </button>
    </div>
  );
}

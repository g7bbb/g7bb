'use client';

import { useLayoutEffect, useState } from 'react';
import { ROOM_LABEL, RoomKey, deviceRoom, setDeviceRoom } from '@/lib/tournament';

/**
 * 📚 큰 화면(다같이 보기·토너먼트) 머리의 "도서관 1/2" 표시 (12/11 두 도서관 동시 진행).
 * 주소에 ?room=1 · ?room=2 가 있으면 이 기기를 그 도서관으로 기억한다 (직원 메뉴에서 골라도 됨).
 * 부모 화면보다 먼저 실행돼야 해서(그 도서관 아이만 불러오게) useLayoutEffect.
 */
export default function RoomBadge() {
  const [room, setRoom] = useState<RoomKey>('');
  useLayoutEffect(() => {
    const q = new URLSearchParams(window.location.search).get('room');
    if (q === '1' || q === '2') setDeviceRoom(q);
    setRoom(deviceRoom());
  }, []);
  if (!room) return null;
  return <span className="rounded-full bg-violet-500 px-[1.6vmin] py-[0.3vmin] text-[2.8vmin] font-black text-white">{ROOM_LABEL[room]}</span>;
}

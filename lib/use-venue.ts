'use client';

import { useEffect, useState } from 'react';
import { loadVenueRanges, venueOfTicket, type VenueKey } from './venue';

/** 화면용: 이 번호의 장소 (기억한 값으로 먼저 그리고, 새로 읽으면 바꿈) */
export function useVenueOfTicket(ticket: string | null | undefined): VenueKey | null {
  const [venue, setVenue] = useState<VenueKey | null>(() => venueOfTicket(ticket));
  useEffect(() => {
    let alive = true;
    setVenue(venueOfTicket(ticket));
    void loadVenueRanges().then((r) => alive && setVenue(venueOfTicket(ticket, r)));
    return () => {
      alive = false;
    };
  }, [ticket]);
  return venue;
}


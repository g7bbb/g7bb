// 📺 촬영부스 → 부스 모니터 (2026-12-03 Jin: "노트북1 에 연결된 모니터로 지나가는 사람들이 촬영하는 모습과 오늘 찍은 엽서를 보게")
//
// 같은 노트북의 크롬 창 두 개 사이에서만 주고받는다 (BroadcastChannel) → 서버를 안 거쳐서 끊김·데이터 사용 0.
//   촬영 창(/admin/poster?mode=photo) — 미리보기 그림을 1초에 8장 JPEG 로 보내고, 3·2·1, 완성 엽서를 보낸다.
//   모니터 창(/admin/booth-screen) — 2초마다 "나 보고 있어(hello)" 를 보내고 받은 그림을 크게 보여준다.
//     → 모니터 창이 없으면 촬영 창은 그림을 안 만든다 (노트북이 쓸데없이 일 안 하게).
// 오늘 찍은 엽서는 **그 노트북의 IndexedDB** 에만 모아둔다 (모니터 창을 새로고침해도 남게). 날짜가 바뀌면 지운다.
// "📺 모니터에 보이기" 를 끈 엽서(보호자가 원하지 않을 때)는 보내지 않는다.

export const BOOTH_CHANNEL = 'g7bb-booth-screen';

export type BoothMsg =
  | { type: 'hello' } // 모니터 → 촬영
  | { type: 'frame'; blob: Blob; live: boolean; name: string } // 미리보기 한 장
  | { type: 'count'; n: number } // 3·2·1 (0 = 끝)
  | { type: 'done'; photo: BoothPhoto }; // 완성 엽서

export interface BoothPhoto {
  id: string;
  day: string; // 한국 날짜 YYYY-MM-DD
  at: number;
  name: string; // "곤충 이름 · 아이 이름"
  blob: Blob;
}

export function openBoothChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(BOOTH_CHANNEL);
  } catch {
    return null;
  }
}

/** 한국 날짜 (오늘 찍은 것만 모으려고) */
export function kstDay(t = Date.now()): string {
  return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

// ── 오늘 엽서 모아두기 (IndexedDB) — 실패하면 조용히 넘어간다 (모니터에 안 남을 뿐) ──
const DB_NAME = 'g7bb-booth-screen';
const STORE = 'photos';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveBoothPhoto(p: BoothPhoto): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(p);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

/** 오늘 것만 (새것이 앞). 지난 날짜는 이때 지운다. */
export async function loadTodayPhotos(): Promise<BoothPhoto[]> {
  const db = await openDb();
  if (!db) return [];
  const today = kstDay();
  const all = await new Promise<BoothPhoto[]>((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as BoothPhoto[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  const old = all.filter((p) => p.day !== today);
  if (old.length) {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      old.forEach((p) => tx.objectStore(STORE).delete(p.id));
    } catch {
      // 다음에 또 지우면 된다
    }
  }
  db.close();
  return all.filter((p) => p.day === today).sort((a, b) => b.at - a.at);
}

export async function deleteBoothPhoto(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

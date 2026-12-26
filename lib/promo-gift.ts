// 🎁 순위판(/live) 중간 "선물로 드려요!" 장면 (12/5 Jin, 벡스코 현장)
// "곤충과 찍은 사진 액자와 곤충 카드를 선물로 드려요!" — 엽서 액자 2장 + 곤충 카드 2장을 한 화면에 약 4초.
//
// - 그림은 Jin 이 고른 것만, public/promo/ 에 넣고 아래 목록에 한 줄씩 (데이터·서버 0).
// - ⚠️ 순위판은 지나가는 사람도 보는 화면이라, 엽서·카드의 **QR 은 가리거나 빼고** 넣는다 (QR 에 번호·비밀번호).
// - 목록이 비어 있으면 장면 자체를 건너뛴다.

export interface PromoItem {
  /** 'frame' = 곤충이랑 찍은 사진 액자 · 'card' = 곤충 카드 */
  kind: 'frame' | 'card';
  src: string;
  /** 아래에 보여줄 곤충 이름 */
  name: string;
}

/** 한 번 보여주는 시간 */
export const PROMO_MS = 6325; // 12/5 Jin: 4초 → 1.5초 더 = 5.5초 · 12/26 Jin "사람들이 더 볼 수 있게 15% 늘려줘" → 6.3초

// 12/5 Jin 이 보낸 4장 (Jin·아들 사진, 넣어도 된다고 함). QR·번호는 가리고, 엽서 머리는 "로고 + G7BB 탐험대" 로 다시 그림
// (scratchpad pg/fix.js). 전쟁장수풍뎅이 엽서 오른쪽 까만 띠(폰 카메라)는 흐린 그림으로 채움.
export const PROMO_ITEMS: PromoItem[] = [
  { kind: 'frame', src: '/promo/frame-1.jpg', name: '으러차차차' },
  { kind: 'frame', src: '/promo/frame-2.jpg', name: '전쟁장수풍뎅이' },
  { kind: 'card', src: '/promo/card-1.jpg', name: '무당벌레' },
  { kind: 'card', src: '/promo/card-2.jpg', name: '슈퍼 매가 사마귀' },
];

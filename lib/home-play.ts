// 🏠 집에서 게임 (12/14 Jin) — 화면 문구·계좌를 한 곳에.
// 계좌 (12/14 Jin). 계좌번호가 비어 있으면 화면은 "계좌는 카카오톡 채널에서 안내" 로 대신한다.
// 은행 = 하나은행 (12/14 Jin "하나은행임", 12/15 Claude Duet 채널에서 반영). 비우면 화면에 은행 줄 없이 번호·예금주만.
export const HOME_BANK = {
  bank: '하나은행',
  number: '881-910035-42107',
  holder: '작은것들 차진호',
};

export const HOME_PRICE = '만원에 10게임!';

/** 계좌번호가 채워졌는지 (은행 이름은 없어도 보여줌) */
export function homeBankReady(): boolean {
  return !!HOME_BANK.number;
}

/** 복사 버튼이 넣는 글자 (은행 + 계좌번호) */
export function homeBankCopyText(): string {
  return `${HOME_BANK.bank} ${HOME_BANK.number}`.trim();
}

// 집에서 게임으로 들어온 아이는 '아무것도 안 누르고 3분 → 로그아웃' 을 하지 않는다
// ("언제든 껐다 켜도 다시 할 수 있어"). 이 기기에 그 아이 id 를 적어두고 session-guard 가 본다.
const HOME_KEY = 'g7bb-home-player';

export function markHomeDevice(playerId: string) {
  try {
    localStorage.setItem(HOME_KEY, playerId);
  } catch {
    /* 저장 못 하면 그냥 평소처럼 */
  }
}

export function homeDevicePlayer(): string | null {
  try {
    return localStorage.getItem(HOME_KEY);
  } catch {
    return null;
  }
}

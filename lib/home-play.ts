// 🏠 집에서 게임 (12/14 Jin) — 화면 문구·계좌를 한 곳에.
// ⚠️ 계좌는 Jin 이 알려주면 여기 세 칸만 채우면 된다. 비어 있으면 화면은 "계좌는 카카오톡 채널에서 안내" 로 대신한다.
export const HOME_BANK = {
  bank: '', // 예: '카카오뱅크'
  number: '', // 예: '3333-00-0000000'
  holder: '', // 예금주
};

export const HOME_PRICE = '만원에 10게임!';

/** 은행·계좌·예금주가 다 채워졌는지 */
export function homeBankReady(): boolean {
  return !!(HOME_BANK.bank && HOME_BANK.number);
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

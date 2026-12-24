// 🎬 직원 설명 영상 (12/24 Jin "직원 4명에게 앱 사용 설명 영상을 링크로 · 조금 상세하게 · 폰으로 보면서 쉽게 · 끝나면 QR 띄워서 직접 플레이")
// 주소: /staff-guide?n=991 (991~995 = 직원 테스트 번호, 900번대라 진짜 아이 순위에 안 섞이고 게임 횟수 제한 없음)
// 비밀번호는 서버에서만 계산 (lib/ticket-pin.ts) → 그 번호 하나의 QR 만 화면에 넘긴다.
import { ticketPin } from '@/lib/ticket-pin';
import StaffGuide from './staff-guide';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'G7BB 직원 설명 영상' };

const STAFF_NUMBERS = [991, 992, 993, 994, 995];

export default function StaffGuidePage({ searchParams }: { searchParams: { n?: string } }) {
  const n = Number(searchParams?.n);
  const ticket = STAFF_NUMBERS.includes(n) ? `A-${n}` : null;
  return <StaffGuide ticket={ticket} pin={ticket ? ticketPin(ticket) : null} />;
}

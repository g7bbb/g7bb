// 🖨️ 직원 테스트 번호 991~995 나눠줄 종이 (12/24 Jin "직원용 QR 번호를 생성 — 내가 직접 배부")
// 한 사람 칸 = ① 🎮 바로 플레이 QR(번호+비밀번호) ② 🎬 설명 영상 링크 QR (/staff-guide?n=…). A4 한 장.
import QRCode from 'qrcode';
import { ticketPin } from '@/lib/ticket-pin';
import { SITE_URL, ticketUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'G7BB 직원 번호 QR' };

const NUMS = [991, 992, 993, 994, 995];

export default async function StaffSheet() {
  const rows = await Promise.all(
    NUMS.map(async (n) => {
      const ticket = `A-${n}`;
      const pin = ticketPin(ticket);
      const play = ticketUrl(ticket, pin);
      const guide = `${SITE_URL}/staff-guide?n=${n}`;
      return {
        n,
        pin,
        guide,
        playQr: await QRCode.toDataURL(play, { margin: 1, width: 360 }),
        guideQr: await QRCode.toDataURL(guide, { margin: 1, width: 360 }),
      };
    })
  );
  return (
    <main style={{ background: '#fff', color: '#0f172a', minHeight: '100vh', padding: '10mm', fontFamily: 'var(--font-card-body), sans-serif' }}>
      <style>{`@page { size: A4; margin: 8mm; } html body { background: #fff !important; color: #0f172a !important; }`}</style>
      <h1 style={{ fontSize: 22, fontWeight: 900, textAlign: 'center', margin: '0 0 4mm' }}>🧑‍🏫 G7BB 직원 테스트 번호 (991~995)</h1>
      <p style={{ textAlign: 'center', fontSize: 12, margin: '0 0 5mm', color: '#475569' }}>
        900번대 테스트 번호 — 진짜 아이 순위에 안 섞이고 게임 횟수 제한이 없어요. 한 사람에 한 칸씩 잘라서 나눠주세요.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4mm' }}>
        {rows.map((r) => (
          <div key={r.n} style={{ display: 'flex', alignItems: 'center', gap: '5mm', border: '2px dashed #94a3b8', borderRadius: 12, padding: '3.5mm 5mm', breakInside: 'avoid' }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 28, fontWeight: 900, margin: 0 }}>{r.n}번</p>
              <p style={{ fontSize: 15, fontWeight: 800, margin: '1mm 0 0' }}>🔐 비밀번호 {r.pin}</p>
              <p style={{ fontSize: 11, margin: '2mm 0 0', color: '#475569', lineHeight: 1.5 }}>
                ① 🎬 설명 영상 먼저 보기 (2분)
                <br />② 🎮 QR 찍고 직접 해보기
              </p>
            </div>
            <div style={{ textAlign: 'center' }}>
              <img src={r.guideQr} alt="" style={{ width: '30mm', height: '30mm' }} />
              <p style={{ fontSize: 11, fontWeight: 800, margin: 0 }}>🎬 설명 영상</p>
            </div>
            <div style={{ textAlign: 'center' }}>
              <img src={r.playQr} alt="" style={{ width: '30mm', height: '30mm' }} />
              <p style={{ fontSize: 11, fontWeight: 800, margin: 0 }}>🎮 바로 플레이</p>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

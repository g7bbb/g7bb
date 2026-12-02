import { NextRequest, NextResponse } from 'next/server';
import { isAdminCode } from '@/lib/ticket-pin';

// ☁️ 📸 엽서 사진 서버 보관 (2026-12-02 Jin: "보호자 동의를 받고, 다시 받고 싶다고 하면 보내줄 거야")
//
// 아이 얼굴이 들어간 사진이라 **화면(anon 키)으로는 못 읽게** 한다:
// booth_photos 표는 RLS 를 켜고 정책을 하나도 안 만든다 → 브라우저에서 직접은 읽기·쓰기 다 막힘.
// 이 서버 길만 Supabase **service_role 키**(Vercel 환경변수 SUPABASE_SERVICE_ROLE_KEY, 서버 전용)로 드나든다.
// 그리고 이 길도 **직원 암호**가 있어야 열린다.
//
// 동작: save(엽서 JPG 저장) · list(그 번호의 엽서들) · delete(보호자가 지워달라고 할 때)

export const maxDuration = 30;

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function headers(extra: Record<string, string> = {}) {
  const h: Record<string, string> = {
    apikey: KEY,
    'Content-Type': 'application/json',
    ...extra,
  };
  // 옛 방식 키(JWT)는 Authorization 도 같이, 새 방식(sb_secret_…)은 apikey 만
  if (!KEY.startsWith('sb_')) h.Authorization = `Bearer ${KEY}`;
  return h;
}

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('요청이 이상해.', 400);
  }
  if (!isAdminCode(body?.code)) return fail('직원 암호가 필요해. 직원 메뉴로 다시 들어와줘.', 401);
  if (!URL_ || !KEY) return fail('서버 보관이 아직 안 켜졌어 (선생님께: Vercel 에 SUPABASE_SERVICE_ROLE_KEY).', 503);
  const base = `${URL_}/rest/v1/booth_photos`;

  try {
    if (body.action === 'save') {
      const image = String(body.image || '');
      if (!image.startsWith('/9j/') || image.length > 4_000_000) return fail('엽서 그림이 이상해.', 400);
      const row = {
        player_id: typeof body.playerId === 'string' ? body.playerId : null,
        insect_id: typeof body.insectId === 'string' ? body.insectId : null,
        ticket_code: typeof body.ticket === 'string' ? body.ticket.slice(0, 20) : null,
        orient: body.orient === 'landscape' ? 'landscape' : 'portrait',
        bg: typeof body.bg === 'string' ? body.bg.slice(0, 20) : null,
        image_base64: image,
      };
      const res = await fetch(base, {
        method: 'POST',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify(row),
      });
      if (!res.ok) {
        console.error('booth-photo save', res.status, await res.text().catch(() => ''));
        return fail(res.status === 404 ? '서버에 보관함 표가 없어 (선생님께: booth_photos SQL 실행).' : '서버에 못 올렸어. 다시 눌러줘.', 502);
      }
      const [saved] = await res.json();
      return NextResponse.json({
        ok: true,
        id: saved?.id,
        created_at: saved?.created_at,
      });
    }

    if (body.action === 'list') {
      const ticket = typeof body.ticket === 'string' ? body.ticket : '';
      const pid = typeof body.playerId === 'string' ? body.playerId : '';
      if (!ticket && !pid) return fail('번호가 없어.', 400);
      const filter = ticket ? `ticket_code=eq.${encodeURIComponent(ticket)}` : `player_id=eq.${encodeURIComponent(pid)}`;
      const res = await fetch(`${base}?select=id,created_at,orient,bg,insect_id,image_base64&${filter}&order=created_at.desc&limit=20`, { headers: headers() });
      if (!res.ok) {
        console.error('booth-photo list', res.status, await res.text().catch(() => ''));
        return fail(res.status === 404 ? '서버에 보관함 표가 없어 (선생님께: booth_photos SQL 실행).' : '못 불러왔어.', 502);
      }
      return NextResponse.json({ ok: true, photos: await res.json() });
    }

    if (body.action === 'delete') {
      const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : '';
      if (!id) return fail('지울 사진이 없어.', 400);
      const res = await fetch(`${base}?id=eq.${id}`, {
        method: 'DELETE',
        headers: headers(),
      });
      if (!res.ok) return fail('못 지웠어.', 502);
      return NextResponse.json({ ok: true });
    }
    return fail('모르는 요청이야.', 400);
  } catch (err) {
    console.error('booth-photo', err);
    return fail('서버에 연결이 안 돼. 잠깐 뒤에 다시.', 502);
  }
}

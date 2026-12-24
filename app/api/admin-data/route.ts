import { NextRequest, NextResponse } from 'next/server';
import { isAdminCode } from '@/lib/ticket-pin';

// 🔐 지우기는 여기서만 (2026-12-24 Jin "AI 로 해킹하고 기록 지우는 사람이 많다는데 막을 수 있어?")
//
// players·insects·battles 표에 RLS 를 켜고 **지우기(delete) 정책을 안 만든다** → 화면(anon 키)으로는 아무도 못 지움.
// 직원 화면의 🧹 오늘 기록 지우기만 이 서버 길로 지운다: 직원 암호 확인 → Supabase service_role 키(서버 전용)로 delete.
// (아이·곤충을 지우면 배틀·하트·엽서는 DB 가 같이 지움 = on delete cascade)
// SQL 은 supabase/schema.sql 맨 아래 2026-12-24 블록.

export const maxDuration = 30;

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function headers(): Record<string, string> {
  const h: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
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
  if (!URL_ || !KEY) return fail('서버 지우기가 아직 안 켜졌어 (선생님께: Vercel 에 SUPABASE_SERVICE_ROLE_KEY).', 503);

  const table = body.action === 'delete-players' ? 'players' : body.action === 'delete-insects' ? 'insects' : '';
  if (!table) return fail('모르는 요청이야.', 400);
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((v: unknown) => typeof v === 'string' && UUID.test(v)) : [];
  // 한 번에 조금씩만 — 실수로 전부 지우는 길을 만들지 않는다
  if (!ids.length || ids.length > 50) return fail('지울 것이 없거나 너무 많아.', 400);

  try {
    const res = await fetch(`${URL_}/rest/v1/${table}?id=in.(${ids.join(',')})`, { method: 'DELETE', headers: headers() });
    if (!res.ok) {
      console.error('admin-data delete', table, res.status, await res.text().catch(() => ''));
      return fail('서버에서 못 지웠어. 다시 눌러줘.', 502);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('admin-data', e);
    return fail('서버에 연결이 안 돼. 다시 눌러줘.', 502);
  }
}

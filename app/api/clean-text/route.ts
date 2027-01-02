import { NextRequest, NextResponse } from 'next/server';
import { isAdminCode } from '@/lib/ticket-pin';

// 🧽 12/25 Jin "글자 들어간 그림 다시 만들게 해줘 — 없는 버전을 서버에 올려줘"
// 그날 AI 가 지시문 문장을 그림 안에 글자로 그려 넣었다. 원본 사진은 저장하지 않으므로(아동 개인정보)
// 처음부터 다시 그릴 수는 없고, **저장된 AI 그림에서 글자만 지운다**(곤충·배경·구도 그대로).
//  - action 'check' : 글자가 들어 있는지만 본다 (글 읽는 모델, 싸고 빠름)
//  - action 'clean' : 글자를 지운 그림을 돌려준다 (그림 모델). 저장은 화면에서 직원이 ✅ 누를 때.
// 직원 암호가 있어야 한다.
export const maxDuration = 60;

const KEY = process.env.GEMINI_API_KEY;
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image-preview';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const url = (m: string) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${KEY}`;

const CHECK_PROMPT =
  'Look at this illustration. Does it contain any written text — letters, words, sentences or numbers in any language ' +
  '(Korean, English, etc.), including faint or partial text near the edges? Ignore natural patterns on the creature. ' +
  'Answer JSON only: {"hasText": true|false, "text": "<what is written, short>"}';

const CLEAN_PROMPT =
  '이 그림에 들어간 글자·문장·숫자를 하나도 남김없이 전부 지워줘. 글자가 있던 자리는 주변 배경(하늘·빛·숲 등)으로 자연스럽게 채워줘. ' +
  '곤충(또는 공룡)의 모습·색·자세·크기·위치와 배경 분위기·구도는 하나도 바꾸지 말고 그대로 둬. 새 글자도 절대 쓰지 마. ' +
  'Remove every piece of text from this image and inpaint the background naturally. Keep the creature, colors, pose, framing and everything else exactly the same. ' +
  'Do not add any text.';

async function call(model: string, prompt: string, mimeType: string, data: string, extra: object = {}) {
  let res: Response | null = null;
  for (let i = 0; i < 2; i++) {
    res = await fetch(url(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data } }] }], ...extra }),
    });
    if (![429, 500, 503].includes(res.status)) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return res!;
}

export async function POST(req: NextRequest) {
  try {
    const { code, action, imageBase64, mimeType } = await req.json();
    if (!isAdminCode(code)) return NextResponse.json({ error: '직원 암호가 필요해요.' }, { status: 401 });
    if (!KEY) return NextResponse.json({ error: 'GEMINI_API_KEY 가 없어요.' }, { status: 500 });
    if (typeof imageBase64 !== 'string' || imageBase64.length < 100) return NextResponse.json({ error: '그림이 없어요.' }, { status: 400 });
    const mime = typeof mimeType === 'string' ? mimeType : 'image/jpeg';
    const data = imageBase64.replace(/^data:[^,]*,/, '');

    if (action === 'check') {
      const res = await call(TEXT_MODEL, CHECK_PROMPT, mime, data, {
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      });
      if (!res.ok) {
        console.error('clean-text check', res.status, (await res.text()).slice(0, 300));
        return NextResponse.json({ error: `확인 실패 (오류 ${res.status})` }, { status: 502 });
      }
      const j = await res.json();
      const txt = (j?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text || '').join('');
      let hasText = false;
      let text = '';
      try {
        const o = JSON.parse(txt.replace(/```json|```/g, '').trim());
        hasText = !!o.hasText;
        text = String(o.text || '').slice(0, 120);
      } catch {
        hasText = /"hasText"\s*:\s*true/.test(txt);
      }
      return NextResponse.json({ hasText, text });
    }

    if (action === 'clean') {
      const res = await call(IMAGE_MODEL, CLEAN_PROMPT, mime, data, {
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      });
      if (!res.ok) {
        console.error('clean-text clean', res.status, (await res.text()).slice(0, 300));
        const e = res.status === 402 ? 'AI 결제 잔액이 다 찼어요 (AI Studio → 결제)' : `지우기 실패 (오류 ${res.status}) — 다시 눌러줘`;
        return NextResponse.json({ error: e }, { status: 502 });
      }
      const j = await res.json();
      const part = (j?.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData?.data);
      if (!part) return NextResponse.json({ error: 'AI 가 그림을 안 줬어 — 다시 눌러줘' }, { status: 502 });
      return NextResponse.json({ imageBase64: part.inlineData.data, mimeType: part.inlineData.mimeType || 'image/png' });
    }

    return NextResponse.json({ error: '모르는 요청이에요.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || '문제가 생겼어요.' }, { status: 500 });
  }
}

'use client';

// 🎬 직원 설명 영상 — 폰 세로 화면용. 인스타 스토리처럼 장면이 저절로 넘어가고(위 막대), 오른쪽 누르기 = 다음 · 왼쪽 = 이전 · 꾹 누르기 = 멈춤.
// 그림 파일 없이 이모지 + 폰 모양 + 👆 손가락 움직임. 마지막 장 = 내 직원 번호 QR + 바로 해보기.
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { SITE_URL, ticketUrl } from '@/lib/site';
import { LORA } from '@/lib/venue';

type Scene = {
  /** 위 작은 글씨 */
  tag: string;
  title: string;
  /** 큰 그림 (이모지) */
  art: string;
  /** 폰 화면 안에 보여줄 것 */
  phone?: { top?: string; lines?: string[]; button?: string; tone?: 'green' | 'amber' | 'pink' | 'sky' };
  lines: string[];
  /** 꼭 기억할 것 */
  tip?: string;
  ms: number;
};

const SCENES: Scene[] = [
  {
    tag: '안녕하세요!',
    title: 'G7BB 배틀, 2분이면 끝!',
    art: '🐞🦖',
    lines: ['아이가 그린 그림이 AI 로 변신해서', '카드가 되고, 배틀까지 하는 게임이에요.', '순서대로 한 번 같이 볼게요 👀'],
    tip: '화면 오른쪽 누르기 = 다음 · 왼쪽 = 이전 · 꾹 = 멈춤',
    ms: 8000,
  },
  {
    tag: '1단계 · 종이',
    title: '종이 = 입장권',
    art: '📄✏️',
    phone: { top: '종이 오른쪽 위', lines: ['▣ QR', '014 · 🔐 3429'], tone: 'amber' },
    lines: ['결제한 아이에게만 종이를 줘요.', '종이에 곤충(또는 공룡)을 크게 그려요.', '오른쪽 위 QR·번호·비밀번호가 그 아이 신분증!'],
    tip: '종이는 꼭 챙겨 가라고 해주세요 — 다시 올 때 이 QR 로 이어서 해요',
    ms: 10000,
  },
  {
    tag: '2단계 · 들어가기',
    title: 'QR 찍기',
    art: '📷',
    phone: { top: 'g7bb.vercel.app', button: '📷 종이 QR 찍고 시작하기', tone: 'green' },
    lines: ['태블릿 카메라로 종이 QR 을 찍거나', '첫 화면 📷 버튼을 눌러 앱 안에서 찍어요.', '안 찍히면 "QR이 안 찍혀요" → 번호 + 비밀번호 4자리'],
    ms: 10000,
  },
  {
    tag: '3단계 · 시작',
    title: '닉네임 · 질문 3개 · 퀴즈 1개',
    art: '🙋',
    phone: { top: '내 닉네임', lines: ['[ 용감한지우 ]', '좋아하는 공룡은?', '🎓 퀴즈 1문제'], button: '만들러 가기 →', tone: 'sky' },
    lines: ['닉네임이 곧 곤충 이름이 돼요.', '퀴즈를 맞히면 레벨 +1 (틀려도 진행돼요).', '어려우면 엄마·아빠랑 같이 풀어도 돼요!'],
    ms: 9000,
  },
  {
    tag: '4단계 · 만들기',
    title: '내 곤충 설정하기',
    art: '🎨',
    phone: { top: '🦖 공룡 | 🐞 곤충', lines: ['종류 고르기', '✏️ 생김새·효과 글', '출신지 · 몸의 힘 1~5', '색깔 · 느낌'], tone: 'pink' },
    lines: ['위에서부터 차례로 고르면 돼요.', '✏️ 생김새·효과를 자세히 쓸수록 그림이 멋져요!', '(예: "번개가 치는 금색 뿔, 불꽃 날개")'],
    tip: '출신지는 가위바위보 상성 · 몸의 힘은 점수 나누기예요',
    ms: 11000,
  },
  {
    tag: '5단계 · 변신',
    title: '그림 찍으면 AI 변신!',
    art: '📸✨',
    phone: { top: '맨 아래', button: '📸 그림 찍기 → 🪄 변신', tone: 'green' },
    lines: ['맨 아래에서 종이 그림을 찍어요 (그림 칸만 꽉 차게).', '15초쯤 기다리면 멋진 곤충이 나와요.', '마음에 안 들면 다시 만들기 2번까지 → 골라서 저장!'],
    tip: '변신 중엔 화면을 끄거나 나가지 않게 해주세요',
    ms: 11000,
  },
  {
    tag: '6단계 · 카드 뽑기',
    title: '셀피로 카드 인쇄',
    art: '🃏🖨️',
    phone: { top: '직원 메뉴', lines: ['🔔 새 카드 바로 인쇄', `📍 ${LORA.emoji} ${LORA.short} 선택`], button: '📤 셀피로 → Canon PRINT', tone: 'amber' },
    lines: ['직원 폰: 직원 메뉴 → 🔔 새 카드 바로 인쇄 → ▶️ 시작.', '아이가 저장하면 띵! 카드가 떠요 → 📤 셀피로.', `카드 왼쪽 위에 "${LORA.name}" 이 찍혀요.`],
    tip: `처음 한 번 "이 기기는 어디?" 를 ${LORA.short}로 골라두세요`,
    ms: 12000,
  },
  {
    tag: '7단계 · 배틀',
    title: '랭킹 도전 3판',
    art: '⚔️',
    phone: { top: '⚡ 필살기 기회!', lines: ['⭕ 고리가 겹칠 때 탭', '🎵 리듬 · 🍯 연타'], button: '⚡', tone: 'sky' },
    lines: ['카드 화면에서 배틀 시작 → 랭커와 3판.', '⚡ 기회가 오면: 고리 겹칠 때 / 리듬 맞춰 / 마구 연타!', '중간에 퀴즈 · 🎁 보물상자, 마지막 퀴즈 맞히면 한 판 더'],
    tip: '미리 마구 누르지 말고 "딱 맞을 때" 한 번!',
    ms: 12000,
  },
  {
    tag: '8단계 · 끝',
    title: '게임 끝 → 저절로 로그아웃',
    art: '🏁',
    phone: { top: '🏁 게임 끝!', lines: ['90초 뒤 로그아웃'], button: '👋 다음 친구 차례', tone: 'pink' },
    lines: ['다 하면 90초 뒤 저절로 첫 화면으로 가요.', '바로 다음 아이가 하려면 👋 끝내기 버튼.', '다시 오면 같은 종이 QR → "레벨업 접속!!"'],
    ms: 9000,
  },
  {
    tag: '직원 메뉴',
    title: 'g7bb.vercel.app/admin',
    art: '🧑‍🏫',
    phone: { top: '직원 메뉴 (암호는 Jin 에게)', lines: [`📺 ${LORA.short} 순위판`, '💰 참가권 올려주기', '🎣 곤충낚시 타이머', '🖨️ 만든 카드 다시 보기'], tone: 'amber' },
    lines: ['📺 순위판: 모니터에 띄워두면 저절로 바뀌어요.', '💰 참가권: 번호를 찾아 금액·게임 올려주기.', '🎣 곤충낚시: 사람 추가 → ▶️ 시작 = 5분 → ⏹ 종료'],
    ms: 12000,
  },
  {
    tag: '막히면',
    title: '이럴 땐 이렇게!',
    art: '🛟',
    lines: ['📶 "연결 못 했어" → 와이파이 확인 후 다시', '🔐 QR 안 찍힘 → 번호 + 비밀번호로 들어가기', '🪄 변신 실패 → 10초 뒤 다시 누르기', '그래도 안 되면 화면 캡처해서 Jin 에게!'],
    ms: 11000,
  },
];

const TONE: Record<string, string> = {
  green: 'bg-emerald-400 text-slate-900',
  amber: 'bg-amber-400 text-slate-900',
  pink: 'bg-pink-400 text-slate-900',
  sky: 'bg-sky-400 text-slate-900',
};

function Phone({ p }: { p: NonNullable<Scene['phone']> }) {
  return (
    <div className="sg-phone relative mx-auto w-[58%] max-w-[15rem] aspect-[9/16] rounded-[1.6rem] border-[5px] border-slate-300 bg-slate-950 shadow-[0_0_40px_rgba(56,189,248,0.25)] overflow-hidden">
      <div className="mx-auto mt-1.5 h-1.5 w-12 rounded-full bg-slate-700" />
      <div className="px-3 pt-3 flex flex-col gap-2 text-center">
        {p.top && <p className="text-[0.8rem] font-black text-slate-300">{p.top}</p>}
        {p.lines?.map((l, i) => (
          <div key={l} className="sg-line rounded-lg bg-slate-800 px-2 py-2 text-[0.85rem] font-bold text-slate-100" style={{ animationDelay: `${0.4 + i * 0.35}s` }}>
            {l}
          </div>
        ))}
      </div>
      {p.button && (
        <div className="absolute inset-x-3 bottom-7">
          <div className={`sg-btn rounded-xl px-2 py-3 text-center text-[0.9rem] font-black ${TONE[p.tone ?? 'green']}`}>{p.button}</div>
          <span className="sg-finger absolute right-3 -bottom-5 text-3xl">👆</span>
        </div>
      )}
    </div>
  );
}

export default function StaffGuide({ ticket, pin }: { ticket: string | null; pin: string | null }) {
  const total = SCENES.length + 1; // + 마지막 QR 장
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [t, setT] = useState(0); // 이 장에서 흐른 시간
  const [qr, setQr] = useState<string | null>(null);
  const holdRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  // QR = 고정 주소(종이와 같은 규칙) · 버튼 = 지금 열린 주소에서 바로
  const playUrl = ticket ? ticketUrl(ticket, pin) : null;
  const playHere = ticket ? `/start?t=${ticket}${pin ? `&k=${pin}` : ''}` : null;
  const num = ticket ? ticket.slice(2) : null;
  const onLast = i >= SCENES.length;
  const scene = SCENES[i];

  useEffect(() => {
    if (!playUrl) return;
    QRCode.toDataURL(playUrl, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(null));
  }, [playUrl]);

  const go = useCallback(
    (d: number) => {
      setI((x) => Math.max(0, Math.min(total - 1, x + d)));
      setT(0);
    },
    [total]
  );

  // ⏱ 저절로 넘기기 (마지막 QR 장에선 멈춤)
  useEffect(() => {
    if (paused || onLast) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      setT((x) => {
        const nx = x + dt;
        if (nx >= scene.ms) {
          window.setTimeout(() => go(1), 0);
          return scene.ms;
        }
        return nx;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, onLast, scene, go]);

  // 꾹 누르면 멈춤, 짧게 누르면 왼쪽 = 이전 · 오른쪽 = 다음
  function down() {
    heldRef.current = false;
    holdRef.current = window.setTimeout(() => {
      heldRef.current = true;
      setPaused(true);
    }, 350);
  }
  function up(e: React.PointerEvent) {
    if (holdRef.current) window.clearTimeout(holdRef.current);
    if (heldRef.current) {
      setPaused(false);
      return;
    }
    const x = e.clientX / window.innerWidth;
    go(x < 0.33 ? -1 : 1);
  }

  return (
    <main className="fixed inset-0 bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-white select-none overflow-hidden" style={{ wordBreak: 'keep-all' }}>
      <style>{CSS}</style>
      {/* 위 진행 막대 */}
      <div className="absolute inset-x-2 top-2 z-20 flex gap-1">
        {Array.from({ length: total }).map((_, k) => (
          <div key={k} className="h-1 flex-1 rounded-full bg-white/20 overflow-hidden">
            <div className="h-full bg-white" style={{ width: k < i ? '100%' : k === i ? (onLast ? '100%' : `${(t / scene.ms) * 100}%`) : '0%' }} />
          </div>
        ))}
      </div>
      <div className="absolute top-5 inset-x-3 z-20 flex items-center justify-between text-xs font-bold text-white/70">
        <span>🎬 G7BB 직원 설명{num ? ` · 내 번호 ${num}` : ''}</span>
        <span>{paused ? '⏸ 멈춤' : `${Math.min(i + 1, total)} / ${total}`}</span>
      </div>

      {!onLast ? (
        <div key={i} className="absolute inset-0 pt-12 pb-6 px-5 flex flex-col" onPointerDown={down} onPointerUp={up} onPointerCancel={() => holdRef.current && window.clearTimeout(holdRef.current)}>
          <p className="sg-in text-center text-sm font-black text-amber-300 mt-2">{scene.tag}</p>
          <h1 className="sg-in text-center text-[1.75rem] leading-tight font-black mt-1" style={{ animationDelay: '0.1s' }}>
            {scene.title}
          </h1>
          <div className="flex-1 min-h-0 flex flex-col justify-center gap-3 py-3">
            {scene.phone ? <Phone p={scene.phone} /> : <p className="sg-art text-center text-[6rem] leading-none">{scene.art}</p>}
            {scene.phone && <p className="sg-art text-center text-4xl -mt-1">{scene.art}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            {scene.lines.map((l, k) => (
              <p key={l} className="sg-in text-[1.05rem] font-bold leading-snug text-slate-100" style={{ animationDelay: `${0.5 + k * 0.6}s` }}>
                • {l}
              </p>
            ))}
            {scene.tip && (
              <p className="sg-in mt-1 rounded-xl border-2 border-amber-300/70 bg-amber-400/15 px-3 py-2 text-[0.95rem] font-black text-amber-200" style={{ animationDelay: `${0.6 + scene.lines.length * 0.6}s` }}>
                💡 {scene.tip}
              </p>
            )}
          </div>
          <p className="mt-3 text-center text-[0.7rem] text-white/40">◀ 왼쪽 이전 · 오른쪽 다음 ▶ · 꾹 = 멈춤</p>
        </div>
      ) : (
        <div className="absolute inset-0 pt-12 pb-6 px-5 flex flex-col items-center overflow-y-auto">
          <p className="sg-in text-sm font-black text-amber-300 mt-2">마지막!</p>
          <h1 className="sg-in text-[1.75rem] leading-tight font-black text-center mt-1">이제 직접 해봐요 🎮</h1>
          {ticket ? (
            <>
              <p className="sg-in mt-2 text-center text-[1rem] font-bold text-slate-200">
                직원 테스트 번호 <b className="text-amber-300 text-xl">{num}</b>번 · 🔐 {pin}
              </p>
              <div className="sg-art mt-3 rounded-2xl bg-white p-3">{qr ? <img src={qr} alt="QR" className="w-[min(62vw,16rem)] h-auto" /> : <div className="w-[min(62vw,16rem)] aspect-square" />}</div>
              <p className="mt-2 text-center text-sm text-slate-300">태블릿으로 이 QR 을 찍거나, 아래 버튼으로 이 폰에서 바로!</p>
              <a href={playHere!} className="sg-btn mt-3 w-full max-w-sm rounded-2xl bg-emerald-400 text-slate-900 py-4 text-center text-xl font-black">
                ▶️ 이 폰으로 바로 해보기
              </a>
              <ul className="mt-4 w-full max-w-sm text-[0.9rem] text-slate-300 flex flex-col gap-1">
                <li>✅ 900번대 테스트 번호라 <b>진짜 아이 순위에 안 섞여요</b></li>
                <li>✅ 게임 횟수 제한 · 30분 대기 없이 계속 해볼 수 있어요</li>
                <li>✅ 종이 그림 대신 아무 그림·사진을 찍어도 돼요</li>
              </ul>
            </>
          ) : (
            <p className="mt-4 rounded-xl bg-slate-800 px-4 py-3 text-center text-[1rem] font-bold text-slate-200">
              Jin 이 보내준 <b>내 번호 링크</b>로 열면 여기에 내 직원 번호 QR 이 떠요.
              <br />
              <span className="text-slate-400 text-sm">(또는 받은 QR 종이를 찍어도 돼요)</span>
            </p>
          )}
          <div className="mt-5 flex gap-2">
            <button onClick={() => go(-1)} className="rounded-xl bg-slate-800 border border-slate-600 px-4 py-2 font-bold">
              ◀ 이전
            </button>
            <button
              onClick={() => {
                setI(0);
                setT(0);
              }}
              className="rounded-xl bg-slate-800 border border-slate-600 px-4 py-2 font-bold"
            >
              🔁 처음부터 다시
            </button>
          </div>
          <p className="mt-4 text-center text-xs text-white/40">{SITE_URL.replace('https://', '')}</p>
        </div>
      )}
    </main>
  );
}

const CSS = `
@keyframes sg-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes sg-art { 0% { opacity: 0; transform: scale(0.6); } 60% { opacity: 1; transform: scale(1.08); } 100% { transform: scale(1); } }
@keyframes sg-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@keyframes sg-finger { 0%, 100% { transform: translate(0, 0) scale(1); } 45% { transform: translate(-14px, -18px) scale(1); } 55% { transform: translate(-14px, -18px) scale(0.85); } 70% { transform: translate(-14px, -18px) scale(1); } }
@keyframes sg-press { 0%, 40%, 70%, 100% { transform: scale(1); filter: none; } 55% { transform: scale(0.94); filter: brightness(1.25); } }
.sg-in { opacity: 0; animation: sg-in 0.55s ease-out forwards; }
.sg-line { opacity: 0; animation: sg-in 0.45s ease-out forwards; }
.sg-art { animation: sg-art 0.7s ease-out both, sg-bob 2.4s ease-in-out 0.8s infinite; }
.sg-phone { animation: sg-art 0.7s ease-out both; }
.sg-finger { animation: sg-finger 2s ease-in-out 1s infinite; }
.sg-btn { animation: sg-press 2s ease-in-out 1s infinite; }
`;

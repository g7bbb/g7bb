'use client';

// 🐣 어린이모드 만들기 (12/31 Jin "선택 및 프롬프트 입력 최소화") — 종류 → 색깔 → 그림 찍기. 이름은 /start 에서.
// 타입·출신지·나이는 앱이 골라 준다 (app/upload/page.tsx). 바꾼 값은 보통모드 칸과 같은 상태라, 중간에 모드를 바꿔도 그대로 남는다.
import { useState } from 'react';
import { COLORS } from '@/lib/appearance';
import { THEMES, THEME_LABEL, creatureOf, type Theme } from '@/lib/theme';
import { KidSteps } from '@/app/mode-select';

type Kind = { key: string; label: string; icon: React.ReactNode; custom?: string };

/** 목록에 이모지가 없는 종류는 간단한 그림으로 */
function Beetle({ kind }: { kind: 'stag' | 'rhino' }) {
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden>
      <g stroke="#3f1d0b" strokeWidth="3.4" strokeLinecap="round" fill="none">
        <path d="M20 34 8 28M20 42 7 44M22 50 12 58M44 34l12-6M44 42l13 2M42 50l10 8" />
        {kind === 'stag' ? <path strokeWidth="4.6" d="M26 17C14 14 14 4 22 2c-2 6 2 8 8 10M38 17c12-3 12-13 4-15 2 6-2 8-8 10" /> : <path strokeWidth="5" d="M32 18V6M32 7 25 2M32 7l7-5" />}
      </g>
      <ellipse cx="32" cy="43" rx="14" ry="17" fill="#7c3f16" />
      <path d="M32 28v32" stroke="#3f1d0b" strokeWidth="2.4" />
      <ellipse cx="32" cy="27" rx="12" ry="7" fill="#5b2a0d" />
      <ellipse cx="32" cy="19" rx="8" ry="5.5" fill="#3f1d0b" />
      <circle cx="28.5" cy="18.5" r="1.5" fill="#fff" />
      <circle cx="35.5" cy="18.5" r="1.5" fill="#fff" />
    </svg>
  );
}
function Mantis() {
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden>
      <g stroke="#15803d" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M34 42 24 48l-4 12M38 45l-4 6 2 10M44 47l5 5 1 9" />
        <path strokeWidth="4.6" d="M30 26 17 34l-3-14M33 30 24 42l-7-9" />
        <path strokeWidth="1.8" d="M27 9 20 1M33 9l6-8" />
      </g>
      <path d="M30 18 40 42" stroke="#22c55e" strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="48" cy="46" rx="14" ry="6.5" transform="rotate(18 48 46)" fill="#22c55e" />
      <path d="M38 40 62 47l-22 4z" fill="#86efac" />
      <path d="M21 9h18l-9 13z" fill="#22c55e" stroke="#22c55e" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="22" cy="10" r="3.2" fill="#0f172a" />
      <circle cx="38" cy="10" r="3.2" fill="#0f172a" />
    </svg>
  );
}
function Dino({ kind }: { kind: 'tri' | 'stego' | 'spino' | 'ankylo' }) {
  const c = { tri: '#65a30d', stego: '#0d9488', spino: '#2563eb', ankylo: '#b45309' }[kind];
  return (
    <svg viewBox="0 0 72 60" width="100%" height="100%" aria-hidden>
      {kind === 'stego' && <path d="M20 24l5-12 6 9 6-12 6 11 7-8 2 13z" fill="#fb923c" />}
      {kind === 'spino' && <path d="M20 26C24 4 46 2 52 26z" fill="#fb7185" />}
      {kind === 'ankylo' && <path d="M20 24l4-7 4 6 4-8 4 7 4-8 4 8 4-6 3 8z" fill="#fcd34d" />}
      <path d="M22 34C14 34 8 40 2 38" stroke={c} strokeWidth="8" strokeLinecap="round" fill="none" />
      {kind === 'ankylo' && <circle cx="5" cy="38" r="6" fill="#78350f" />}
      <ellipse cx="36" cy="33" rx="19" ry="12" fill={c} />
      <g stroke={c} strokeWidth="7" strokeLinecap="round">
        <path d="M26 42v11M46 42v11" />
      </g>
      {kind === 'tri' && <ellipse cx="54" cy="24" rx="8" ry="13" fill="#facc15" />}
      <ellipse cx="59" cy="29" rx={kind === 'spino' ? 12 : 9} ry="7.5" fill={c} />
      {kind === 'tri' && <path d="M57 23l5-12 1 12M64 23l6-9-2 11M67 28l5-3-3 6z" fill="#fff" stroke="#475569" strokeWidth="0.8" />}
      <circle cx="60" cy="27" r="2" fill="#0f172a" />
    </svg>
  );
}
const E = (e: string) => <span className="text-[4rem] leading-none">{e}</span>;

const KINDS: Record<Theme, Kind[]> = {
  dino: [
    { key: 'trex', label: '티라노', icon: E('🦖') },
    { key: 'brachio', label: '브라키오', icon: E('🦕') },
    { key: 'triceratops', label: '트리케라톱스', icon: <Dino kind="tri" /> },
    { key: 'stego', label: '스테고', icon: <Dino kind="stego" /> },
    { key: 'spino', label: '스피노', icon: <Dino kind="spino" /> },
    { key: 'ankylo', label: '안킬로', icon: <Dino kind="ankylo" /> },
  ],
  insect: [
    { key: 'stag', label: '사슴벌레', icon: <Beetle kind="stag" /> },
    { key: 'rhino', label: '장수풍뎅이', icon: <Beetle kind="rhino" /> },
    { key: 'butterfly', label: '나비', icon: E('🦋') },
    { key: 'mantis', label: '사마귀', icon: <Mantis /> },
    { key: 'bee', label: '벌', icon: E('🐝') },
    { key: 'other', label: '무당벌레', icon: E('🐞'), custom: '무당벌레' },
  ],
};

const SWATCH: Record<string, string> = {
  black: '#0f172a',
  brown: '#8b4513',
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  purple: '#a855f7',
  gold: 'linear-gradient(135deg,#fde68a,#f59e0b 60%,#fef3c7)',
  rainbow: 'conic-gradient(#ef4444,#facc15,#22c55e,#3b82f6,#a855f7,#ef4444)',
};

export default function KidForm({
  theme,
  canChangeTheme,
  onTheme,
  species,
  customSpecies,
  onKind,
  color,
  onColor,
  previewUrl,
  onCamera,
  onAlbum,
  loading,
  canConvert,
  onConvert,
}: {
  theme: Theme;
  canChangeTheme: boolean;
  onTheme: (t: Theme) => void;
  species: string;
  customSpecies: string;
  onKind: (key: string, custom: string) => void;
  color: string;
  onColor: (c: string) => void;
  previewUrl: string | null;
  onCamera: () => void;
  onAlbum: () => void;
  loading: boolean;
  canConvert: boolean;
  onConvert: () => void;
}) {
  // 다시 들어오면(탭이 꺼졌다 켜짐·모드 바꿈) 이미 고른 데까지 건너뛴다
  const [step, setStep] = useState<2 | 3 | 4>(() => (!species ? 2 : previewUrl ? 4 : 3));
  const creature = creatureOf(theme);
  const next = 'w-full rounded-2xl bg-amber-300 text-amber-950 font-black text-2xl py-5 disabled:opacity-40';
  const picked = (k: Kind) => species === k.key && (!k.custom || customSpecies === k.custom);

  return (
    <div className="flex flex-col gap-5" style={{ wordBreak: 'keep-all' }}>
      <KidSteps step={step} />

      {step === 2 && (
        <>
          <h2 className="card-font-title text-center text-3xl">뭘 만들까?</h2>
          {canChangeTheme && (
            <div className="grid grid-cols-2 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onTheme(t)}
                  aria-pressed={theme === t}
                  className={`rounded-2xl py-3 text-xl font-black ${theme === t ? 'bg-emerald-400 text-emerald-950' : 'bg-slate-800 text-slate-300'}`}
                >
                  {THEME_LABEL[t]}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {KINDS[theme].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => {
                  // 고르면 바로 다음으로 (누를 것을 하나라도 줄인다). 고른 게 보이게 아주 잠깐 뒤에
                  onKind(k.key, k.custom ?? '');
                  window.setTimeout(() => setStep(3), 260);
                }}
                aria-pressed={picked(k)}
                className={`rounded-3xl bg-white text-slate-900 px-2 py-3 flex flex-col items-center gap-1 border-[6px] ${picked(k) ? 'border-amber-400' : 'border-white'}`}
              >
                <span className="h-[4.4rem] w-20 flex items-center justify-center">{k.icon}</span>
                <span className="text-lg font-black">{k.label}</span>
              </button>
            ))}
          </div>
          {KINDS[theme].some(picked) && (
            <button type="button" className={next} onClick={() => setStep(3)}>
              다음 →
            </button>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <h2 className="card-font-title text-center text-3xl">무슨 색이 좋아?</h2>
          <div className="grid grid-cols-3 gap-x-2 gap-y-4">
            {[{ key: '', label: '그림대로' }, ...COLORS].map((c) => (
              <button key={c.key || 'asis'} type="button" onClick={() => {
                onColor(c.key);
                window.setTimeout(() => setStep(4), 260);
              }} aria-pressed={color === c.key} className="flex flex-col items-center gap-1.5">
                <span
                  className={`h-[5.5rem] w-[5.5rem] rounded-full border-[7px] flex items-center justify-center text-4xl ${color === c.key ? 'border-amber-300' : 'border-slate-600'}`}
                  style={{ background: SWATCH[c.key] ?? '#ffffff' }}
                >
                  {c.key === '' && '🖍️'}
                </span>
                <span className={`text-lg font-black ${color === c.key ? 'text-amber-300' : ''}`}>{c.label}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="shrink-0 rounded-2xl bg-slate-700 px-5 text-xl font-black" onClick={() => setStep(2)}>
              ←<span className="sr-only"> 뒤로</span>
            </button>
            <button type="button" className={next} onClick={() => setStep(4)}>
              다음 →
            </button>
          </div>
        </>
      )}

      {step === 4 && (
        <>
          <h2 className="card-font-title text-center text-3xl">그림을 찍어줘!</h2>
          <button type="button" onClick={onCamera} className="rounded-3xl border-[5px] border-dashed border-amber-300 bg-white text-slate-900 min-h-[17rem] flex flex-col items-center justify-center gap-2 overflow-hidden">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="내가 찍은 그림" className="w-full max-h-[22rem] object-contain" />
            ) : (
              <>
                <span className="text-8xl leading-none">📷</span>
                <span className="text-2xl font-black">여기를 눌러!</span>
              </>
            )}
          </button>
          <button type="button" onClick={onAlbum} className="self-center rounded-full bg-slate-800 px-5 py-2.5 font-bold text-slate-200">
            🖼️ 앨범에서 고르기
          </button>
          <p className="text-center font-bold text-slate-300">힘·나이·사는 곳은 앱이 알아서 골라줄게!</p>
          <div className="flex gap-2">
            <button type="button" className="shrink-0 rounded-2xl bg-slate-700 px-5 text-xl font-black" onClick={() => setStep(3)} disabled={loading}>
              ←<span className="sr-only"> 뒤로</span>
            </button>
            <button type="button" className={next} disabled={loading || !previewUrl || !canConvert} onClick={onConvert}>
              {loading ? `${creature} 그리는 중...` : '✨ 변신!'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';
import AdminGate from './admin-gate';
import { forgetAdmin } from '@/lib/ticket-pin-client';
import { signOut } from '@/lib/session';
import { useEffect, useState } from 'react';
import { fetchRoomSettings, setClassRange, setCreateTheme, setExperienceMode } from '@/lib/experience';
import { ClassRange, LIB_ROOMS, ROOM_LABEL, RoomKey, deviceRoom, saveVenueRanges, setDeviceRoom, themeForRoom } from '@/lib/tournament';
import { LORA, loadVenueRanges, type TicketRange } from '@/lib/venue';
import VenuePicker from './venue-picker';
import { isBoothDevice, setBoothDevice } from '@/lib/booth-device';
import { RANK_LIMIT_MAX, RANK_LIMIT_ON, deviceRankGroup, setDeviceRankLimit } from '@/lib/rank-limit';

// 🧑‍🏫 직원 메뉴 (10/3 Jin: "직원용 화면에서 뒤로가기가 있으면 좋겠어. 주소를 다 못 외우니")
// 직원 화면 주소를 한곳에 모았다. 각 직원 화면 왼쪽 위 "← 직원 메뉴" 로 여기로 돌아온다.
// 암호는 그 기기에 기억된다 (lib/ticket-pin-client.ts) — 아이들도 쓰는 태블릿이면 다 쓰고 "직원 로그아웃".

const MENU: { href: string; emoji: string; title: string; desc: string }[] = [
  // 12/5 Jin: 만든 카드 다시 보기·출력을 제일 위로
  { href: '/admin/poster', emoji: '🖨️', title: '만든 카드 다시 보기 · 출력', desc: '곤충 찾기 → 셀피 카드 · A3 포스터 · 원본 그림 받기 · 📸 엽서 사진' },
  // 12/5 Jin: 촬영부스 사진 관련도 맨 위로
  { href: '/admin/poster?mode=photo', emoji: '📸', title: '촬영부스 · 곤충이랑 엽서 사진', desc: '초록 화면 앞에서 찍기 → 내 곤충이랑 합쳐 셀피 엽서(100×148) · 📺 큰 화면 · 배경 고르기 · ☁️ 보관' },
  // 12/5 Jin "새 카드가 올라가는 순간 셀피로 자동 인쇄" — 카드 인쇄 폰(유진)에서 켜두기
  { href: '/admin/auto-print', emoji: '🔔', title: '새 카드 바로 인쇄 (셀피 카드)', desc: '켜두면 아이가 곤충을 만들 때마다 띵! + 카드가 뜸 → 📤 셀피로 한 번 → Canon PRINT' },
  { href: '/admin/booth-screen', emoji: '🖥️', title: '촬영부스 모니터 (지나가는 사람용)', desc: '촬영 노트북에 연결한 모니터에 띄우기 · 지금 촬영 중인 모습 실시간 + 오늘 찍은 엽서 · 촬영 창과 같은 노트북에서' },
  // 🧪 (체험용) 11/25 — 큰 화면(노트북)에서 연다
  { href: '/howto', emoji: '🎬', title: '게임 설명 (큰 화면)', desc: '(체험용) 한 장씩 넘기며 설명 · 필살기 타이밍·주의할 점 · → 키/스페이스바로 넘기기' },
  { href: '/together', emoji: '📺', title: '오늘 곤충 다같이 보기', desc: '(체험용) 큰 화면 · 아이가 쓴 프롬프트와 능력치 · 왜 이렇게 만들었는지 발표' },
  { href: '/tournament', emoji: '⚔️', title: '배틀 토너먼트', desc: '(체험용) 큰 화면 · 무작위 대진표 · 선수는 배틀 태블릿에서 QR · 결승 3판 2선승' },
  { href: '/qr', emoji: '📱', title: '곤충 만들기 QR (큰 화면용)', desc: '(체험용) 아이들이 자기 폰으로 찍고 → 종이 QR → 곤충 만들기 → 내 카드' },
  { href: '/admin/reset', emoji: '🧹', title: '오늘 기록 지우기 (초기화)', desc: '(체험용) 연습한 아이·곤충 한 명씩 🗑️ 또는 전부 초기화 · 토너먼트 표 비우기 · 행사 기록은 그대로' },
  { href: '/arena', emoji: '📲', title: '이 기기를 배틀 태블릿으로', desc: '(체험용) 배틀용 태블릿 2대에서 한 번씩 누르기 · 이 기기에서만 배틀이 돼요 (아이 폰은 응원만)' },
  // 12/14 Jin "집에서 게임 — QR 찍으면 대기중, 직원 화면에 카드 · 집에서 게임하기 버튼 → 10게임"
  { href: '/admin/home-game', emoji: '🏠', title: '집에서 게임 (입금 확인)', desc: '집에서 QR 찍고 기다리는 아이 카드 · 입금 확인 → 🏠 10게임 열어주기 · 켜 두면 띵 알림' },
  // 12/24 Jin "직원 4명에게 설명 영상 링크 + 직원 QR 991~995"
  { href: '/staff-guide', emoji: '🎬', title: '직원 설명 영상 (폰용)', desc: '2분 · 저절로 넘어감 · 끝나면 직원 번호 QR · 나눠줄 QR 종이 = /staff-guide/sheet' },
  // 12/24 Jin "로라바운스에서 곤충낚시 처음 — 사람 추가하고 시작 누르면 5분, 최대 10명"
  { href: '/admin/fishing', emoji: '🎣', title: '곤충낚시 타이머', desc: '사람 추가(최대 10명) → ▶️ 시작 = 5분 → 끝나면 띵! → ⏹ 종료 · 이 기기에만 저장' },
  // 12/24 Jin "해킹하고 기록 지우는 사람이 많다는데" → 기록을 파일로 받아 두기 (그림 빼고, 읽기만)
  // 12/25 Jin "글자 들어간 그림 다시 만들게 — 없는 버전을 서버에" (AI 가 지시문을 그림에 글자로 그림)
  { href: '/admin/clean-text', emoji: '🧽', title: '그림 속 글자 지우기', desc: '오늘 그림 중 글자 들어간 것 찾기 → 글자만 지우기 → 보고 ✅ 저장 (곤충·배경 그대로)' },
  { href: '/admin/backup', emoji: '📦', title: '전체 기록 백업 받기', desc: '아이·곤충 레벨·배틀 점수를 파일 하나로 · 행사 날 아침·점심·끝에 한 번씩' },
  { href: '/admin/tier', emoji: '💰', title: '참가권 올려주기', desc: '1만·10만원 · 30분 대기 풀기 · 종이 비밀번호 보기' },
  { href: '/admin/judge', emoji: '🎨', title: '곤충 사생대회 심사', desc: '1~3등 고르기 (하트는 참고)' },
  // 12/6 Jin "직원화면에서 전체순위만 스크롤해서 볼 수 있는 화면"
  { href: '/admin/ranking', emoji: '📋', title: '전체 순위 (직원용)', desc: '1위부터 끝까지 손으로 스크롤 · 아이 닉네임·번호 · 이름·번호로 찾기 · 지난 행사도' },
  { href: '/live', emoji: '📺', title: '실시간 랭킹 (모니터용)', desc: '영상 옆 모니터에 띄워두기 · 자동으로 새로고침' },
  { href: '/print', emoji: '📄', title: '참가 용지 인쇄', desc: '종이 PDF 만들기' },
  { href: '/', emoji: '🏠', title: '게임 첫 화면', desc: '아이들이 쓰는 화면으로' },
];

/**
 * 💻 PC(넓은 화면)에서는 작게 여러 줄로 (12/6 Jin "폰은 크게가 보기 쉬운데 PC 는 자리를 너무 많이 차지해").
 * 폭 900px 이상이면 글자 기준을 16px 로 되돌리고(터치 노트북은 태블릿 확대 규칙에 걸려 26px 이 됨) 칸을 2줄('half')·3줄('third')로.
 * 폰·태블릿 세로(900 미만)는 그대로.
 */
const PC_LAYOUT: 'half' | 'third' | 'quad' = 'quad';

export default function AdminHome() {
  const [pc, setPc] = useState<'half' | 'third' | 'quad'>(PC_LAYOUT);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('pc');
    if (q === 'half' || q === 'third' || q === 'quad') setPc(q);
  }, []);
  return (
    <AdminGate title="직원 메뉴" hideBack>
      <style jsx global>{`
        @media (min-width: 900px) {
          html {
            font-size: 16px !important;
          }
          .admin-menu {
            max-width: 1180px !important;
            display: grid !important;
            gap: 10px !important;
            padding-top: 20px !important;
          }
          .admin-menu.pc-half {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .admin-menu.pc-third {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px !important;
          }
          .admin-menu > h1,
          .admin-menu > .admin-wide {
            grid-column: 1 / -1;
          }
          .admin-menu > h1 {
            font-size: 1.25rem;
            margin: 0;
          }
          .admin-menu .admin-item {
            padding: 10px 14px;
            gap: 12px;
            border-radius: 14px;
          }
          .admin-menu .admin-item .admin-emoji {
            font-size: 1.5rem;
          }
          .admin-menu .admin-item .admin-title {
            font-size: 1rem;
          }
          .admin-menu .admin-item .admin-desc {
            font-size: 0.78rem;
            line-height: 1.35;
          }
          .admin-menu.pc-third .admin-item {
            padding: 8px 12px;
            gap: 10px;
          }
          .admin-menu.pc-third .admin-item .admin-emoji {
            font-size: 1.25rem;
          }
          .admin-menu.pc-third .admin-item .admin-title {
            font-size: 0.9rem;
          }
          .admin-menu.pc-third .admin-item .admin-desc {
            font-size: 0.7rem;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }
          /* 4칸 · 글씨 15% 크게 (12/6 Jin) */
          .admin-menu.pc-quad {
            max-width: 1500px !important;
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
          .admin-menu.pc-quad > h1 {
            font-size: 1.45rem;
          }
          .admin-menu.pc-quad .admin-item {
            padding: 12px 14px;
            gap: 10px;
          }
          .admin-menu.pc-quad .admin-item .admin-emoji {
            font-size: 1.7rem;
          }
          .admin-menu.pc-quad .admin-item .admin-title {
            font-size: 1.15rem;
            line-height: 1.3;
          }
          .admin-menu.pc-quad .admin-item .admin-desc {
            font-size: 0.9rem;
            line-height: 1.4;
          }
          .admin-menu .admin-wide.admin-bottom {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
          }
          .admin-menu .admin-bottom > * {
            margin: 0 !important;
            padding-top: 10px !important;
            padding-bottom: 10px !important;
          }
        }
      `}</style>
      <main className={`admin-menu pc-${pc} max-w-md mx-auto min-h-screen flex flex-col gap-3 px-5 py-8 content-start`} style={{ wordBreak: 'keep-all' }}>
        <h1 className="text-2xl font-black text-center mb-2">🧑‍🏫 직원 메뉴</h1>
        <LocationPanel />
        <VenuePanel />
        <ModeSwitch />
        <BoothDeviceSwitch />
        <RankLimitSwitch />
        {MENU.map((m) => (
          <Link key={m.href} href={m.href} className="admin-item bg-slate-800 hover:bg-slate-700 rounded-2xl px-5 py-4 flex items-center gap-4">
            <span className="admin-emoji text-3xl">{m.emoji}</span>
            <span className="min-w-0">
              <span className="admin-title block text-lg font-black">{m.title}</span>
              <span className="admin-desc block text-sm text-slate-400">{m.desc}</span>
            </span>
          </Link>
        ))}
        <div className="admin-wide admin-bottom flex flex-col">
        <button
          onClick={() => {
            signOut();
            window.alert('이 기기에 들어와 있던 아이를 로그아웃했어요.');
          }}
          className="mt-4 bg-amber-400 text-slate-900 font-black py-4 rounded-2xl"
        >
          👋 이 기기의 아이 로그아웃 (다음 친구 차례)
        </button>
        <button
          onClick={() => {
            forgetAdmin();
            window.location.href = '/';
          }}
          className="mt-2 bg-slate-700 font-bold py-3 rounded-2xl"
        >
          🔒 직원 로그아웃 (이 기기에서 암호 지우기)
        </button>
        {/* 12/24 Jin "이 영상 재생은 직원 화면 맨 밑에 재생 버튼" — 로라바운스 큰 화면용 체험 소개 영상 */}
        <Link
          href="/lora-promo"
          className="mt-4 flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 py-5 font-black text-white"
        >
          <span className="text-3xl">▶️</span>
          <span className="text-left leading-tight">
            <span className="block text-lg">로라바운스 체험 소개 영상 틀기</span>
            <span className="block text-xs font-bold text-white/80">약 48초 반복 · 화면 누르면 전체 화면 · 인터넷 끊겨도 계속</span>
          </span>
        </Link>
        </div>
      </main>
    </AdminGate>
  );
}

/**
 * 🎪/🏫 행사용 · 체험용 고르기 (11/25 체험 모드 스위치 → 12/10 Jin "직원화면에서 행사용, 체험용 선택할 수 있게" 두 칸 버튼으로).
 * 체험용 = 아이 화면에서 랭킹·배틀·뱃지·참가권 숨김 + 토너먼트 대결장 (lib/experience.ts). 저장은 전과 같다(T-ROOM survey.mode).
 * 🦖🐞 공룡/곤충은 여기서가 아니라 아이가 만들기 화면에서 고른다 (두 모드 모두).
 */
function ModeSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [ranges, setRanges] = useState<Record<RoomKey, ClassRange | null>>({ '': null, '1': null, '2': null });
  useEffect(() => {
    void fetchRoomSettings().then((r) => {
      setOn(r.on);
      setRanges(r.ranges);
    });
  }, []);
  async function pick(next: boolean) {
    if (on === null || next === on) return;
    // ⚠️ 이 버튼은 사이트 전체(모든 기기·모든 아이)를 바꾼다 — 부스와 도서관이 같은 날이면 누르지 말고 아래 📚 도서관 번호로 (12/11)
    if (
      !window.confirm(
        next
          ? '🏫 사이트 전체를 체험용으로 바꿀까요?\n⚠️ 모든 기기 · 모든 아이(부스 포함)가 체험용이 돼요.\n부스(행사용)와 도서관을 같이 하는 날엔 누르지 말고, 행사용 그대로 두고 아래 📚 도서관 반 번호를 넣어주세요.'
          : '🎪 사이트 전체를 행사용으로 바꿀까요?\n랭킹 도전·배틀·뱃지·참가권 화면으로 돌아가요. (📚 도서관 번호 아이들은 그대로 체험용)',
      )
    )
      return;
    setBusy(true);
    try {
      await setExperienceMode(next);
      setOn(next);
    } catch {
      window.alert('바꾸지 못했어요. 인터넷을 확인하고 다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }
  const opts: { value: boolean; emoji: string; title: string; desc: string }[] = [
    { value: false, emoji: '🎪', title: '행사용', desc: '랭킹 도전 · 참가권 · 순위판' },
    { value: true, emoji: '🏫', title: '체험용', desc: '교실 · 토너먼트 · 발표' },
  ];
  return (
    <div className="admin-item rounded-2xl px-4 py-3 border-2 border-slate-600 bg-slate-800" style={{ wordBreak: 'keep-all' }}>
      <p className="admin-title text-lg font-black">🎛️ 게임 모드 {on === null && <span className="text-slate-400 text-sm">불러오는 중…</span>}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {opts.map((o) => {
          const active = on === o.value;
          return (
            <button
              key={o.title}
              onClick={() => void pick(o.value)}
              disabled={busy || on === null}
              className={`rounded-xl px-3 py-2.5 text-left border-2 disabled:opacity-60 ${
                active ? (o.value ? 'bg-emerald-500 text-slate-900 border-emerald-200' : 'bg-amber-400 text-slate-900 border-amber-200') : 'bg-slate-900 text-slate-200 border-slate-700'
              }`}
            >
              <span className="block text-lg font-black">
                {o.emoji} {o.title}
                {active && ' ✓'}
              </span>
              <span className={`admin-desc block text-xs ${active ? 'text-slate-800' : 'text-slate-400'}`}>{o.desc}</span>
            </button>
          );
        })}
      </div>
      <p className="admin-desc mt-2 text-xs font-bold text-amber-200">⚠️ 이 두 칸은 사이트 전체(모든 기기)를 바꿔요. 부스 + 도서관을 같이 하는 날엔 🎪 행사용 그대로 두고 아래 📚 도서관 번호만 넣어요.</p>
      {on === false &&
        LIB_ROOMS.map((room) => (
          <ClassRangeBox key={room} room={room} range={ranges[room]} onSaved={(r) => setRanges((prev) => ({ ...prev, [room]: r }))} />
        ))}
    </div>
  );
}

/**
 * 📍 이 기기는 어디? + 🦖🐞 여기서 만들 것 (12/13 Jin "지금 이 화면이 어딘지 물어보는 걸 제일 위로 · 그 밑에 공룡/곤충을 고르면 그 행사장에서는 그걸로 통일")
 * 장소 = 기기 localStorage(`g7bb-room`, 다같이 보기·토너먼트 큰 화면도 이걸 씀). 주제 = 그 장소 줄(T-ROOM / T-ROOM-1 / T-ROOM-2)의 survey.createTheme.
 * 아이 쪽: 번호가 그 도서관 반 번호 안이면 그 도서관 주제, 아니면 🎪 행사장 주제 (`fetchCreateTheme`).
 */
function LocationPanel() {
  const [room, setRoom] = useState<RoomKey | null>(null);
  const [themes, setThemes] = useState<Record<RoomKey, 'insect' | 'dino' | null> | null>(null);
  const [ranges, setRanges] = useState<Record<RoomKey, ClassRange | null>>({ '': null, '1': null, '2': null });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRoom(deviceRoom());
    void fetchRoomSettings().then((r) => {
      setThemes(r.themes);
      setRanges(r.ranges);
    });
  }, []);
  if (room === null) return null;
  const opts: RoomKey[] = ['', '1', '2'];
  const label = (r: RoomKey) => (r ? ROOM_LABEL[r] : '🎪 행사장');
  const cur = themes ? themeForRoom(room, themes) : null;
  async function pickTheme(t: 'insect' | 'dino') {
    if (room === null || !themes || t === cur) return;
    setBusy(true);
    try {
      await setCreateTheme(t, room);
      setThemes({ ...themes, [room]: t });
    } catch {
      window.alert('바꾸지 못했어요. 인터넷을 확인하고 다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-item rounded-2xl px-4 py-3 border-2 border-violet-400/70 bg-violet-500/10" style={{ wordBreak: 'keep-all' }}>
      <p className="admin-title text-lg font-black">📍 지금 이 기기는 어디야?</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {opts.map((o) => (
          <button
            key={o || 'event'}
            onClick={() => {
              setDeviceRoom(o);
              setRoom(o);
            }}
            className={`rounded-lg px-2 py-2.5 font-black text-sm border-2 ${room === o ? 'bg-violet-400 text-slate-900 border-violet-200' : 'bg-slate-900 text-slate-200 border-slate-700'}`}
          >
            {label(o)}
            {room === o && ' ✓'}
          </button>
        ))}
      </div>
      <p className="admin-desc mt-1 text-xs text-slate-400">다같이 보기 · 토너먼트 큰 화면도 여기 고른 곳 아이들만 보여줘. (배틀 태블릿은 안 골라도 돼)</p>
      {room && !ranges[room] && (
        <p className="admin-desc mt-1 text-xs font-bold text-amber-300">⚠️ {label(room)} 반 번호가 아직 비어 있어 — 아래 🎛️ 게임 모드 칸에서 번호를 넣어줘야 아이들이 이 도서관으로 들어와.</p>
      )}
      <p className="admin-title mt-3 text-base font-black">🦖🐞 {label(room)}에서 {room ? '만들 것' : '처음에 보여줄 것'}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(['dino', 'insect'] as const).map((t) => (
          <button
            key={t}
            onClick={() => void pickTheme(t)}
            disabled={busy || !themes}
            className={`rounded-lg px-2 py-2.5 font-black text-lg border-2 disabled:opacity-60 ${
              cur === t ? (t === 'dino' ? 'bg-lime-400 text-slate-900 border-lime-200' : 'bg-amber-400 text-slate-900 border-amber-200') : 'bg-slate-900 text-slate-200 border-slate-700'
            }`}
          >
            {t === 'dino' ? '🦖 공룡' : '🐞 곤충'}
            {cur === t && ' ✓'}
          </button>
        ))}
      </div>
      <p className="admin-desc mt-1 text-xs text-slate-400">
        {room
          ? `${label(room)} 반 번호 아이들은 만들기 화면이 이걸로 고정돼 (🦖/🐞 고르기 버튼 없음).`
          : '부스 아이들은 이걸로 시작하고, 만들기 화면 위 🦖/🐞 버튼으로 직접 바꿀 수 있어.'}{' '}
        아이 기기는 새로고침하면 바뀌어.
      </p>
    </div>
  );
}

/**
 * 📚 도서관 반 번호 (12/11 Jin "토요일 행사 + 도서관, 일요일 행사 + 도서관 + 도서관"):
 * 행사용은 그대로 두고, 이 번호 범위의 종이로 들어온 아이만 체험용(토너먼트). 다같이 보기·토너먼트 표도 이 번호들만.
 * 저장 = T-ROOM survey.classRange (lib/tournament.ts).
 */
function ClassRangeBox({ room, range, onSaved }: { room: RoomKey; range: ClassRange | null; onSaved: (r: ClassRange | null) => void }) {
  const [from, setFrom] = useState(range ? String(range.from) : '');
  const [to, setTo] = useState(range ? String(range.to) : '');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setFrom(range ? String(range.from) : '');
    setTo(range ? String(range.to) : '');
  }, [range]);
  async function save(next: { from: number; to: number } | null) {
    setBusy(true);
    try {
      await setClassRange(next, room);
      onSaved(next);
    } catch {
      window.alert('저장하지 못했어요. 인터넷을 확인하고 다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    const a = Number(from.replace(/\D/g, ''));
    const b = Number(to.replace(/\D/g, ''));
    if (!a || !b || a > b || b > 999) {
      window.alert('번호를 확인해 주세요. 예: 301 ~ 320');
      return;
    }
    void save({ from: a, to: b });
  }
  const pad = (n: number) => String(n).padStart(3, '0');
  return (
    <div className="mt-3 rounded-xl border-2 border-sky-500/60 bg-sky-500/10 px-3 py-3">
      <p className="text-base font-black">
        {ROOM_LABEL[room]} 반 번호 {range && <span className="text-sky-300">✓ {pad(range.from)} ~ {pad(range.to)}번</span>}
      </p>
      <p className="admin-desc mt-1 text-xs text-slate-300">
        이 번호 종이로 들어온 아이만 🏫 체험용(곤충 한 번 · 토너먼트). 부스 아이는 행사용 그대로.
        {room === '2' && ' 다음 반이 오면 번호만 바꾸고 토너먼트를 새로 섞어요.'}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="처음" className="w-[4.5rem] rounded-lg bg-slate-900 border border-slate-600 px-2 py-2 text-center text-lg font-black" />
        <span className="font-black">~</span>
        <input inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} placeholder="끝" className="w-[4.5rem] rounded-lg bg-slate-900 border border-slate-600 px-2 py-2 text-center text-lg font-black" />
        <button onClick={submit} disabled={busy} className="rounded-lg bg-sky-400 text-slate-900 font-black px-3 py-2 disabled:opacity-60">저장</button>
        {range && (
          <button onClick={() => window.confirm(`${ROOM_LABEL[room]} 반 번호를 지울까요? (그 번호 아이들은 행사용으로)`) && void save(null)} disabled={busy} className="rounded-lg bg-slate-700 font-bold px-3 py-2 disabled:opacity-60">
            지우기
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 🛝 로라바운스 천호점 (12/24 Jin "키즈카페에서 카드뽑기 · 매일 · 랭킹판 새로 · 게임 시간은 원래대로") — lib/venue.ts
 * 이 번호 범위 종이로 들어온 아이 = 로라바운스끼리 랭킹·배틀 · 배틀 연출은 줄이기 전 속도 · 카드에 '로라바운스 천호점'.
 */
function VenuePanel() {
  const [range, setRange] = useState<TicketRange | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadVenueRanges().then((r) => {
      setRange(r.lora);
      setFrom(r.lora ? String(r.lora.from) : '');
      setTo(r.lora ? String(r.lora.to) : '');
    });
  }, []);
  async function save(next: TicketRange | null) {
    setBusy(true);
    try {
      const cur = await loadVenueRanges();
      await saveVenueRanges({ ...cur, lora: next });
      await loadVenueRanges(); // 이 기기 기억도 새로
      setRange(next);
    } catch {
      window.alert('저장하지 못했어요. 인터넷을 확인하고 다시 눌러주세요.');
    } finally {
      setBusy(false);
    }
  }
  function submit() {
    const a = Number(from.replace(/\D/g, ''));
    const b = Number(to.replace(/\D/g, ''));
    if (!a || !b || a > b || b > 999) {
      window.alert('번호를 확인해 주세요. 예: 601 ~ 800');
      return;
    }
    if (b >= 900 || (a <= 500 && b >= 450)) {
      if (!window.confirm('900번대(테스트)나 450~500번(직원 번호)이 들어 있어요. 그래도 저장할까요?')) return;
    }
    void save({ from: a, to: b });
  }
  const pad = (n: number) => String(n).padStart(3, '0');
  return (
    <div className="admin-item rounded-2xl px-4 py-3 border-2 border-pink-400/70 bg-pink-500/10" style={{ wordBreak: 'keep-all' }}>
      <p className="admin-title text-lg font-black">
        {LORA.emoji} {LORA.name} {range && <span className="text-pink-300">✓ {pad(range.from)} ~ {pad(range.to)}번</span>}
      </p>
      <p className="admin-desc mt-1 text-xs text-slate-300">
        이 번호 종이 아이들은 <b>로라바운스끼리</b> 랭킹·배틀 (일산 순위엔 안 나와) · 배틀은 원래 속도 · 카드에 &lsquo;{LORA.name}&rsquo;. ⚠️ 다른 행사에서 쓴 적 없는 번호로!
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="처음" className="w-[4.5rem] rounded-lg bg-slate-900 border border-slate-600 px-2 py-2 text-center text-lg font-black" />
        <span className="font-black">~</span>
        <input inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} placeholder="끝" className="w-[4.5rem] rounded-lg bg-slate-900 border border-slate-600 px-2 py-2 text-center text-lg font-black" />
        <button onClick={submit} disabled={busy} className="rounded-lg bg-pink-400 text-slate-900 font-black px-3 py-2 disabled:opacity-60">저장</button>
        {range && (
          <button onClick={() => window.confirm('로라바운스 번호를 지울까요? (그 번호 아이들은 일산 행사 쪽으로 섞여요)') && void save(null)} disabled={busy} className="rounded-lg bg-slate-700 font-bold px-3 py-2 disabled:opacity-60">
            지우기
          </button>
        )}
      </div>
      <p className="admin-title mt-3 text-base font-black">📺 이 기기 순위판·카드 인쇄는 어디 거?</p>
      <div className="mt-2">
        <VenuePicker compact />
      </div>
      <p className="admin-desc mt-1 text-xs text-slate-400">로라바운스로 해두면 이 기기의 📺 실시간 랭킹·홍보 영상·🔔 새 카드 바로 인쇄가 로라바운스 아이들만 보여줘.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href="/live?venue=lora" className="rounded-lg bg-slate-900 border-2 border-pink-400/60 px-2 py-2 text-center font-black text-sm">📺 로라바운스 순위판</Link>
        <Link href="/admin/ranking?venue=lora" className="rounded-lg bg-slate-900 border-2 border-pink-400/60 px-2 py-2 text-center font-black text-sm">📋 로라바운스 전체 순위</Link>
      </div>
    </div>
  );
}

/**
 * 🔒 이 기기 순위 제한 (12/27 Jin, 일산) — 한 아이가 이 기기로 카드를 여러 장 만들어 순위를 줄 세우려 할 때.
 * 켜면 이 기기에서 그 뒤에 만든 곤충은 순위에서 묶음당 센 순으로 최대 RANK_LIMIT_MAX(4)장만 센다. 다른 아이 기록·이미 만든 카드는 그대로 (lib/rank-limit.ts).
 */
function RankLimitSwitch() {
  const [group, setGroup] = useState<string | null | undefined>(undefined);
  useEffect(() => setGroup(deviceRankGroup()), []);
  if (group === undefined) return null;
  const on = !!group;
  return (
    <button
      onClick={() => {
        if (!on && !window.confirm(`이 기기에서 지금부터 만드는 카드는 순위에 센 순으로 ${RANK_LIMIT_MAX}장까지만 올라가요. 켤까요?`)) return;
        setGroup(setDeviceRankLimit(!on));
      }}
      className={`admin-item rounded-2xl px-5 py-4 text-left border-2 ${on ? 'bg-rose-500/15 border-rose-400' : 'bg-slate-800 border-slate-600'}`}
    >
      <span className="admin-title block text-lg font-black">{on ? '🔒 이 기기 순위 제한 켜짐 ✅' : '🔒 이 기기 순위 제한'}</span>
      <span className="admin-desc block text-sm text-slate-300">
        {on
          ? `이 기기에서 만드는 카드는 순위에 센 순으로 ${RANK_LIMIT_MAX}장까지만 올라가요. 누르면 꺼져요 (이미 만든 건 계속 ${RANK_LIMIT_MAX}장까지). 묶음 이름 ${group}`
          : `한 아이가 이 기기로 카드를 여러 장 만들 때 누르기 → 지금부터 만드는 카드는 순위에 ${RANK_LIMIT_MAX}장까지만 올라가요. 다른 아이 기록은 그대로.`}
        {!RANK_LIMIT_ON && <span className="block text-amber-300">⚠️ 지금은 전체 스위치가 꺼져 있어 순위에 반영 안 돼요.</span>}
      </span>
    </button>
  );
}

/** 📟 이 기기 = 부스 태블릿 (12/5 Jin) — 켜면 QR 을 찍어도 랭킹 대신 게임으로 (lib/booth-device.ts) */
function BoothDeviceSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => setOn(isBoothDevice()), []);
  if (on === null) return null;
  return (
    <button
      onClick={() => {
        setBoothDevice(!on);
        setOn(isBoothDevice());
      }}
      className={`admin-item rounded-2xl px-5 py-4 text-left border-2 ${on ? 'bg-emerald-500/15 border-emerald-400' : 'bg-slate-800 border-slate-600'}`}
    >
      <span className="admin-title block text-lg font-black">{on ? '📟 이 기기 = 부스 태블릿 ✅' : '📟 이 기기를 부스 태블릿으로'}</span>
      <span className="admin-desc block text-sm text-slate-300">
        {on
          ? 'QR 을 찍으면 랭킹 대신 바로 게임으로 (게임 더 하기). 누르면 꺼져요.'
          : '부스 태블릿에서 한 번 누르기 → QR 을 찍으면 게임으로. 안 누른 기기(아이 핸드폰)는 게임을 다 한 아이에게 랭킹이 떠요.'}
      </span>
    </button>
  );
}

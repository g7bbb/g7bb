'use client';

import { THEME, creatureOf, type Theme } from '@/lib/theme';
import { isArenaDevice } from '@/lib/arena';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { hasBadWord, BAD_WORD_MESSAGE } from '@/lib/bad-words';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { findPlayerByTicket, rememberInsectName, rememberPlayer } from '@/lib/session';
import { playSound, unlockAudio } from '@/lib/sfx';
import { Player } from '@/lib/types';
import { displayTicket, normalizeTicket, skipsPin } from '@/lib/ticket';
import { rememberTicketPin, verifyTicketPin } from '@/lib/ticket-pin-client';
import { logToSheet } from '@/lib/sheet-log';
import { GAME_TITLE } from '@/lib/brand';
import { BrandLogo, BrandMark } from '@/app/brand-logo';
import Returning from './returning';
import { loadTournament, pinRoomForTicket } from '@/lib/tournament';
import QrScanner from './qr-scanner';
import { adoptFriendLinks, isPending } from '@/lib/game-state';
import QuizPopup from '@/app/quiz/quiz-popup';
import { QUIZ_EASY, pickQuiz, type QuizQuestion } from '@/lib/quiz/insect';
import type { QuizLogEntry } from '@/lib/quiz/record';
import { tierForPlayer } from '@/lib/tiers';
import { ModeSelect, ModeToggle, KidSteps } from '@/app/mode-select';
import { randomKidName, type PlayMode } from '@/lib/play-mode';
import { shouldShowFinal } from '@/lib/final-ranking';
import { gameClosedHere } from '@/lib/game-closed';
import { isBoothDevice } from '@/lib/booth-device';
import { fetchCreateTheme, fetchExperienceMode, fetchRoomTheme } from '@/lib/experience';
import {
  COLLECTING_OPTIONS,
  COLLECTING_QUESTION,
  COLLECTING_QUESTION_SHORT,
  COLLECTING_NOTE,
  favoritesFor,
  OTHER_INSECT_KEY,
  prizesFor,
  favoriteTitleFor,
  prizeLabel,
} from '@/lib/survey';

// 부스에서 아이가 가장 먼저 만나는 화면입니다.
// 종이의 QR을 찍고 오면 번호가 자동으로 채워지고, 탭 몇 번이면 시작됩니다.
function StartInner() {
  const router = useRouter();
  const params = useSearchParams();

  const [ticket, setTicket] = useState('');
  const [nickname, setNickname] = useState('');
  // 곤충 이름은 안 지어도 됩니다. 비우면 곤충 만들기 화면에서 아이 이름을 씁니다.
  const [insectName, setInsectName] = useState('');
  const [favorite, setFavorite] = useState('');
  const [favoriteOther, setFavoriteOther] = useState('');
  const [prize, setPrize] = useState('');
  const [collecting, setCollecting] = useState('');

  const [fromQr, setFromQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // QR 번호가 이미 등록된 아이면, 설문을 다시 받지 않고 바로 이어서 하게 합니다.
  const [returning, setReturning] = useState<Player | null>(null);
  // 🧠 시작 퀴즈 (12/4 Jin) — 처음 온 아이는 이름 쓰기 전에, 다시 온 아이는 아직 안 풀었으면 다시 온 화면 전에
  // 🧠 시작 퀴즈 (12/4 Jin: 이름·설문을 다 하면 한 문제 → 곤충 만들기). 답은 처음 저장할 때 survey.quiz.log 에 같이 넣는다.
  const [quiz, setQuiz] = useState<QuizLogEntry | null>(null);
  const [quizQ, setQuizQ] = useState<QuizQuestion | null>(null);
  // 🏫 체험용(교실·도서관 반 번호)이면 퀴즈 상이 레벨 대신 공격력·수비력 +1 (12/13 Jin)
  const [quizBoost, setQuizBoost] = useState(false);
  // 📍 이 아이 장소의 주제 (12/13 Jin "체험장이 곤충이면 첫 화면 '좋아하는 공룡은?' 도 싹 곤충으로") — 번호가 든 도서관, 아니면 행사장
  const [startTheme, setStartTheme] = useState<Theme>(THEME);
  const CREATURE = creatureOf(startTheme);
  const IS_DINO = startTheme === 'dino';
  const FAVORITE_INSECTS = favoritesFor(startTheme);
  const FAVORITE_TITLE = favoriteTitleFor(startTheme);
  const PRIZES = prizesFor(startTheme);
  const themeCode = normalizeTicket(ticket);
  useEffect(() => {
    let alive = true;
    void (themeCode ? fetchCreateTheme(themeCode) : fetchRoomTheme()).then((t) => {
      if (alive && t) setStartTheme(t);
    });
    return () => {
      alive = false;
    };
  }, [themeCode]);
  // 주제가 바뀌면 다른 주제의 답은 비운다 (공룡 목록에서 고른 '티라노' 가 곤충 질문에 남지 않게)
  useEffect(() => {
    setFavorite((f) => (f && f !== OTHER_INSECT_KEY && !favoritesFor(startTheme).includes(f) ? '' : f));
    setPrize((pz) => (pz && !prizesFor(startTheme).some((o) => o.key === pz) ? '' : pz));
  }, [startTheme]);
  // ⚔️ (체험용) 토너먼트 중이고 이 아이가 선수면 QR 로 들어오자마자 대결장(/duel)으로 (11/25 Jin)
  const [duelCheck, setDuelCheck] = useState<'checking' | 'no'>('checking');
  useEffect(() => {
    if (!returning) return;
    let alive = true;
    setDuelCheck('checking');
    // 📚 두 도서관이 동시에 하면 대진표가 둘 → 이 아이 번호가 든 도서관 대진표를 본다 (12/11)
    void pinRoomForTicket(returning.ticket_code)
      .then((room) => loadTournament(room))
      .then((tt) => {
        if (!alive) return;
        // 배틀 태블릿(/arena 로 켠 기기)에서만 — 아이 폰은 대결장으로 안 보낸다 (11/25 Jin)
        // (토너먼트 선수가 아니면 — 늦게 온 친구 — 그대로 곤충 만들기)
        if (isArenaDevice() && tt && tt.status === 'running' && tt.entrants.some((e) => e.pid === returning.id)) {
          rememberPlayer(returning.id);
          router.replace('/duel');
        } else setDuelCheck('no');
      })
      .catch(() => alive && setDuelCheck('no'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returning?.id]);
  // 직원이 금액을 먼저 올려둔 번호 (이름 없는 자리). 처음 온 아이처럼 이름·설문을 받되, 그 자리에 채웁니다.
  const [prepaid, setPrepaid] = useState<Player | null>(null);
  const [checking, setChecking] = useState(false);
  // 🔐 비밀번호 4자리 (10/2 Jin: 번호만 쳐서 남의 캐릭터로 들어오면 안 된다). 종이 QR 에는 들어 있다(&k=).
  const [pin, setPin] = useState('');
  const [pinOk, setPinOk] = useState(false);
  const [pinError, setPinError] = useState('');
  // QR 이 안 찍힐 때만 번호·비밀번호 칸을 연다 (직원이 도와줄 때)
  // 첫 화면의 "QR이 안 찍혀요" 버튼은 `/start?manual=1` 로 와서 칸이 바로 열린다 (11/20 설명 줄이기)
  const [manual, setManual] = useState(() => params.get('manual') === '1');
  // 📷 앱 안에서 QR 찍기 (qr-scanner.tsx)
  const [scanning, setScanning] = useState(false);

  // 🐣🦖 어린이모드 / 보통모드 (12/31 Jin) — 처음 온 아이에게 먼저 묻는다. 📚 교실(체험용)은 묻지 않고 보통모드.
  const [mode, setMode] = useState<PlayMode | null>(null);
  const [modeAsk, setModeAsk] = useState<boolean | null>(null); // null = 교실인지 확인 중
  useEffect(() => {
    if (!pinOk || !themeCode) return;
    let alive = true;
    fetchExperienceMode(themeCode)
      .then((exp) => alive && setModeAsk(!exp))
      .catch(() => alive && setModeAsk(true));
    return () => {
      alive = false;
    };
  }, [pinOk, themeCode]);
  const kid = mode === 'kid';
  function pickMode(m: PlayMode) {
    setMode(m);
    setError('');
    if (m === 'kid' && !nickname.trim()) setNickname(randomKidName());
  }

  // 📝 임시 저장 (lib/draft.ts, 10/3 밤 Jin "중간에 꺼지면 다 날아가") — 번호·비밀번호가 맞은 뒤부터 이 번호 이름으로
  const draftKey = pinOk ? `start:${normalizeTicket(ticket) ?? ''}` : '';
  const [draftLoaded, setDraftLoaded] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  useEffect(() => {
    if (!draftKey || draftLoaded === draftKey) return;
    const d = readDraft<Record<string, string>>(draftKey);
    if (d) {
      if (d.nickname) setNickname(d.nickname);
      if (d.favorite) setFavorite(d.favorite);
      if (d.favoriteOther) setFavoriteOther(d.favoriteOther);
      if (d.prize) setPrize(d.prize);
      if (d.collecting) setCollecting(d.collecting);
      if (d.mode === 'kid' || d.mode === 'normal') setMode(d.mode);
      if (Object.values(d).some(Boolean)) setDraftRestored(true);
    }
    setDraftLoaded(draftKey);
  }, [draftKey, draftLoaded]);
  useEffect(() => {
    if (!draftKey || draftLoaded !== draftKey) return;
    saveDraft(draftKey, { nickname, insectName, favorite, favoriteOther, prize, collecting, mode: mode ?? '' });
  }, [draftKey, draftLoaded, nickname, insectName, favorite, favoriteOther, prize, collecting, mode]);

  /** 번호+비밀번호가 맞은 뒤에만: 이미 온 아이인지 · 직원이 금액을 올려둔 자리인지 본다 */
  function lookup(code: string) {
    setChecking(true);
    return findPlayerByTicket(code)
      .then((found) => {
        if (!found) return;
        if (isPending(found)) setPrepaid(found);
        else setReturning(found);
      })
      // 조회에 실패하면 그냥 처음 온 아이로 봅니다. 체험이 막히면 안 됩니다.
      .catch(() => {})
      .finally(() => setChecking(false));
  }

  // 🔓 비밀번호 없이 들어가는 번호(951 등, lib/ticket.ts NO_PIN_TICKETS) — 번호만 맞으면 바로 들어간다
  useEffect(() => {
    if (pinOk) return;
    const code = normalizeTicket(ticket);
    if (!code || !skipsPin(code)) return;
    setPinError('');
    setPinOk(true);
    void lookup(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket, pinOk]);

  // 손으로 칠 때: 번호와 비밀번호 4자리가 다 들어오면 바로 확인한다
  useEffect(() => {
    if (pinOk || pin.length !== 4) return;
    const code = normalizeTicket(ticket);
    if (!code) return;
    let cancelled = false;
    verifyTicketPin(code, pin).then((ok) => {
      if (cancelled) return;
      if (!ok) {
        setPinError('번호나 비밀번호가 안 맞아! 종이 오른쪽 위를 다시 봐줘.');
        return;
      }
      setPinError('');
      setPinOk(true);
      rememberTicketPin(code, pin);
      void lookup(code);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket, pin, pinOk]);

  // QR 주소(/start?t=A-014)로 들어오면 번호를 미리 채워 손으로 칠 일을 없앱니다.
  //
  // ⚠️ **이미 등록된 번호면 설문을 다시 받지 않습니다 (2026-09-29).**
  // 참가비를 또 내고 두 번째 곤충을 만들러 온 아이는 카드에 박힌 QR 을 찍고 옵니다.
  // 그때 이름과 설문 4개를 처음부터 다시 채우게 하면 헛수고이고 부스 줄이 막힙니다.
  useEffect(() => {
    const fromUrl = params.get('t');
    if (!fromUrl) return;
    const normalized = normalizeTicket(fromUrl);
    if (!normalized) return;

    setTicket(normalized);
    setFromQr(true);

    // 종이 QR 에는 비밀번호가 들어 있다(&k=). 없거나(옛 QR) 틀리면 비밀번호 칸을 띄운다.
    // 🔓 비밀번호 없는 번호(951 등)는 위 effect 가 바로 들여보낸다.
    if (skipsPin(normalized)) return;
    const k = (params.get('k') ?? '').replace(/\D/g, '');
    if (!k) return;
    setPin(k);
    let cancelled = false;
    setChecking(true);
    verifyTicketPin(normalized, k).then((ok) => {
      if (cancelled) return;
      setChecking(false);
      if (!ok) {
        setPin('');
        setPinError('QR 비밀번호가 안 맞아. 종이 오른쪽 위 비밀번호 4자리를 쳐줘!');
        return;
      }
      setPinOk(true);
      rememberTicketPin(normalized, k);
      void lookup(normalized);
    });

    return () => {
      cancelled = true;
    };
  }, [params]);

/**
 * 저장이 실패했을 때 화면에 띄울 문구를 고릅니다 (2026-09-29).
 *
 * **왜 필요한가**: 서버에 연결 자체가 안 되면 Supabase 라이브러리가
 * `TypeError: Failed to fetch` 라는 영어 문구를 그대로 돌려준다. 부스에서 이 화면을 보는 건
 * 개발자가 아니라 아이와 진행 요원이라, 저 문구로는 "인터넷이 끊겼구나"를 알 수가 없다.
 * 실제로 Jin 이 이 문구를 보고 원인을 몰라 막혔다.
 *
 * 연결 자체가 안 된 경우만 따로 안내하고, 그 외 서버가 돌려준 진짜 오류 문구는 그대로 보여준다
 * (컬럼이 없다거나 하는 건 원문이 있어야 고칠 수 있다).
 */
function friendlyError(message?: string): string {
  if (!message) return '저장이 안 됐어. 한 번 더 눌러줘!';

  // 브라우저마다 문구가 다르다: 크롬 "Failed to fetch", 사파리 "Load failed", 파이어폭스 "NetworkError".
  const looksOffline = /failed to fetch|load failed|networkerror|network request failed/i.test(
    message
  );
  if (looksOffline) {
    return (
      '서버에 연결이 안 됐어. 와이파이나 데이터가 켜져 있는지 보고 다시 눌러줘! ' +
      '계속 안 되면 진행 선생님한테 알려줘. (서버 연결 실패)'
    );
  }

  return message;
}

  async function handleSubmit(answered?: QuizLogEntry) {
    unlockAudio(['next']); // 누른 순간에 소리를 깨워둡니다 (폰 정책)
    const code = normalizeTicket(ticket);
    if (!code) {
      setError('번호를 다시 확인해줘! 종이 위쪽에 적힌 번호 숫자만 써도 돼 (예: 14)');
      return;
    }
    if (!pinOk) {
      setError('종이 오른쪽 위에 있는 비밀번호 4자리를 쳐줘!');
      return;
    }
    if (!nickname.trim()) {
      setError('배틀에서 쓸 이름을 적어줘!');
      return;
    }
    if (hasBadWord(nickname) || hasBadWord(insectName)) {
      setError(BAD_WORD_MESSAGE);
      return;
    }

    const favoriteAnswer = favorite === OTHER_INSECT_KEY ? favoriteOther.trim() : favorite;
    if (!kid && (SHOW_FAVORITE_PRIZE ? !favoriteAnswer || !prize || !collecting : !collecting)) {
      setError(SHOW_FAVORITE_PRIZE ? '질문 3개에 모두 답해줘!' : '채집 질문에 답해줘!');
      return;
    }

    // 🧠 시작 퀴즈 한 문제를 먼저 (다 맞혀야 하는 건 아님 — 풀면 바로 이어서 저장)
    // 🐣 어린이모드는 퀴즈 없음 — 그 몫은 곤충을 만들 때 레벨로 (lib/play-mode.ts KID_START_LEVELS)
    const startQuiz = kid ? null : answered ?? quiz;
    if (!startQuiz && !kid) {
      setError('');
      setQuizBoost(await fetchExperienceMode(code).catch(() => false));
      setQuizQ(pickQuiz(QUIZ_EASY, []));
      return;
    }

    setError('');
    setSaving(true);

    // 곤충은 다음 화면에서 만들어지므로 이름만 들고 갑니다.
    rememberInsectName(insectName.trim());

    // 같은 번호로 다시 들어온 경우에는 새로 만들지 않고 원래 곤충으로 이어집니다.
    // 손으로 번호를 쳐서 들어와도 QR 로 온 것과 똑같이 "다시 온 아이" 화면으로 보냅니다.
    // (바로 곤충 만들기로 보내면 게임 횟수·30분 규칙을 건너뛰게 됩니다)
    const existing = await findPlayerByTicket(code);
    if (existing && !isPending(existing)) {
      setSaving(false);
      setReturning(existing);
      return;
    }

    const survey = {
      ...(SHOW_FAVORITE_PRIZE ? { favoriteInsect: favoriteAnswer } : {}),
      ...(collecting ? { wantsCollecting: collecting } : {}),
      playMode: mode ?? 'normal',
      // 맞췄으면 곤충을 만들 때 레벨 +1 (leveled: false → /upload 가 올려줌)
      ...(startQuiz ? { quiz: { log: [{ ...startQuiz, leveled: startQuiz.correct ? false : undefined }] } } : {}),
    };

    // 직원이 금액을 먼저 올려둔 번호면 새로 만들지 않고 **그 자리를 채웁니다** (금액 기록을 지키려고).
    // 새로 만들다가 "이미 있는 번호" 오류가 나도(직원이 같은 순간에 올린 경우) 그 자리를 채웁니다.
    async function fillPending(row: Player) {
      return supabase
        .from('players')
        .update({
          display_name: nickname.trim(),
          prize_choice: prize || null,
          survey: { ...((row.survey as any) ?? {}), ...survey },
        })
        .eq('id', row.id)
        .select()
        .single();
    }

    let { data, error: insertError } = existing
      ? await fillPending(existing)
      : await supabase
          .from('players')
          .insert({
            ticket_code: code,
            display_name: nickname.trim(),
            prize_choice: prize || null,
            survey,
          })
          .select()
          .single();

    if (insertError && /duplicate|23505|unique/i.test(`${insertError.code} ${insertError.message}`)) {
      const again = await findPlayerByTicket(code);
      if (again && isPending(again)) ({ data, error: insertError } = await fillPending(again));
    }

    if (insertError || !data) {
      setSaving(false);
      setError(friendlyError(insertError?.message));
      return;
    }

    rememberPlayer(data.id);
    // 👫 나를 먼저 친구로 적어둔 형제·친구가 있으면 나도 버프 (기다리지 않음)
    void adoptFriendLinks(data as Player);

    // 구글 시트 기록은 실패해도 체험을 막지 않도록 결과를 기다리지 않습니다.
    logToSheet({
      번호: code,
      이름: nickname.trim(),
      받고싶은선물: prize ? prizeLabel(prize) : '',
      좋아하는곤충: favoriteAnswer,
      같이채집: collecting,
      곤충이름: insectName.trim(),
      참여시각: new Date().toLocaleString('ko-KR'),
    });

    if (draftKey) clearDraft(draftKey); // 📝 다 냈으니 임시 저장도 지운다
    playSound('next'); // 설정을 마치고 다음 장으로 (Jin 효과음)
    router.push('/upload');
  }

  // ── 다시 온 아이 ─────────────────────────────────────────
  // 카드·종이의 QR 을 찍고 온 경우입니다. 이름도 설문도 이미 받아뒀으니 다시 묻지 않습니다.
  // 새 곤충 / 레벨업 / 30분 대기는 returning.tsx 가 맡습니다 (2026-10-01).
  if (returning && duelCheck !== 'no') {
    // ⚔️ 토너먼트 확인 중 (잠깐) — 선수면 바로 대결장으로
    if (duelCheck === 'checking') return <main className="min-h-screen flex items-center justify-center text-slate-400">불러오는 중…</main>;
  }
  if (returning) {
    return <Returning player={returning} onNotMe={() => setReturning(null)} />;
  }
  // 🧠 처음 온 아이: 이름·설문을 다 쓰고 "시작" 을 누르면 시작 퀴즈 한 문제 → 저장 → 곤충 만들기
  if (quizQ && !quiz) {
    return (
      <QuizPopup
        question={quizQ}
        stage="start"
        intro
        reward={quizBoost ? 'boost' : 'level'}
        onDone={(entry) => {
          setQuiz(entry);
          setQuizQ(null);
          void handleSubmit(entry);
        }}
      />
    );
  }

  // 🐣🦖 종이 확인 → 모드 고르기 → (어린이: 이름만 / 보통: 지금 화면 그대로)
  if (pinOk && !checking && modeAsk === null) {
    return <main className="min-h-screen flex items-center justify-center text-slate-400">잠깐만...</main>;
  }
  if (pinOk && !checking && modeAsk && !mode) {
    return <ModeSelect hello={`✓ ${displayTicket(normalizeTicket(ticket))}번 친구, 어서 와!`} onPick={pickMode} />;
  }
  if (pinOk && !checking && kid) {
    return (
      <main className="max-w-md mx-auto min-h-[100dvh] px-5 py-6 flex flex-col gap-5" style={{ wordBreak: 'keep-all' }}>
        <div className="flex justify-end">
          <ModeToggle mode="kid" onChange={pickMode} />
        </div>
        <KidSteps step={1} />
        <h1 className="card-font-title text-center text-3xl">이름을 골라줘!</h1>
        <input
          aria-label="내 이름"
          className="w-full rounded-3xl bg-white text-slate-900 text-center text-4xl font-black py-9 px-3"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <button type="button" onClick={() => setNickname(randomKidName(nickname))} className="rounded-2xl bg-emerald-400 text-emerald-950 text-2xl font-black py-5">
          🎲 다른 이름으로
        </button>
        <p className="text-center font-bold text-slate-300">
          이름이 저절로 나와!
          <br />
          직접 쓰고 싶으면 하얀 칸을 눌러줘
        </p>
        {error && <p className="text-red-400 text-center">{error}</p>}
        <div className="flex-1" />
        <button type="button" onClick={() => void handleSubmit()} disabled={saving} className="rounded-2xl bg-amber-300 text-amber-950 font-black text-2xl py-5 disabled:opacity-50">
          {saving ? '준비하는 중...' : '다음 →'}
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto min-h-screen px-6 py-8 flex flex-col gap-7">
      {mode && (
        <div className="-mb-4 flex justify-end">
          <ModeToggle mode={mode} onChange={pickMode} />
        </div>
      )}
      {scanning && <QrScanner onClose={() => setScanning(false)} />}
      {draftRestored && (
        <p className="rounded-2xl bg-emerald-500 text-slate-900 font-black px-4 py-3 text-center animate-pop" style={{ wordBreak: 'keep-all' }}>
          📝 아까 쓰던 거 불러왔어! 이어서 하면 돼
        </p>
      )}
      {checking && (
        <p className="text-center text-xs text-slate-500">번호를 확인하는 중...</p>
      )}
      <header className="text-center">
        <BrandLogo size={120} />
        <h1 className="mt-3 text-2xl font-bold">{GAME_TITLE}</h1>
        <p className="mt-2 text-sm text-slate-400">{pinOk ? (SHOW_FAVORITE_PRIZE ? '질문 3개만 답하면 바로 시작해!' : '질문 하나만 답하면 바로 시작해!') : '그림을 다 그렸으면 시작!'}</p>
      </header>

      {/* 🎫 들어오는 길 (2026-10-02 Jin): **그림 먼저 → 종이 QR 찍기 → 능력 고르기 → 그림 촬영.**
          종이는 참가비를 낸 아이에게만 주므로 QR 이 곧 입장권이다. 번호를 손으로 칠 일은 없게 하고,
          QR 이 안 찍힐 때만 직원이 "번호 + 비밀번호" 로 넣어준다 (접어둠). */}
      <section className="flex flex-col gap-2">
        {pinOk ? (
          <p className="bg-emerald-500/15 border border-emerald-400/50 rounded-2xl py-3 text-center text-lg font-black text-emerald-300">
            ✓ {displayTicket(normalizeTicket(ticket))}번 종이 확인!
          </p>
        ) : !fromQr && !manual ? (
          <div className="bg-slate-800 rounded-2xl p-5 text-center flex flex-col gap-3" style={{ wordBreak: 'keep-all' }}>
            <p className="text-5xl">📷</p>
            <p className="text-xl font-black">종이 오른쪽 위 QR을 찍어줘!</p>
            <p className="text-[0.9375rem] text-slate-300 leading-relaxed">
              ① 종이에 {CREATURE}을 다 그렸으면
              <br />② 폰 카메라로 <b className="text-amber-300">종이의 QR</b>을 찍어서 들어와!
            </p>
            <button
              type="button"
              onClick={() => setScanning(true)}
              className="bg-emerald-500 text-slate-900 font-black text-lg py-4 rounded-2xl"
            >
              📷 여기서 바로 QR 찍기
            </button>
            <p className="text-xs text-slate-500">종이는 부스에서 참가 신청을 한 친구만 받을 수 있어.</p>
            <button type="button" onClick={() => setManual(true)} className="text-xs text-slate-500 underline">
              QR이 안 찍혀요 (선생님이 도와줄게)
            </button>
          </div>
        ) : (
          <>
            <label className="text-sm text-slate-400">종이 번호 (숫자만)</label>
            <input
              className="bg-slate-800 rounded-xl px-4 py-3 text-2xl tracking-widest text-center font-bold"
              placeholder="014"
              value={fromQr ? displayTicket(normalizeTicket(ticket)) : ticket}
              readOnly={fromQr}
              onChange={(e) => {
                setTicket(e.target.value);
                // 번호를 바꾸면 비밀번호부터 다시
                setPinOk(false);
                setPrepaid(null);
              }}
              inputMode="numeric"
            />
            <label className="mt-2 text-sm text-slate-400">🔐 비밀번호 4자리 (번호 아래에 적혀 있어)</label>
            <input
              className="bg-slate-800 rounded-xl px-4 py-3 text-2xl tracking-[0.5em] text-center font-bold"
              placeholder="0000"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                setPinError('');
              }}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
            />
            {pinError && <p className="text-sm text-red-400 text-center">{pinError}</p>}
          </>
        )}
        {prepaid && (
          <p className="text-sm font-bold text-amber-300 text-center">
            {tierForPlayer(prepaid).emoji} {tierForPlayer(prepaid).price} {tierForPlayer(prepaid).name} 참가권이 적용됐어!
          </p>
        )}
      </section>

      {pinOk && (
        <>
      <section className="flex flex-col gap-2">
        <label className="text-sm text-slate-400">내 닉네임 (랭킹에 나와!)</label>
        <input
          className="bg-slate-800 rounded-xl px-4 py-3 text-lg"
          placeholder={IS_DINO ? "예: 티라노대장" : "예: 장수풍뎅이왕"}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
      </section>

      {/* ✂️ 곤충 닉네임 칸은 뺐다 (12/4 Jin "내 닉네임만 정하기로"). 곤충 이름은 곤충 만들기 화면에서 (비우면 아이 닉네임). */}

      {SHOW_FAVORITE_PRIZE && (
        <>
      <Question title={FAVORITE_TITLE}>
        <ChoiceGrid
          options={[...FAVORITE_INSECTS, OTHER_INSECT_KEY]}
          selected={favorite}
          onSelect={setFavorite}
        />
        {favorite === OTHER_INSECT_KEY && (
          <input
            className="mt-3 w-full bg-slate-800 rounded-xl px-4 py-3"
            placeholder={`어떤 ${CREATURE}인지 적어줘!`}
            value={favoriteOther}
            onChange={(e) => setFavoriteOther(e.target.value)}
          />
        )}
      </Question>

      <Question title="2. 상품 중에 받고 싶은 건?">
        <div className="flex flex-col gap-2">
          {PRIZES.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setPrize(option.key)}
              className={`text-left px-4 py-3 rounded-xl border text-sm break-keep ${
                prize === option.key
                  ? 'bg-emerald-500 text-slate-900 border-emerald-400 font-bold'
                  : 'bg-slate-800 border-slate-700'
              }`}
            >
              {option.emoji} {option.label}
            </button>
          ))}
        </div>
      </Question>

        </>
      )}

      <Question title={SHOW_FAVORITE_PRIZE ? `3. ${COLLECTING_QUESTION}` : COLLECTING_QUESTION_SHORT}>
        <ChoiceGrid options={COLLECTING_OPTIONS} selected={collecting} onSelect={setCollecting} />
        {/* 링크는 일부러 안 걸었다 — 부스 태블릿에서 누르면 태블릿 카톡에 추가돼서 소용없다. 보호자 폰으로 추가하게 글만. */}
        <p className="mt-3 bg-yellow-300/15 border border-yellow-300/50 text-yellow-200 font-bold text-sm text-center rounded-xl px-3 py-2.5 break-keep">💬 {COLLECTING_NOTE}</p>
      </Question>

      {/* 🏆 12/25 Jin: 질문이 아니라 멋진 안내 한 줄 */}
      <p className="bg-gradient-to-r from-amber-500/25 via-yellow-300/25 to-sky-400/25 border-2 border-amber-300 rounded-2xl px-4 py-4 text-center text-lg font-black text-amber-200" style={{ wordBreak: 'keep-all' }}>
        🏆 오늘 만든 너의 카드로<br />전국대회, 세계대회에 나갈 수 있어!! 🌏
      </p>

      {/* 11/20 Jin: 한 줄로 (전엔 "시즌1에 참여했어 / 꼭 1등이 아니더라도…" 2줄) */}
      <p className="bg-amber-400/10 border border-amber-400/40 rounded-2xl px-4 py-3 text-center text-sm font-bold text-amber-300" style={{ wordBreak: 'keep-all' }}>
        꼭 1등이 아니어도 선물 많아! 화이팅!!
      </p>

      {error && <p className="text-red-400 text-sm text-center">{error}</p>}

      <button
        onClick={() => void handleSubmit()}
        disabled={saving}
        className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-900 font-bold py-4 rounded-2xl text-lg flex items-center justify-center gap-2"
      >
        {saving ? (
          '준비하는 중...'
        ) : (
          <>
            {/* 초록 버튼이라 검은 로고가 잘 보입니다 */}
            <BrandMark size={30} tone="black" />
            {CREATURE} 만들러 가기
          </>
        )}
      </button>
        </>
      )}
    </main>
  );
}

function Question({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-bold mb-3" style={{ wordBreak: 'keep-all' }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ChoiceGrid({
  options,
  selected,
  onSelect,
}: {
  options: string[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onSelect(option)}
          className={`px-4 py-2.5 rounded-xl border text-sm ${
            selected === option
              ? 'bg-emerald-500 text-slate-900 border-emerald-400 font-bold'
              : 'bg-slate-800 border-slate-700'
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

// 🏆 QR 로 온 아이를 먼저 랭킹 화면(/final)으로 보낼지 보는 문 (12/5 Jin, lib/final-ranking.ts)
// - 부산 아이: 게임을 다 했으면(또는 행사가 끝났으면) · 대전·인천 아이: 자기 행사 랭킹 · 볼 수 있는 건 행사 끝 + 1주일까지.
// - 체험 모드(교실)이거나 "내 곤충으로 들어가기"(go=1)로 온 거거나 📟 부스 태블릿(lib/booth-device.ts)이면 평소처럼. 확인이 실패해도 평소처럼.
// - 확인하는 동안 StartInner 를 안 그린다 (다시 온 화면이 먼저 떴다 사라지지 않게).
function StartGate() {
  const params = useSearchParams();
  const router = useRouter();
  const t = params.get('t');
  // 📟 부스 태블릿(직원 메뉴에서 표시한 기기)은 늘 게임으로 — 랭킹은 아이 핸드폰에서 (12/5 Jin)
  const [ready, setReady] = useState(!t);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    let passed = false;
    const pass = () => {
      passed = true;
      if (alive) setReady(true);
    };
    const timer = window.setTimeout(pass, 6000); // 느린 인터넷이어도 6초 뒤엔 평소처럼
    (async () => {
      try {
        if (isBoothDevice()) return pass();
        // 🔒 끝난 일산 게임은 go=1 로 와도 순위만 (12/31 Jin, lib/game-closed.ts GAME_CLOSED_EVENTS)
        if (await gameClosedHere(t)) {
          if (alive) router.replace(`/final?t=${encodeURIComponent(t!)}`);
          return;
        }
        if (params.get('go') === '1') return pass();
        if (await fetchExperienceMode(t)) return pass(); // 사이트 전체 체험용 · 또는 📚 도서관 반 번호 안의 종이
        if (await shouldShowFinal(t!)) {
          if (alive && !passed) router.replace(`/final?${params.toString()}`);
          return;
        }
      } catch {
        /* 평소처럼 */
      }
      pass();
    })();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!ready) return <p className="min-h-screen flex items-center justify-center text-slate-400">잠깐만...</p>;
  return <StartInner />;
}

// ✂️ 12/25 Jin (로라바운스): '제일 좋아하는 곤충' · '받고 싶은 상품' 질문 뺌 — 채집 질문만. 다시 켜려면 true.
const SHOW_FAVORITE_PRIZE = false;

export default function StartPage() {
  return (
    <Suspense fallback={null}>
      <StartGate />
    </Suspense>
  );
}

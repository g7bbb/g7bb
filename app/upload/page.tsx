'use client';

import { THEME, THEMES, THEME_LABEL, asTheme, creatureEmojiOf, creatureOf, type Theme } from '@/lib/theme';
import { readTicketPin } from '@/lib/ticket-pin-client';
import { hasBadWord, BAD_WORD_MESSAGE } from '@/lib/bad-words';
import LookTips, { LOOK_MAX, SCENE_MAX } from './look-tips';
import { clearDraft, readDraft, saveDraft } from '@/lib/draft';
import { effectiveVisit } from '@/lib/card';
import { tierForPlayer } from '@/lib/tiers';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getCurrentPlayer, rememberInsectName } from '@/lib/session';
import { playSound, unlockAudio } from '@/lib/sfx';
import { supabase } from '@/lib/supabaseClient';
import { markQuizLevelsApplied, pendingQuizRewards, readQuizLog } from '@/lib/quiz/record';
import { Player } from '@/lib/types';
import { ageStagesFor, bodyPartsFor, calculateStats, defaultBodyParts } from '@/lib/insect-stats';
import { ENVIRONMENTS } from '@/lib/environments';
import { ORIGIN_EFFECTS, originStoryFor, weakTo } from '@/lib/origins';
import { speciesFor, speciesLabelFor } from '@/lib/species';
import { COLORS, describeAppearance, moodsFor } from '@/lib/appearance';
import { shrinkForStorage } from '@/lib/shrink-image';
import { shrinkPhotoForUpload, readJsonOrExplain } from '@/lib/shrink-photo';
import { countInsectsForPlayer } from '@/lib/visit-count';
import { UNLIMITED_CARD_MAX, adoptFriendLinks, canMakeNewInsect, cardLimitReached, isUnlimited, linkFriend, markInsectMade, readGameState } from '@/lib/game-state';
import { normalizeTicket, displayTicket } from '@/lib/ticket';
import InsectCard from '@/app/card/insect-card';
import {
  MUTATIONS,
  MutationKey,
  defaultMutations,
  describeMutations,
  hasAnyMutation,
  normalCountsFor,
} from '@/lib/mutations';
import { AgeStageKey, BodyPart, EnvironmentKey } from '@/lib/types';
import HowTo from './how-to';
import KidForm from './kid-form';
import { ModeToggle } from '@/app/mode-select';
import { KID_START_LEVELS, playModeOf, savePlayMode, type PlayMode } from '@/lib/play-mode';
import StatRadar from './stat-radar';
import StatTypePicker from './stat-type-picker';
import { STAT_TYPES, StatTypeKey, USE_STAT_TYPES, statTypeOf } from '@/lib/stat-types';
import { BrandMark } from '@/app/brand-logo';
import { fetchCreateSetting, useExperienceMode } from '@/lib/experience';
import { isTestTicket } from '@/lib/ticket';
import { deviceRankGroup } from '@/lib/rank-limit';

/**
 * 한 장의 그림으로 AI 이미지를 만들 수 있는 최대 횟수입니다.
 *
 * 무제한으로 두지 않은 이유가 두 가지 있습니다.
 * 1) 한 번 만드는 데 10~20초가 걸립니다. 부스에 줄이 서 있는데 계속 다시 만들면 진행이 멈춥니다.
 * 2) 이미지 생성은 호출마다 돈이 나갑니다. 300명 × 무제한이면 예상이 안 됩니다.
 * 부스에서 여유가 있으면 이 숫자만 올리면 됩니다. (사진을 다시 고르면 횟수도 새로 시작합니다.)
 */
const MAX_ATTEMPTS = 2; // 12/25 Jin: 처음 1번 + 다시 1번 (전엔 3 = 다시 2번, 비용)

/** 만들어진 곤충 이미지 한 장. 여러 번 만들면 전부 남겨두고 아이가 고르게 합니다. */
/**
 * ✨ 특별 진화 칸 (큰턱·날개·다리·더듬이·발톱 개수) — 12/4 Jin: "아예 없애고 바로 신체 부위 강화로" → 화면에서 뺐다.
 * 새 곤충은 진화 없음(그 종의 정상 개수)으로 저장된다. 옛 곤충의 진화 기록·능력치는 그대로(lib/mutations.ts).
 * 다시 보이려면 true 로.
 */
const SHOW_MUTATIONS = false;
/** 👨‍👩‍👧 친구·가족 번호 칸 — 12/24 Jin 빼기로 (일산). 다시 켜려면 true */
const SHOW_FRIEND_INPUT = false;

interface Attempt {
  image: string;
  mime: string;
}

/** 📝 임시 저장하는 칸들 (lib/draft.ts) */
interface UploadDraft {
  species: string;
  mutations: ReturnType<typeof defaultMutations>;
  customSpecies: string;
  /** 🦖🐞 고른 주제 (12/10) */
  theme?: Theme;
  customLook: string;
  customScene?: string;
  origin: EnvironmentKey;
  ageStage: AgeStageKey;
  bodyParts: ReturnType<typeof defaultBodyParts>;
  /** ⚔️🛡️🧠🍀 고른 타입 (12/25) */
  statType?: StatTypeKey | null;
  insectName: string;
  color: string;
  mood: string;
  friendInput: string;
}

export default function UploadPage() {
  const router = useRouter();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [species, setSpecies] = useState('');
  /**
   * "기타 곤충"을 고른 아이가 **직접 적는** 곤충 이름과 생김새 (2026-09-30 Jin 요청).
   * 목록에 없는 곤충을 그린 아이라, 이게 없으면 AI 는 "기타 곤충"만 보고 아무 곤충이나 그린다.
   * 이름은 곤충 종류로 저장되고(카드에 "물방개"로 나옴), 생김새는 그림 만들 때만 쓴다.
   */
  const [customSpecies, setCustomSpecies] = useState('');
  // 🦖🐞 주제 (12/10 Jin: "기본은 공룡, 곤충을 누르면 곤충 모드로") — 종류 목록·글자·AI 그림 규칙이 따라 바뀐다.
  //   (12/6 부산 때의 '🦖 공룡으로 할래!' 버튼은 이걸로 대신한다)
  const [theme, setTheme] = useState<Theme>(THEME);
  const [customLook, setCustomLook] = useState('');
  // 📍 두 번째 프롬프트 칸 "어디서 무엇을?" — 장면·배경 (11/22 Jin: 프롬프트를 '누구 + 어디서 무엇을' 두 칸으로 나눠 쓰는 연습)
  const [customScene, setCustomScene] = useState('');
  // 💡 "어떻게 생겼어?" 도우미 팝업 — 처음 칸을 누를 때 한 번 저절로 뜬다 (10/3 Jin)
  const [lookTips, setLookTips] = useState(false);
  const lookTipsShown = useRef(false);
  const [origin, setOrigin] = useState<EnvironmentKey>('lowland');
  const [ageStage, setAgeStage] = useState<AgeStageKey>('yearling');
  const [bodyParts, setBodyParts] = useState(defaultBodyParts());
  // ⚔️🛡️🧠🍀 12/25: 숫자 고르기 대신 타입 하나 (lib/stat-types.ts). 고르면 부위 점수가 그 타입 묶음으로 바뀐다.
  const [statType, setStatType] = useState<StatTypeKey | null>(null);
  // 이 아이가 이미 만들어둔 곤충 개수. 지금 만드는 것이 `이 값 + 1` 번째 = 카드 등급.
  const [savedCount, setSavedCount] = useState(0);

  /**
   * 곤충 이름. 아이 이름과 **따로** 짓습니다 (2026-09-30 Jin 요청).
   *
   * ⚠️ **비워둬도 됩니다.** 비우면 아이 이름을 그대로 씁니다 —
   * 부스에서 이름 짓느라 줄이 막히면 안 되기 때문입니다.
   * DB 의 `insects.nickname` 컬럼은 원래 있던 것이라 마이그레이션이 필요 없습니다.
   */
  const [insectName, setInsectName] = useState('');
  const [mutations, setMutations] = useState(defaultMutations(''));
  // 색깔·느낌은 안 골라도 됩니다. 안 고르면 AI가 아이 그림의 색을 그대로 따릅니다.
  const [color, setColor] = useState('');
  const [mood, setMood] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // 만든 결과를 덮어쓰지 않고 쌓아둡니다.
  // AI 그림은 매번 다르게 나와서, 다시 만들었더니 아까 게 더 나았다는 일이 생깁니다.
  // 덮어써 버리면 그 그림은 영영 못 돌아옵니다.
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [picked, setPicked] = useState(0);
  // 결과를 본 뒤에도 입력칸으로 돌아갈 수 있게 합니다 (종류를 잘못 골랐을 때).
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [player, setPlayer] = useState<Player | null>(null);
  // 🐣🦖 어린이모드 / 보통모드 (12/31 Jin) — 칸(상태)은 둘이 같이 쓰므로 바꿔도 고른 건 그대로
  const [mode, setMode] = useState<PlayMode>('normal');
  // 친구·가족 번호 (경험치 +10% 버프, lib/game-state.ts linkFriend)
  const [friendInput, setFriendInput] = useState('');
  const [friendMsg, setFriendMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  // 이번 게임에서 곤충을 더 만들 수 없는 경우 (이미 만들었음)
  const [blocked, setBlocked] = useState(false);
  const [showHowTo, setShowHowTo] = useState(true);
  // 📝 임시 저장 (lib/draft.ts) — 불러오기가 끝나기 전에는 저장하지 않는다 (빈 값으로 덮어쓰지 않게)
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);

  useEffect(() => {
    getCurrentPlayer().then((p) => {
      if (!p) {
        router.push('/start');
        return;
      }
      setPlayer(p);
      setMode(playModeOf(p));
      // 📝 아까 쓰던 게 있으면 채운다 (탭이 꺼졌다 다시 열린 경우)
      const d = readDraft<UploadDraft>(`upload:${p.ticket_code}`);
      if (d) {
        if (typeof d.species === 'string') setSpecies(d.species);
        if (d.mutations && SHOW_MUTATIONS) setMutations(d.mutations);
        if (typeof d.customSpecies === 'string') setCustomSpecies(d.customSpecies);
        if (d.theme) {
          setTheme(asTheme(d.theme));
          draftThemeRef.current = true;
        }
        if (typeof d.customLook === 'string') setCustomLook(d.customLook);
        if (typeof d.customScene === 'string') setCustomScene(d.customScene);
        if (d.origin) setOrigin(d.origin);
        if (d.ageStage) setAgeStage(d.ageStage);
        if (d.bodyParts) setBodyParts(d.bodyParts);
        if (USE_STAT_TYPES && statTypeOf(d.statType)) {
          setStatType(d.statType!);
          setBodyParts({ ...statTypeOf(d.statType)!.parts });
        }
        if (typeof d.color === 'string') setColor(d.color);
        if (typeof d.mood === 'string') setMood(d.mood);
        if (typeof d.friendInput === 'string') setFriendInput(d.friendInput);
        lookTipsShown.current = true;
        setShowHowTo(false);
        setDraftRestored(true);
      }
      // 이미 만든 AI 그림도 (그림 만들기는 돈·시간이 들어서 날아가면 제일 아깝다)
      const imgs = readDraft<{ attempts: Attempt[]; picked: number }>(`upload-img:${p.ticket_code}`);
      if (imgs?.attempts?.length) {
        setAttempts(imgs.attempts);
        setPicked(Math.min(imgs.picked ?? 0, imgs.attempts.length - 1));
        setDraftRestored(true);
      }
      setDraftReady(true);
      // 👫 나를 먼저 친구로 적어둔 형제·친구가 있으면 나도 버프 (10/3 Jin)
      void adoptFriendLinks(p).then((q) => q !== p && setPlayer(q));
      // 이미 만들어둔 곤충 개수를 세어 카드 등급(회차)을 미리 맞춰둡니다.
      // 실패해도 0 이 돌아와 첫 카드로 보일 뿐이라 체험은 막히지 않습니다.
      countInsectsForPlayer(p.id).then((n) => {
        setSavedCount(n);
        // 곤충은 첫 방문 때 하나, 다시 와서 "새 곤충"을 고른 게임마다 하나씩만 (2026-10-01).
        // 그냥 이 화면을 다시 열어서 곤충을 계속 만들면 참가권 규칙과 AI 비용이 둘 다 새어 나갑니다.
        setBlocked(!canMakeNewInsect(p, n));
      });
    });
  }, [router]);

  // 📝 고칠 때마다 임시 저장
  useEffect(() => {
    if (!draftReady || !player) return;
    const draft: UploadDraft = {
      species, mutations, customSpecies, theme, customLook, customScene, origin, ageStage, bodyParts, statType, insectName, color, mood, friendInput,
    };
    saveDraft(`upload:${player.ticket_code}`, draft);
  }, [draftReady, player, species, mutations, customSpecies, theme, customLook, customScene, origin, ageStage, bodyParts, statType, insectName, color, mood, friendInput]);
  useEffect(() => {
    if (!draftReady || !player || !attempts.length) return;
    // 그림 3장이면 1.5MB 남짓 — 저장 공간이 모자라면 조용히 건너뛴다
    saveDraft(`upload-img:${player.ticket_code}`, { attempts, picked });
  }, [draftReady, player, attempts, picked]);
  // 불러왔다는 안내는 잠깐만
  useEffect(() => {
    if (!draftRestored) return;
    const id = window.setTimeout(() => setDraftRestored(false), 6000);
    return () => window.clearTimeout(id);
  }, [draftRestored]);

  const stats = calculateStats(bodyParts, ageStage, mutations, species, origin);
  // 🕸️ 밸런스 도형의 "보통 곤충" 점선 — 전부 3점 · 1년충 · 진화 없음 · 상성 없는 운석충돌 (같은 종류)
  const radarBase = calculateStats(defaultBodyParts(), 'yearling', defaultMutations(species), species, 'meteor');
  // ⚔️🛡️🧠🍀 타입 화면의 점선·글자색 기준 = 같은 출신지·나이의 '전부 3점' (타입마다 어디가 센지가 보이게)
  const typeBase = calculateStats(defaultBodyParts(), ageStage, defaultMutations(species), species, origin);
  const normals = normalCountsFor(species);

  // 기타 곤충이고 이름을 적었으면 그 이름을 종류로 저장합니다 ("물방개").
  // 목록에 없는 이름은 필살기·날개 기준이 자동으로 "기타 곤충" 것을 따라가서 안전합니다 (findSpecies).
  const ownSpeciesName = species === 'other' ? customSpecies.trim() : '';
  // 'other' 는 주제마다 '기타 공룡' / '기타 곤충' 으로 저장된다
  const savedSpecies = ownSpeciesName || speciesLabelFor(species, theme);
  // 🦖🐞 화면 글자 (12/10)
  const isDino = theme === 'dino';
  const creature = creatureOf(theme);
  const creatureEmoji = creatureEmojiOf(theme);
  const speciesList = speciesFor(theme);

  const result = attempts[picked] ?? null;
  // 🧪 체험 모드: 다시 만들기 없음 — 한 번만 (11/26 Jin, AI 비용). 테스트 번호(900~)는 그대로 3번
  const exp = useExperienceMode();
  // 📍 장소마다 만들기 주제 (12/13 Jin) — 직원 메뉴 맨 위에서 정한 값(안 정했으면 행사장 공룡 · 도서관 곤충).
  //   📚 도서관 반 번호 아이: 그 주제로 고정 + 🦖/🐞 버튼 숨김. 🎪 행사장 아이: 그 주제로 시작만, 버튼은 그대로(아이가 바꿈 — 12/13 Jin "원래대로 복구").
  const playerTicket = player?.ticket_code;
  const [lockedTheme, setLockedTheme] = useState<Theme | null | 'loading'>('loading');
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const draftThemeRef = useRef(false);
  useEffect(() => {
    if (!playerTicket) return;
    let alive = true;
    void fetchCreateSetting(playerTicket).then((s) => {
      if (!alive) return;
      // 🎪 행사장 아이는 고정하지 않음 → 버튼이 보이고 아이가 바꿀 수 있음 (12/13 Jin "원래대로")
      setLockedTheme(s?.locked ? s.theme : null);
      // 행사장: 임시 저장에 아이가 고른 주제가 있으면 그대로, 없을 때만 직원이 고른 주제로 시작
      if (s && themeRef.current !== s.theme && (s.locked || !draftThemeRef.current)) chooseTheme(s.theme);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerTicket]);
  const oneShot = exp === true && !(player && isTestTicket(player.ticket_code));
  // 🥇 무제한권도 카드마다 그림 한 번만 (12/31 Jin "다시 만들기 없음") — 사진을 새로 골라도 횟수가 다시 안 찬다
  const unlimited = !!player && isUnlimited(player) && !isTestTicket(player.ticket_code);
  const single = oneShot || unlimited;
  const maxAttempts = single ? 1 : MAX_ATTEMPTS;
  const attemptsLeft = maxAttempts - attempts.length;
  // 아직 아무것도 안 만들었거나, 결과를 보다가 "설정 고치기"를 누른 상태
  const showForm = attempts.length === 0 || editing;

  // 종을 바꾸면 "정상 개수"가 달라지므로 특별 진화 선택을 그 종 기준으로 되돌립니다.
  // (나비를 골랐는데 날개가 2장으로 남아 있으면 아이 그림과 어긋납니다.)
  function chooseSpecies(key: string) {
    setSpecies(key);
    setMutations(defaultMutations(key));
  }

  // 🦖🐞 주제를 바꾸면 고른 종류·적어둔 이름은 비운다 (공룡을 골랐는데 '물방개'가 남아 있으면 헷갈림)
  function chooseTheme(next: Theme) {
    if (next === theme) return;
    setTheme(next);
    setSpecies('');
    setCustomSpecies('');
    setMutations(defaultMutations(''));
  }

  const kid = mode === 'kid' && exp !== true;
  // 🐣 어린이모드: 타입·출신지는 앱이 무작위로 골라 준다 (고른 게 없을 때만)
  useEffect(() => {
    if (!kid || !draftReady || statType) return;
    pickStatType(STAT_TYPES[Math.floor(Math.random() * STAT_TYPES.length)].key);
    setOrigin(ENVIRONMENTS[Math.floor(Math.random() * ENVIRONMENTS.length)].key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kid, draftReady, statType]);
  function changeMode(m: PlayMode) {
    setMode(m);
    setError('');
    setShowHowTo(false); // 모드를 바꿀 땐 설명을 다시 안 띄운다 (❓ 로 언제든)
    if (player) void savePlayMode(player.id, m).then((p) => p && setPlayer(p));
  }

  function pickStatType(key: StatTypeKey) {
    const t = STAT_TYPES.find((x) => x.key === key);
    if (!t) return;
    setStatType(key);
    setBodyParts({ ...t.parts });
    setError('');
  }

  function updatePart(part: BodyPart, value: number) {
    setBodyParts((prev) => ({ ...prev, [part]: value }));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    // 그림이 바뀌면 지금까지 만든 결과는 다른 그림의 것이라 쓸모가 없습니다. 횟수도 새로 시작합니다.
    // (체험 모드는 한 번만이라 이미 만들었으면 사진을 바꿔도 다시 안 만든다)
    if (single && attempts.length) {
      setEditing(false);
      setError(`${unlimited ? '무제한권은 카드마다' : '체험에서는'} 그림을 한 번만 만들 수 있어! 아래 "저장" 을 눌러줘.`);
      return;
    }
    setAttempts([]);
    setPicked(0);
    setEditing(false);
    setError('');
    setPreviewUrl(URL.createObjectURL(selected));
  }

  async function handleConvert() {
    if (!file) {
      setError(`먼저 ${creature} 그림 사진을 골라줘!`);
      return;
    }
    if (!species.trim()) {
      setError(`${creature} 종류를 골라줘!`);
      return;
    }
    if (USE_STAT_TYPES && !statType) {
      setError('🔀 타입을 하나 골라줘! (공격형 · 방어형 · 지능형 · 럭키가이형)');
      return;
    }
    if (hasBadWord(insectName) || (species === 'other' && hasBadWord(customSpecies))) {
      setError(BAD_WORD_MESSAGE);
      return;
    }
    if (attempts.length >= maxAttempts) {
      setError(single ? `${unlimited ? '무제한권은 카드마다' : '체험에서는'} 그림을 한 번만 만들 수 있어!` : `다시 만들기는 ${MAX_ATTEMPTS - 1}번까지야. 만든 것 중에서 골라줘!`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      // 🚨 **보내기 전에 반드시 줄인다.** 폰 원본 사진은 base64 로 부풀면 서버 한도(4.5MB)를
      // 넘겨서 "Request Entity Too Large" 가 난다. 자세한 경위는 lib/shrink-photo.ts 참고.
      const { base64, mimeType } = await shrinkPhotoForUpload(file);
      const res = await fetch('/api/convert-insect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // color·mood 를 빼먹으면 아이가 고른 색깔·느낌이 그림에 반영되지 않습니다.
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          species,
          // 기타 곤충일 때 아이가 직접 적은 이름·생김새. 빠뜨리면 AI 가 아무 곤충이나 그린다.
          customSpecies: ownSpeciesName,
          // 생김새·효과 설명은 모든 곤충에 (10/3 Jin: 자세히 쓰면 그림이 훨씬 멋지게 나옴)
          customLook: customLook.trim(),
          // 장면·배경 (11/22). 저장은 안 하고 그림에만 쓴다.
          customScene: customScene.trim(),
          bodyParts,
          mutations,
          color,
          mood,
          // 🦖🐞 고른 주제 — AI 그림 규칙(공룡: 다리 4·비늘·꼬리 / 곤충: 다리 6·더듬이)이 여기에 따라 바뀐다
          theme,
        }),
      });
      // 서버가 JSON 이 아닌 걸 돌려줘도 화면이 깨지지 않게 합니다.
      const data = await readJsonOrExplain(res);
      if (!res.ok) throw new Error(data.error || '변신에 실패했어. 한 번 더 눌러줘!');
      // DB 용량 때문에 여기서 바로 JPEG로 바꿔둡니다. (자세한 이유는 lib/shrink-image.ts)
      // 화면에 보여주는 것과 저장되는 것이 같은 그림이어야 "고른 거랑 다르다"가 생기지 않습니다.
      const stored = await shrinkForStorage(data.imageBase64, data.mimeType || 'image/png');
      // 실패했을 때는 아무것도 쌓지 않으므로, 실패가 남은 횟수를 깎지 않습니다.
      setPicked(attempts.length); // 새로 만든 것을 바로 보여줍니다
      setAttempts((prev) => [...prev, stored]);
      setEditing(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!player || !result) return;
    // 그림을 만든 뒤에 이름을 고칠 수도 있어서 저장할 때 한 번 더 본다.
    if (hasBadWord(insectName) || (species === 'other' && hasBadWord(customSpecies))) {
      setError(BAD_WORD_MESSAGE);
      return;
    }
    unlockAudio(['next']);
    setSaving(true);
    setError('');
    // 곤충을 만들기 전에 맞춘 퀴즈 (DB 에서 최신으로 — /start 에서 막 적었을 수 있어서)
    let quizLevels = 0;
    // 🏫 체험용 퀴즈 상 = 공격력·수비력 포인트 (12/13 Jin) → stats.alloc
    let quizBoost: { atk?: number; def?: number } = {};
    try {
      const { data: fresh } = await supabase.from('players').select('survey').eq('id', player.id).maybeSingle();
      const r = pendingQuizRewards(fresh as any);
      quizLevels = Math.min(3, r.levels);
      // 🐣 어린이모드는 시작 퀴즈가 없으니 첫 곤충이 그만큼 높은 레벨로 태어난다 (퀴즈를 이미 푼 아이는 제외)
      if (kid && savedCount === 0 && !readQuizLog(fresh as any).some((e) => e.stage === 'start')) quizLevels = KID_START_LEVELS;
      if (r.atk) quizBoost.atk = Math.min(3, r.atk);
      if (r.def) quizBoost.def = Math.min(3, r.def);
    } catch {
      quizLevels = 0;
      quizBoost = {};
    }
    const boosted = !!(quizBoost.atk || quizBoost.def);
    try {
      const { error: insertError } = await supabase.from('insects').insert({
        player_id: player.id,
        // 비워두면 아이 이름을 그대로 씁니다.
        nickname: insectName.trim() || player.display_name,
        species: savedSpecies,
        origin,
        age_stage: ageStage,
        body_parts: bodyParts,
        mutations,
        image_base64: result.image,
        mime_type: result.mime,
        // ✍️ 아이가 쓴 프롬프트도 같이 남긴다 (11/25 체험용 "오늘 곤충 다같이 보기"에서 큰 화면에 보여줌). stats 는 jsonb 라 구조 변경 없음.
        stats: {
          ...stats,
          prompt: { look: customLook.trim(), scene: customScene.trim() },
          ...(boosted ? { alloc: quizBoost } : {}),
          // ⚔️🛡️🧠🍀 타입 (12/25) — 배틀 상성은 이걸 본다
          ...(USE_STAT_TYPES && statType ? { type: statType } : {}),
          // 🔒 직원이 이 기기 순위 제한을 켰으면 표시 (12/27, lib/rank-limit.ts) — 순위에서 묶음당 최대 4장만 센다
          ...(deviceRankGroup() ? { rankGroup: deviceRankGroup() } : {}),
        },
        // 🆙 시작 퀴즈를 맞췄으면 그만큼 레벨을 올린 채로 태어난다 (12/4 Jin "퀴즈를 맞추면 레벨 +1")
        level: 1 + quizLevels,
        xp: quizLevels * 100,
        battle_count: 0,
      });
      if (insertError) throw insertError;
      if (quizLevels || boosted) await markQuizLevelsApplied(player.id);
      // 다음 곤충에 같은 이름이 또 채워지지 않게 비웁니다.
      rememberInsectName('');
      // 📝 다 만들었으니 임시 저장도 지운다
      clearDraft(`upload:${player.ticket_code}`);
      clearDraft(`upload-img:${player.ticket_code}`);
      // 이번 게임의 곤충은 만들었다고 적어둡니다 (한 게임에 곤충 하나).
      await markInsectMade(player.id).catch(() => {});
      // 저장 직후에는 배틀보다 **카드**를 먼저 보여줍니다.
      // 10~20초 기다려 만든 결과라 여기가 제일 짜릿한 순간이고, 카드에 박힌 QR 이
      // 다음에 또 올 때의 신분증이라 아이가 한 번은 꼭 봐야 합니다. (배틀 버튼은 카드 화면에 있습니다)
      playSound('next'); // 설정을 마치고 다음 장으로 (Jin 효과음)
      router.push('/card');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (blocked) {
    const full = !!player && cardLimitReached(player, savedCount);
    return (
      <main className="max-w-md mx-auto min-h-screen flex flex-col gap-4 justify-center px-6 py-10 text-center" style={{ wordBreak: 'keep-all' }}>
        <p className="text-5xl">{creatureEmoji}</p>
        <p className="text-lg font-bold">{full ? `카드 ${UNLIMITED_CARD_MAX}장을 다 만들었어! 대단해!` : `이번 게임의 ${creature}은 이미 만들었어!`}</p>
        {!full && (
          <p className="text-sm text-slate-400">
            새 {creature}은 카드의 QR 로 다시 들어와서 &quot;다시 만들어서 키울래&quot;를 누르면 만들 수 있어.
          </p>
        )}
        <button onClick={() => router.push('/battle')} className="bg-emerald-500 text-slate-900 font-bold py-4 rounded-2xl">
          ⚔️ 배틀하러 가기
        </button>
        <button onClick={() => router.push('/card')} className="bg-slate-800 font-bold py-3 rounded-2xl">
          🃏 내 카드 보기
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto min-h-screen flex flex-col gap-6 px-6 py-10">
      {showHowTo && player && !kid && <HowTo theme={theme} onClose={() => setShowHowTo(false)} />}
      {draftRestored && (
        <div className="fixed top-3 inset-x-3 z-[70] mx-auto max-w-md rounded-2xl bg-emerald-500 text-slate-900 font-black px-4 py-3 text-center shadow-xl animate-pop" style={{ wordBreak: 'keep-all' }}>
          📝 아까 쓰던 거 불러왔어! 이어서 하면 돼
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[min(1.5rem,5.8vw)] font-bold whitespace-nowrap"><BrandMark size={32} className="mr-2 -mt-1" />{exp === false && player ? '만들기' : `내 ${creature} 만들기`}</h1>
        {exp === false && player ? (
          <ModeToggle mode={mode} onChange={changeMode} />
        ) : (
          <button
            onClick={() => setShowHowTo(true)}
            className="shrink-0 whitespace-nowrap text-sm border border-slate-600 text-slate-300 rounded-full px-3 py-1"
          >
            ❓ 설명 보기
          </button>
        )}
      </div>
      {exp === false && player && !kid && showForm && (
        <div className="-mt-3 flex items-center justify-between gap-2">
          <button onClick={() => changeMode('kid')} className="whitespace-nowrap text-sm font-bold text-amber-300 underline underline-offset-4">
            🐣 어려우면 어린이모드로!
          </button>
          <button onClick={() => setShowHowTo(true)} className="shrink-0 text-sm border border-slate-600 text-slate-300 rounded-full px-3 py-1">
            ❓ 설명 보기
          </button>
        </div>
      )}
      {/* 사진 고르는 숨은 칸은 두 모드가 같이 쓴다 */}
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileChange} className="hidden" />
      <input ref={galleryInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />

      {showForm && kid && player && draftReady && (
        <>
          {attempts.length > 0 && (
            <button onClick={() => setEditing(false)} className="self-start text-sm border border-slate-600 text-slate-300 rounded-full px-3 py-1">
              ← 만든 {creature} 보러 가기
            </button>
          )}
          <KidForm
            theme={theme}
            canChangeTheme={lockedTheme === null}
            onTheme={chooseTheme}
            species={species}
            customSpecies={customSpecies}
            onKind={(key, custom) => {
              chooseSpecies(key);
              setCustomSpecies(custom);
              setError('');
            }}
            color={color}
            onColor={setColor}
            previewUrl={previewUrl}
            onCamera={() => cameraInputRef.current?.click()}
            onAlbum={() => galleryInputRef.current?.click()}
            loading={loading}
            canConvert={attemptsLeft > 0}
            onConvert={() => void handleConvert()}
          />
        </>
      )}

      {showForm && !kid && (
        <>
          {/* 결과를 본 뒤에 들어온 경우. 만든 그림을 잃지 않고 돌아갈 수 있어야 합니다. */}
          {attempts.length > 0 && (
            <button
              onClick={() => setEditing(false)}
              className="self-start text-sm border border-slate-600 text-slate-300 rounded-full px-3 py-1"
            >
              ← 만든 {creature} 보러 가기
            </button>
          )}

          {/* 📄 종이 찍어서 자동 입력(OMR) 버튼은 뺐다 (2026-10-02 Jin: "자동으로 안 되는 것 같아").
              읽는 코드(lib/sheet-read.ts, app/api/read-sheet)는 남겨뒀다 — 다시 켜려면 git 기록에서 이 자리를 되살리면 된다. */}
          {/* ✂️ 곤충 이름 칸은 뺐다 (12/4 Jin "내 닉네임만") — 곤충 이름 = 아이 닉네임 */}
          {/* 친구·가족 버프 (2026-10-01 Jin) — 친구 번호를 알면 적는다. 같이 시작 안 했어도 된다.
              ✂️ 12/24 Jin (일산 준비) "만들 때 친구나 가족번호 넣는 거 없애줘" → SHOW_FRIEND_INPUT = false 로 숨김.
              이미 친구를 적어둔 아이의 +10% 버프(배틀·다시 왔을 때)는 그대로. 다시 켜려면 true 한 줄. */}
          {SHOW_FRIEND_INPUT && (
          <div className="bg-pink-500/10 border-2 border-pink-400/40 rounded-2xl p-3" style={{ wordBreak: 'keep-all' }}>
            {/* 11/20 Jin: 한 줄로 */}
            <p className="text-sm font-bold text-pink-200">👨‍👩‍👧 친구·가족 번호 적으면 둘 다 <b className="text-pink-300">경험치 +10%</b>! <span className="font-normal text-slate-400">(안 적어도 돼)</span></p>
            {player && (readGameState(player).friends ?? []).length > 0 ? (
              <p className="mt-2 text-sm font-bold text-emerald-300">
                ✅ 친구 버프 받는 중! ({(readGameState(player).friends ?? []).map((t) => displayTicket(t)).join(', ')}번)
              </p>
            ) : (
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={friendInput}
                  onChange={(e) => {
                    setFriendInput(e.target.value.slice(0, 6));
                    setFriendMsg(null);
                  }}
                  placeholder="예: 14"
                  className="flex-1 min-w-0 bg-slate-800 rounded-xl px-4 py-2.5 text-base font-bold tracking-widest placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
                <button
                  disabled={friendBusy || !friendInput.trim()}
                  onClick={async () => {
                    if (!player) return;
                    const ticket = normalizeTicket(friendInput);
                    if (!ticket) {
                      setFriendMsg({ ok: false, text: '번호를 다시 확인해줘! (예: 14)' });
                      return;
                    }
                    setFriendBusy(true);
                    try {
                      const { name, me, waiting } = await linkFriend(player.id, ticket);
                      setPlayer(me);
                      setFriendMsg({
                        ok: true,
                        text: waiting
                          ? `${displayTicket(ticket)}번이랑 친구 버프! 친구가 들어오면 친구도 경험치 +10%`
                          : `${name}(${displayTicket(ticket)})랑 친구 버프! 둘 다 경험치 +10%`,
                      });
                    } catch (err: any) {
                      setFriendMsg({ ok: false, text: err?.message || '지금은 안 돼. 조금 있다 다시 해줘!' });
                    } finally {
                      setFriendBusy(false);
                    }
                  }}
                  className="shrink-0 bg-pink-400 disabled:opacity-40 text-slate-900 font-bold px-4 rounded-xl"
                >
                  {friendBusy ? '...' : '확인'}
                </button>
              </div>
            )}
            {friendMsg && (
              <p className={`mt-2 text-xs font-bold ${friendMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{friendMsg.text}</p>
            )}
          </div>
          )}

          <div>
            {/* 자유 입력이면 AI가 어떤 종인지 몰라 생김새를 틀리게 그립니다.
                목록에서 고르게 해야 그 종의 실제 생김새 규칙을 함께 넘길 수 있습니다. */}
            {/* 🦖🐞 주제 고르기 (12/10 Jin) — 직원 메뉴에서 장소 주제가 정해지면(늘) 안 보임, 못 읽었을 때만 */}
            <div className={`mb-3 grid grid-cols-2 gap-2 ${lockedTheme !== null ? 'hidden' : ''}`}>
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => chooseTheme(t)}
                  className={`rounded-2xl py-3 text-lg font-black border-2 ${
                    theme === t
                      ? t === 'dino'
                        ? 'bg-lime-400 text-slate-900 border-lime-200'
                        : 'bg-amber-400 text-slate-900 border-amber-200'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {THEME_LABEL[t]}
                  {theme === t && ' ✓'}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-400 mb-2">{creature} 종류</p>
            <div className="grid grid-cols-2 gap-2">
              {speciesList.map((item) => (
                <button
                  key={item.key}
                  onClick={() => chooseSpecies(item.key)}
                  className={`rounded-xl py-2.5 text-sm font-semibold break-keep ${
                    item.key === 'other' && speciesList.length % 2 === 1 ? 'col-span-2' : ''
                  } ${species === item.key ? 'bg-sky-500 text-slate-900' : 'bg-slate-800'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {species === 'other' && (
              <div className="mt-3 bg-slate-800/60 border border-sky-500/40 rounded-xl p-3 flex flex-col gap-2">
                <p className="text-sm font-bold text-sky-300">{isDino ? '🔍 어떤 공룡(또는 다른 동물)을 그릴 거야?' : '🔍 어떤 곤충(또는 동물)을 그릴 거야?'}</p>
                <input
                  type="text"
                  value={customSpecies}
                  onChange={(e) => setCustomSpecies(e.target.value.slice(0, 20))}
                  maxLength={20}
                  placeholder={isDino ? '예: 기가노토사우루스, 이구아노돈, 모사사우루스' : '예: 물방개, 반딧불이, 강아지, 상어'}
                  className="w-full bg-slate-900 rounded-lg px-3 py-2.5 text-base font-bold placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            )}
            {/* ✏️ 생김새·효과 설명 — 모든 곤충 (10/1 기타 곤충만 → 10/3 Jin: 자세히 쓰니까 그림이 엄청 멋지게 나옴).
                AI 프롬프트에만 쓰고 저장은 안 한다. */}
            {/* 🤖 AI 프롬프트 두 칸 (11/22 Jin): ① 누구(생김새·효과) ② 어디서 무엇을(장면·배경). 설명·예시를 크게. */}
            <div className="mt-3 bg-slate-800/60 border border-amber-400/50 rounded-xl p-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-black text-white" style={{ wordBreak: 'keep-all' }}>
                  🤖 AI 프롬프트 쓰기 <span className="whitespace-nowrap text-xs font-bold text-slate-400">(안 써도 돼)</span>
                </p>
                <button
                  type="button"
                  onClick={() => setLookTips(true)}
                  className="shrink-0 rounded-full bg-amber-400 text-slate-900 text-xs font-black px-3 py-1.5"
                >
                  💡 예시 보기
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <p className="text-lg font-black text-amber-300 leading-tight" style={{ wordBreak: 'keep-all' }}>
                  ① ✏️ 누구? <span className="text-base">(생김새 · 효과)</span>
                </p>
                <p className="text-sm font-bold text-amber-100/90" style={{ wordBreak: 'keep-all' }}>
                  {isDino ? '예) 꼬리 끝에서 파란 번개가 파지직 튀고, 등은 금색으로 반짝여!' : '예) 날개 끝에서 파란 번개가 파지직 튀고, 등은 금색으로 반짝여!'}
                </p>
                <textarea
                  value={customLook}
                  onChange={(e) => setCustomLook(e.target.value.slice(0, LOOK_MAX))}
                  onFocus={() => {
                    if (lookTipsShown.current) return;
                    lookTipsShown.current = true;
                    setLookTips(true);
                  }}
                  maxLength={LOOK_MAX}
                  rows={3}
                  placeholder={`내 ${creature}은 어떻게 생겼어? 어떤 효과를 넣을까?`}
                  className="w-full bg-slate-900 rounded-lg px-3 py-2.5 text-base placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <p className="text-lg font-black text-sky-300 leading-tight" style={{ wordBreak: 'keep-all' }}>
                  ② 📍 어디서 무엇을? <span className="text-base">(장면 · 배경)</span>
                </p>
                <p className="text-sm font-bold text-sky-100/90" style={{ wordBreak: 'keep-all' }}>
                  예) 달빛 아래 참나무 위에서 수액을 지키고 있어
                </p>
                <textarea
                  value={customScene}
                  onChange={(e) => setCustomScene(e.target.value.slice(0, SCENE_MAX))}
                  maxLength={SCENE_MAX}
                  rows={2}
                  placeholder="어디에 있고, 무엇을 하고 있을까?"
                  className="w-full bg-slate-900 rounded-lg px-3 py-2.5 text-base placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400 resize-none"
                />
              </div>

              <p className="text-xs text-amber-200/90" style={{ wordBreak: 'keep-all' }}>
                💡 <b>누구 + 어디서 무엇을</b> 나눠서 자세히 쓸수록 AI 가 내 상상대로 그려줘!
              </p>
            </div>
            {lookTips && <LookTips theme={theme} value={customLook} onChange={setCustomLook} onClose={() => setLookTips(false)} />}
          </div>

          <div>
            {/* 아이가 금색으로 그렸는데 AI가 검정으로 그려버리면 "내 거랑 다른데?"가 됩니다.
                연필로만 그린 그림은 AI가 색을 알 수 없어서, 표시해주면 그대로 칠해집니다. */}
            <p className="text-sm text-slate-400 mb-1">✏️ 그림 꾸미기</p>
            <p className="text-xs text-slate-500 mb-1">안 골라도 돼! 안 고르면 그림에 있는 색 그대로 그려줄게</p>
            {/* Jin 문구 (2026-09-30). 1위 상품 피규어는 한 가지 색으로 만들어지기 때문. */}
            <p className="text-xs text-amber-200/90 mb-2" style={{ wordBreak: 'keep-all' }}>
              🏆 나중에 피규어로 만들 때는 검은색으로 만들어질 거야. 하지만 포스터에는 예쁘게 표현해줄게!
            </p>

            <p className="text-[0.825rem] font-bold text-slate-300 mb-1">색깔</p>
            <div className="grid grid-cols-4 gap-2 mb-3">
              <PickButton label="그림대로" active={color === ''} onClick={() => setColor('')} />
              {COLORS.map((item) => (
                <PickButton
                  key={item.key}
                  label={item.label}
                  active={color === item.key}
                  onClick={() => setColor(item.key)}
                />
              ))}
            </div>

            <p className="text-[0.825rem] font-bold text-slate-300 mb-1">느낌</p>
            <div className="grid grid-cols-3 gap-2">
              <PickButton label="그냥" active={mood === ''} onClick={() => setMood('')} />
              {moodsFor(theme).map((item) => (
                <PickButton
                  key={item.key}
                  label={item.label}
                  active={mood === item.key}
                  onClick={() => setMood(item.key)}
                />
              ))}
            </div>

            {describeAppearance(color, mood) && (
              <p className="mt-2 text-xs text-fuchsia-300">
                🎨 {describeAppearance(color, mood)} — 그렇게 그려줄게!
              </p>
            )}
          </div>

          <div>
            <p className="text-sm text-slate-400 mb-2 break-keep">출신지 <span className="text-sky-300 font-bold">(상성에 따라 강한 {creature}에게도 이길 수 있어)</span></p>
            <div className="grid grid-cols-3 gap-2">
              {ENVIRONMENTS.map((e) => (
                <button
                  key={e.key}
                  onClick={() => setOrigin(e.key)}
                  className={`rounded-xl py-2 text-sm font-semibold ${
                    origin === e.key ? 'bg-sky-500 text-slate-900' : 'bg-slate-800'
                  }`}
                >
                  {e.emoji} {e.label}
                </button>
              ))}
            </div>
            {/* 누르면 바로 아래에 설명이 뜹니다. 부스에서 아이·부모님이 폰/태블릿으로 같이 봅니다. */}
            <OriginExplain origin={origin} theme={theme} />
          </div>

          <div>
            <p className="text-sm text-slate-400 mb-2">성장단계</p>
            <div className="grid grid-cols-3 gap-2">
              {ageStagesFor(theme).map((s) => (
                <button
                  key={s.key}
                  onClick={() => setAgeStage(s.key)}
                  className={`rounded-xl py-2 text-sm font-semibold ${
                    ageStage === s.key ? 'bg-sky-500 text-slate-900' : 'bg-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <AgeExplain ageStage={ageStage} theme={theme} />
          </div>

          {SHOW_MUTATIONS && (
          <div>
            {/* 아이가 상상으로 더 그린 부위를 그대로 살리되, 얻는 만큼 잃게 합니다. */}
            <p className="text-sm text-slate-400 mb-1">✨ 특별 진화</p>
            <p className="text-xs text-slate-500 mb-2">그린 대로 골라줘! 세지는 대신 약해지는 것도 있어</p>
            <div className="flex flex-col gap-3">
              {MUTATIONS.map((option) => (
                <div key={option.key} className="bg-slate-800 rounded-xl px-4 py-3">
                  <div className="text-sm mb-2">
                    <span className="font-semibold">
                      {option.label}
                      {/* 종마다 정상 개수가 달라서(나비는 날개 4장), 어디부터가 진화인지 보여줍니다. */}
                      <span className="ml-1 text-xs font-normal text-slate-500">
                        원래 {normals[option.key]}
                      </span>
                    </span>
                    <p className="text-slate-400 text-xs mt-0.5">{option.hint}</p>
                  </div>
                  <div className="flex gap-2">
                    {option.choices.map((choice) => (
                      <button
                        key={choice.value}
                        onClick={() =>
                          setMutations((prev) => ({ ...prev, [option.key as MutationKey]: choice.value }))
                        }
                        className={`flex-1 py-2 rounded-lg text-sm font-bold ${
                          mutations[option.key] === choice.value
                            ? 'bg-amber-400 text-slate-900'
                            : 'bg-slate-700'
                        }`}
                      >
                        {choice.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {hasAnyMutation(mutations, species) && (
              <p className="mt-2 text-xs text-amber-300">
                🧬 {describeMutations(mutations, species)} — 그대로 그려질 거야!
              </p>
            )}
          </div>
          )}

          {USE_STAT_TYPES ? (
            <StatTypePicker theme={theme} value={statType} onPick={pickStatType} stats={stats} base={typeBase} />
          ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-400">신체 부위 강화 (1~5점)</p>
            {/* 🕸️ 누를 때마다 모양이 바뀌는 밸런스 도형 (10/2 Jin). 점수를 고르는 동안 화면 위에 붙어 있다. */}
            <div className="sticky top-1 z-20">
              <StatRadar theme={theme} stats={stats} base={radarBase} />
            </div>
            {bodyPartsFor(theme).map((part) => (
              <div key={part.key} className="bg-slate-800 rounded-xl px-4 py-3">
                {/* Jin 10/1: 설명을 조금 크고 두껍게 */}
                <div className="text-[0.9375rem] mb-2">
                  <span className="font-bold">{part.label}</span>
                  <p className="text-slate-300 text-[0.8125rem] font-semibold mt-0.5" style={{ wordBreak: 'keep-all' }}>{part.hint}</p>
                </div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((v) => (
                    <button
                      key={v}
                      onClick={() => updatePart(part.key, v)}
                      className={`flex-1 py-2 rounded-lg font-bold ${
                        bodyParts[part.key] === v ? 'bg-emerald-500 text-slate-900' : 'bg-slate-700'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          )}

          <div className="flex flex-col gap-2">
            <p className="text-sm text-slate-400">{creature} 그림 사진</p>

            {/* capture 속성이 있으면 폰에서 카메라만 열립니다.
                미리 찍어둔 사진도 쓸 수 있도록 카메라용/앨범용 버튼을 따로 둡니다. */}
            <div className="flex gap-2">
              <button
                onClick={() => cameraInputRef.current?.click()}
                className="flex-1 bg-slate-800 py-3 rounded-xl font-semibold"
              >
                📷 사진 찍기
              </button>
              <button
                onClick={() => galleryInputRef.current?.click()}
                className="flex-1 bg-slate-800 py-3 rounded-xl font-semibold"
              >
                🖼️ 앨범에서 고르기
              </button>
            </div>

            {file && <p className="text-xs text-emerald-400">✓ {file.name}</p>}
          </div>

          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="선택한 그림" className="rounded-2xl w-full object-cover max-h-64" />
          )}

          <button
            onClick={handleConvert}
            disabled={loading || !previewUrl || attemptsLeft <= 0}
            className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-900 font-bold py-4 rounded-2xl text-lg"
          >
            {loading
              ? `${creature} 그리는 중... ${creatureEmoji}`
              : attempts.length === 0
              ? `${creature}으로 변신시키기`
              : `🔄 고친 대로 다시 만들기 (${attemptsLeft}번 남음)`}
          </button>
          {/* 한도를 다 쓴 뒤 설정만 고치러 들어오면 아무것도 못 하고 갇힙니다. 나가는 길을 알려줍니다. */}
          {attemptsLeft <= 0 && (
            <p className="text-xs text-slate-400 text-center">
              {single ? '그림은 한 번만 만들 수 있어. 설정만 고치고 저장해줘!' : '다시 만들기를 다 썼어. 그림 사진을 다시 찍으면 또 만들 수 있어!'}
            </p>
          )}
        </>
      )}

      {error && <p className="text-red-400 text-sm text-center">{error}</p>}

      {result && !editing && (
        <div className="flex flex-col gap-4 items-center">
          {/* 저장하기 전부터 **완성될 카드 그대로** 보여줍니다 (2026-09-29, Jin 요청).
              전에는 여기가 밋밋한 그림 + 막대였다가 저장하면 갑자기 카드가 떠서 흐름이 끊겼습니다.
              여기서부터 카드로 보여주면 아이 입장에서 "내 카드를 뽑는 중"이 됩니다. */}
          <div className="relative w-full">
            <InsectCard
              data={{
                nickname: insectName.trim() || player?.display_name || `내 ${creature}`,
                ownerName: player?.display_name ?? null,
                species: savedSpecies,
                origin,
                stats,
                level: 1, // 아직 저장 전이라 항상 1레벨입니다. 배틀을 해야 올라갑니다.
                image: result.image,
                mime: result.mime,
                ticketCode: player?.ticket_code ?? null,
                qrPin: readTicketPin(player?.ticket_code),
                // 지금 만드는 것이 몇 번째인지. 5만원·10만원은 첫 카드부터 금색·다이아.
                visit: effectiveVisit(savedCount + 1, tierForPlayer(player).card),
              }}
            />
            {/* 다시 만드는 동안에도 지금 카드를 계속 보여줍니다.
                화면을 비워버리면 아이는 방금 것이 사라진 줄 압니다. */}
            {loading && (
              <div className="absolute inset-0 rounded-2xl bg-slate-950/75 flex items-center justify-center text-sm font-bold">
                새로 그리는 중... 🐝
              </div>
            )}
          </div>

          {/* 여러 번 만들었으면 전부 남겨두고 고르게 합니다. */}
          {attempts.length > 1 && (
            <div className="w-full">
              <p className="text-xs text-slate-400 mb-2 text-center">
                마음에 드는 걸 눌러서 골라줘! (고른 걸로 저장돼)
              </p>
              <div className="flex gap-2 justify-center">
                {attempts.map((item, i) => (
                  <button
                    key={i}
                    onClick={() => setPicked(i)}
                    className={`rounded-xl overflow-hidden border-2 ${
                      picked === i ? 'border-sky-400' : 'border-slate-700 opacity-60'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:${item.mime};base64,${item.image}`}
                      alt={`${i + 1}번째 ${creature}`}
                      className="w-20 h-20 object-contain bg-slate-800"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 능력치는 카드 안에 이미 들어 있어 여기서 또 보여주지 않습니다. */}
          {/* 마음에 안 들면 같은 그림·같은 설정으로 한 번 더 만듭니다.
              능력치는 표시한 값에서 나오므로 다시 만들어도 바뀌지 않습니다. 그림만 새로 나옵니다. */}
          {attemptsLeft > 0 ? (
            <button
              onClick={handleConvert}
              disabled={loading || saving}
              className="w-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-900 font-bold py-3 rounded-2xl"
            >
              {loading ? '새로 그리는 중... 🐝' : `🔄 마음에 안 들면 다시 만들기 (${attemptsLeft}번 남음)`}
            </button>
          ) : single ? null : (
            <p className="text-xs text-slate-400 text-center">
              다시 만들기는 여기까지야. 위에서 제일 마음에 드는 걸 골라줘!
            </p>
          )}

          {/* 🐣 어린이모드 + 한 번만(무제한)이면 고칠 게 없다 → 막다른 길이라 숨김 */}
          {!(kid && single) && (
          <button
            onClick={() => {
              setEditing(true);
              setError('');
            }}
            disabled={loading || saving}
            className="w-full border border-slate-600 text-slate-300 disabled:opacity-50 font-semibold py-2.5 rounded-2xl text-sm"
          >
            ✏️ 색깔·종류 고쳐서 만들기
          </button>
          )}

          <button
            onClick={handleSave}
            disabled={saving || loading}
            className="w-full bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-900 font-bold py-4 rounded-2xl text-lg"
          >
            {saving ? '저장 중...' : exp ? `이 ${creature}으로 저장하기` : `이 ${creature}으로 저장하고 놀러 가기!`}
          </button>
        </div>
      )}
    </main>
  );
}

// 색깔·느낌 고르기 버튼 — 12/6 Jin "글씨가 너무 안 보여, 10% 키우고 두껍게" (0.875 → 0.9625rem, semibold → bold)
function PickButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-xl py-2 text-[0.9625rem] font-bold ${
        active ? 'bg-fuchsia-500 text-slate-900' : 'bg-slate-800'
      }`}
    >
      {label}
    </button>
  );
}

function StatBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-slate-800 rounded-xl px-3 py-2">
      <div className="flex justify-between">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="mt-1 h-2 bg-slate-700 rounded-full overflow-hidden">
        <div className="h-full bg-emerald-400" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/** 눈에 잘 띄는 "+10%" / "−5%" 조각 */
function Delta({ label, value }: { label: string; value: number }) {
  if (!value) return null;
  const up = value > 0;
  return (
    <span
      className={`inline-block rounded-md px-2.5 py-1 text-sm font-bold ${
        up ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
      }`}
    >
      {label} {up ? '+' : '−'}
      {Math.abs(value)}%
    </span>
  );
}

/** 출신지를 누르면 아래에 뜨는 설명: 이야기 + 능력치 변화 + 상성 */
function OriginExplain({ origin, theme }: { origin: EnvironmentKey; theme: Theme }) {
  const me = ENVIRONMENTS.find((e) => e.key === origin);
  const effect = ORIGIN_EFFECTS[origin];
  if (!me || !effect) return null;
  const beats = ENVIRONMENTS.find((e) => e.key === effect.beats);
  const loserKey = weakTo(origin);
  const loses = ENVIRONMENTS.find((e) => e.key === loserKey);
  return (
    // Jin 10/1: 부모님이 같이 읽으니 2배쯤 크게
    <div className="mt-3 bg-slate-800/60 border border-sky-500/30 rounded-2xl p-4 text-base" style={{ wordBreak: 'keep-all' }}>
      <p className="font-black text-xl">
        {me.emoji} {me.label}
      </p>
      <p className="mt-2 text-base leading-relaxed text-slate-200">{originStoryFor(origin, theme)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Delta label="HP" value={effect.hp} />
        <Delta label="수비력" value={effect.def} />
        <Delta label="필살기 회피력" value={effect.eva} />
      </div>
      <div className="mt-3 flex flex-col gap-1.5 text-base font-semibold">
        {beats ? (
          <p className="text-emerald-300">
            💪 {beats.emoji} {beats.label}한테 강해! <span className="text-slate-400">{effect.beatsWhy}</span>
          </p>
        ) : null}
        {loses ? (
          <p className="text-rose-300">
            😣 {loses.emoji} {loses.label}한테 약해! <span className="text-slate-400">{ORIGIN_EFFECTS[loses.key].beatsWhy}</span>
          </p>
        ) : null}
        {!beats && !loses && (
          <p className="text-slate-300">⚖️ 상성이 없어! 누구한테도 강하지도 약하지도 않은 든든한 선택이야.</p>
        )}
      </div>
    </div>
  );
}

/** 성장단계를 누르면 아래에 뜨는 설명 */
function AgeExplain({ ageStage, theme }: { ageStage: AgeStageKey; theme: Theme }) {
  const stage = ageStagesFor(theme).find((s) => s.key === ageStage);
  if (!stage) return null;
  const changes = [stage.hp, stage.atk, stage.def, stage.eva].some((v) => v !== 0);
  return (
    // Jin 10/1: 2배쯤 크게
    <div className="mt-3 bg-slate-800/60 border border-sky-500/30 rounded-2xl p-4 text-base" style={{ wordBreak: 'keep-all' }}>
      <p className="font-black text-xl">{stage.label}</p>
      <p className="mt-2 text-base leading-relaxed text-slate-200">{stage.story}</p>
      {changes && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Delta label="HP" value={stage.hp} />
          <Delta label="공격력" value={stage.atk} />
          <Delta label="수비력" value={stage.def} />
          <Delta label="필살기 회피력" value={stage.eva} />
        </div>
      )}
    </div>
  );
}

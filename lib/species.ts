// 곤충 종류 목록과 "이 종은 이렇게 생겨야 한다"는 규칙입니다.
//
// AI에게 그냥 "멋있게 그려줘"라고만 하면 사슴벌레 턱을 4개 그리는 식으로 실제와 다르게 그립니다.
// 곤충 행사에 오는 아이들은 곤충을 잘 알기 때문에 이런 오류를 금방 알아챕니다.
// 그래서 종류별 생김새 규칙을 아래에 적어두고, 이미지 생성 프롬프트에 그대로 넣습니다.
//
// 이 목록은 인쇄용 종이(/print)의 마킹 항목과 앱 화면(/upload)에 동시에 쓰입니다.
// 여기만 고치면 종이·앱·AI 프롬프트가 한꺼번에 맞춰집니다.
//
// 2026-09-18 확정: 사슴벌레를 종별로 쪼개는 대신 곤충의 종류 자체를 넓혔습니다.
// (사장님 판단: "사슴벌레를 세분화하기보다 곤충 종류를 늘리는 게 낫다")

import { IS_DINO, type Theme } from './theme';

export interface SpeciesOption {
  key: string;
  label: string;
  // 이미지 생성 AI에게 전달할 생김새 규칙
  anatomy: string;
  // 이 종이 실제로 가진 날개 수. "특별 진화"에서 더 그렸는지 판단하는 기준점입니다.
  // 나비·벌·사마귀는 원래 날개가 4장이라 4장을 그려도 진화가 아닙니다.
  normalWings: number;
  // 강조할 때 "머리" 를 뭐라고 부를지. 예전엔 모든 곤충에 "머리(턱)" 이라 써서
  // 나비에게도 큰 집게 턱이 생겼다 (2026-10-02 Jin 실측: 나비 얼굴이 사슴벌레).
  head: string;
  // 이 곤충에게 **그리면 안 되는** 다른 곤충의 특징. 아이 그림이 다른 곤충처럼 보여도 큰 생김새는 이 종을 따른다.
  forbid: string;
}

export const INSECT_SPECIES: SpeciesOption[] = [
  {
    key: 'rhino',
    label: '장수풍뎅이',
    normalWings: 2,
    head: '머리(뿔)',
    forbid: '사슴벌레 같은 집게 모양 큰턱은 그리지 마라.',
    anatomy:
      '머리 위쪽에 끝이 Y자로 갈라진 큰 뿔이 1개, 가슴등판에 앞으로 굽은 작은 뿔이 1개 있다. ' +
      '집게 모양의 큰턱은 없다. 몸은 광택 있는 짙은 갈색이며 두껍고 단단하다. 딱지날개 한 쌍으로 덮여 있다.',
  },
  {
    key: 'stag',
    label: '사슴벌레',
    normalWings: 2,
    head: '머리(큰턱)',
    forbid: '장수풍뎅이 같은 뿔은 그리지 마라.',
    anatomy:
      '집게 모양의 큰턱이 좌우에 하나씩, 정확히 2개 있고 안쪽으로 굽어 있다. ' +
      '몸은 위아래로 납작하고 단단하며 광택 나는 검은색 또는 적갈색이다. 딱지날개 한 쌍으로 덮여 있다.',
  },
  {
    key: 'mantis',
    label: '사마귀',
    normalWings: 4,
    head: '낫 모양 앞다리',
    forbid: '사슴벌레 같은 집게 큰턱, 장수풍뎅이 뿔, 딱정벌레 같은 딱지날개·두꺼운 껍데기 몸은 그리지 마라.',
    anatomy:
      '앞다리 한 쌍이 낫처럼 크게 굽어 있고 안쪽에 가시가 줄지어 나 있다. ' +
      '머리는 역삼각형이고 겹눈이 크며, 목이 가늘어 머리를 좌우로 돌릴 수 있다. ' +
      '더듬이는 가늘고 길다. 몸은 가늘고 길쭉하며 초록색 또는 갈색이다. 날개는 두 쌍(4장)이다.',
  },
  {
    key: 'bee',
    label: '벌',
    normalWings: 4,
    head: '머리(겹눈)',
    forbid: '사슴벌레 같은 집게 큰턱, 뿔, 딱정벌레 같은 딱지날개·두꺼운 껍데기 몸은 그리지 마라. 날개는 얇고 투명한 벌 날개다.',
    anatomy:
      '머리·가슴·배가 뚜렷하게 나뉘고 배와 가슴 사이가 잘록하다. ' +
      '날개는 얇고 투명하며 두 쌍(4장)이다. 배에는 노란색과 검은색 줄무늬가 있고 끝에 침이 있다. ' +
      '몸 전체에 잔털이 많다.',
  },
  {
    key: 'butterfly',
    label: '나비',
    normalWings: 4,
    head: '머리(더듬이)',
    forbid: '사슴벌레 같은 집게 큰턱, 뿔, 날카로운 이빨, 딱정벌레 같은 딱지날개·두꺼운 껍데기 몸은 절대 그리지 마라. 얼굴은 나비 얼굴(큰 겹눈, 끝이 볼록한 더듬이, 돌돌 말린 빨대 입)이고 몸통은 가늘다.',
    anatomy:
      '날개가 두 쌍(4장)으로 크고 넓으며, 비늘가루로 덮인 화려한 무늬가 있다. ' +
      '더듬이 끝이 곤봉처럼 볼록하다. 입은 돌돌 말린 빨대 모양이다. 몸통은 가늘다.',
  },
  {
    key: 'other',
    label: '기타 곤충',
    normalWings: 2,
    head: '머리',
    forbid: '',
    anatomy: '',
  },
];

// 🦖 공룡 버전 종류 (2026-12-09 Jin: "제일 유명한 종류 약 10가지 + 기타로 다른 공룡")
// key 는 필살기(lib/special-moves.ts)와 1:1. 'other' 는 곤충과 같은 키(기타 = 직접 적기)라 필살기도 같은 웅크리기.
// ⚠️ 프테라노돈은 일부러 뺐다 — 우리 어려운 퀴즈에 "프테라노돈은 공룡이 아니다(익룡)" 문제가 있다.
// normalWings 는 공룡에겐 의미가 없다(특별 진화 칸을 안 씀). 계산이 깨지지 않게 2 로 둔다.
export const DINO_SPECIES: SpeciesOption[] = [
  {
    key: 'trex',
    label: '티라노사우루스',
    normalWings: 2,
    head: '머리(큰 이빨 턱)',
    forbid: '뿔·등판·날개는 그리지 마라. 앞발을 크게 그리지 마라.',
    anatomy:
      '두 다리로 서서 걷는 거대한 육식공룡이다. 머리가 아주 크고 턱이 두꺼우며 날카로운 이빨이 가득하다. ' +
      '앞발은 몸에 비해 아주 짧고 발가락이 2개다. 뒷다리는 굵고 튼튼하며 꼬리는 길고 굵어 균형을 잡는다.',
  },
  {
    key: 'triceratops',
    label: '트리케라톱스',
    normalWings: 2,
    head: '머리(뿔 3개와 목 방패)',
    forbid: '등에 판이나 가시를 그리지 마라. 두 다리로 서게 그리지 마라.',
    anatomy:
      '네 다리로 걷는 초식공룡이다. 눈 위에 긴 뿔 2개, 코 위에 짧은 뿔 1개 — 뿔이 모두 3개다. ' +
      '머리 뒤에 커다란 뼈 방패(프릴)가 목을 덮는다. 입은 앵무새 부리처럼 생겼다. 몸은 크고 튼튼하다.',
  },
  {
    key: 'spino',
    label: '스피노사우루스',
    normalWings: 2,
    head: '머리(악어 같은 긴 주둥이)',
    forbid: '뿔이나 목 방패는 그리지 마라.',
    anatomy:
      '등에 돛처럼 생긴 커다란 등지느러미(돛)가 있는 거대한 육식공룡이다. 주둥이가 악어처럼 길고 가늘며 원뿔 모양 이빨이 있다. ' +
      '물가에 살며 물고기를 잡아먹었다. 꼬리는 길고 납작해 헤엄치기 좋다.',
  },
  {
    key: 'raptor',
    label: '벨로키랍토르',
    normalWings: 2,
    head: '머리(날카로운 이빨)',
    forbid: '거대하게 그리지 마라. 뿔·등판은 그리지 마라.',
    anatomy:
      '두 다리로 빠르게 달리는 작고 날렵한 육식공룡이다. 뒷발 둘째 발가락에 낫 모양의 큰 갈고리 발톱이 있다. ' +
      '몸에 깃털이 있고, 앞발이 길며 꼬리는 길고 곧게 뻗어 있다. 주둥이가 길고 좁다.',
  },
  {
    key: 'allo',
    label: '알로사우루스',
    normalWings: 2,
    head: '머리(눈 위 작은 뿔 돌기)',
    forbid: '등에 돛이나 판을 그리지 마라.',
    anatomy:
      '두 다리로 걷는 큰 육식공룡이다. 눈 위에 작은 뿔 같은 돌기가 하나씩 있다. 머리는 길고 날카로운 이빨이 많다. ' +
      '앞발은 티라노사우루스보다 길고 발가락이 3개이며 큰 발톱이 있다. 꼬리는 길다.',
  },
  {
    key: 'pachy',
    label: '파키케팔로사우루스',
    normalWings: 2,
    head: '돌처럼 두꺼운 둥근 머리',
    forbid: '큰 이빨 턱이나 등판은 그리지 마라.',
    anatomy:
      '두 다리로 걷는 초식공룡이다. 머리 꼭대기가 돔처럼 둥글고 아주 두꺼운 뼈로 되어 있으며 둘레에 작은 돌기가 있다. ' +
      '박치기를 하는 공룡으로 유명하다. 꼬리는 길고 몸은 중간 크기다.',
  },
  {
    key: 'ankylo',
    label: '안킬로사우루스',
    normalWings: 2,
    head: '머리(뿔 달린 갑옷)',
    forbid: '두 다리로 서게 그리지 마라. 등에 돛을 그리지 마라.',
    anatomy:
      '네 다리로 걷는 낮고 넓적한 초식공룡이다. 등 전체가 뼈 갑옷 판과 돌기로 덮여 있다. ' +
      '꼬리 끝에 커다란 뼈 곤봉(망치)이 있다. 머리도 단단한 갑옷으로 덮여 있다.',
  },
  {
    key: 'stego',
    label: '스테고사우루스',
    normalWings: 2,
    head: '머리(작은 머리)',
    forbid: '머리에 뿔이나 목 방패를 그리지 마라.',
    anatomy:
      '네 다리로 걷는 초식공룡이다. 등에 오각형 뼈판이 두 줄로 엇갈려 솟아 있다. ' +
      '꼬리 끝에 긴 가시가 4개 있다. 머리는 몸에 비해 아주 작고, 뒷다리가 앞다리보다 길다.',
  },
  {
    key: 'brachio',
    label: '브라키오사우루스',
    normalWings: 2,
    head: '머리(높이 솟은 작은 머리)',
    forbid: '큰 이빨 턱이나 뿔·등판은 그리지 마라.',
    anatomy:
      '네 다리로 걷는 아주 거대한 초식공룡이다. 목이 아주 길게 위로 솟아 있고 머리는 작다. ' +
      '앞다리가 뒷다리보다 길어서 어깨가 높다. 꼬리는 목보다 짧다.',
  },
  {
    key: 'para',
    label: '파라사우롤로푸스',
    normalWings: 2,
    head: '머리(뒤로 뻗은 긴 볏)',
    forbid: '큰 이빨 턱이나 뿔·등판은 그리지 마라.',
    anatomy:
      '초식공룡(오리주둥이 공룡)이다. 머리 뒤로 길게 뻗은 관 모양 볏이 있어 나팔처럼 소리를 냈다. ' +
      '입은 오리 부리처럼 넓적하다. 두 다리와 네 다리를 오가며 걷고 꼬리가 길다.',
  },
  {
    key: 'other',
    label: '기타 공룡',
    normalWings: 2,
    head: '머리',
    forbid: '',
    anatomy: '',
  },
];

/** 지금 주제의 종류 목록 (화면·종이·AI 프롬프트가 쓰는 것) */
export const SPECIES: SpeciesOption[] = IS_DINO ? DINO_SPECIES : INSECT_SPECIES;
/** 고른 주제의 종류 목록 (12/10 — 만들기 화면에서 공룡/곤충을 바꿀 수 있게) */
export function speciesFor(theme: Theme): SpeciesOption[] {
  return theme === 'dino' ? DINO_SPECIES : INSECT_SPECIES;
}
/** 고른 주제 목록에서 key → 이름 ('other' 는 주제마다 '기타 공룡'/'기타 곤충') */
export function speciesLabelFor(key: string, theme: Theme): string {
  return speciesFor(theme).find((item) => item.key === key)?.label ?? speciesLabel(key);
}
/** 다른 주제 목록 — 옛 기록(공룡 버전에서 보는 곤충 등)을 찾을 때만 */
const OTHER_SPECIES: SpeciesOption[] = IS_DINO ? INSECT_SPECIES : DINO_SPECIES;

// 아이가 "특별 진화"로 개수를 직접 지정하지 않은 부위에 적용되는 기본 규칙입니다.
//
// 아이가 상상해서 턱을 4개 그렸다면 그건 그대로 살립니다(lib/mutations.ts).
// 다만 아무 지정이 없는 부위까지 AI가 마음대로 늘리면 "멋있게"를 핑계로
// 아무 곤충이나 그려버리므로, 지정 없는 부위는 실제 곤충대로 그리게 합니다.
//
// 종마다 다른 부위(큰턱·날개 개수)는 여기 넣지 않고 위 anatomy 에만 적습니다.
// 여기에 "큰턱은 2개"를 넣으면 나비·벌에게도 큰턱을 그리라는 말이 되어 버립니다.
export const INSECT_ANATOMY_RULES = [
  '아래는 아이가 개수를 따로 지정하지 않은 부위에만 적용된다.',
  '다리는 가슴에서 나온 3쌍, 6개로 그린다.',
  '더듬이는 2개(한 쌍)로 그린다.',
  '눈은 2개다.',
  '몸은 머리·가슴·배 세 부분으로 나뉜다.',
  '지정이 없는 부위를 멋있게 보이려고 임의로 늘리지 마라.',
].join(' ');

// 🦖 공룡 버전: 아이가 따로 지정하지 않은 부위의 기본 규칙
export const DINO_ANATOMY_RULES = [
  '아래는 아이가 따로 지정하지 않은 부위에만 적용된다.',
  '공룡은 곤충이 아니다. 곤충의 더듬이·겹눈·곤충 날개·6개 다리를 절대 그리지 마라.',
  '다리는 4개(두 발로 서는 공룡은 뒷다리 2개 + 앞발 2개)다.',
  '눈은 2개이고 몸은 비늘 피부(벨로키랍토르는 깃털)로 덮여 있다. 꼬리가 있다.',
  '지정이 없는 부위를 멋있게 보이려고 임의로 늘리지 마라.',
].join(' ');

/** 지금 주제의 기본 생김새 규칙 */
export const ANATOMY_RULES = IS_DINO ? DINO_ANATOMY_RULES : INSECT_ANATOMY_RULES;
export function anatomyRulesFor(theme: Theme): string {
  return theme === 'dino' ? DINO_ANATOMY_RULES : INSECT_ANATOMY_RULES;
}

export function speciesLabel(key: string | null | undefined): string {
  if (!key) return '';
  return (
    SPECIES.find((item) => item.key === key)?.label ??
    OTHER_SPECIES.find((item) => item.key === key)?.label ??
    key
  );
}

// 화면에서 넘어온 값이 키(rhino)든 이름(장수풍뎅이)이든 모두 찾아줍니다.
export function findSpecies(value: string | null | undefined): SpeciesOption | null {
  if (!value) return null;
  const trimmed = value.trim();
  // 지금 주제 목록을 먼저, 그다음 다른 주제 목록 (공룡 버전에서도 옛 곤충 기록의 필살기·소리가 맞게).
  return (
    SPECIES.find((item) => item.key === trimmed) ??
    SPECIES.find((item) => item.label === trimmed) ??
    OTHER_SPECIES.find((item) => item.label === trimmed) ??
    OTHER_SPECIES.find((item) => item.key === trimmed) ??
    null
  );
}

/**
 * 이 종류가 공룡인가? (12/11 Jin — 공룡이면 🍯 수액 연타 대신 🥚 공룡 알 깨우기)
 * 공룡 목록(key·이름)에 있으면 공룡, 곤충 목록에 있으면 곤충.
 * 둘 다 아니면(기타 + 직접 적은 이름 "기가노토사우루스") 이름에 '공룡'·'사우루스' 가 있으면 공룡, 그 밖엔 지금 주제를 따른다.
 */
export function isDinoSpecies(value: string | null | undefined): boolean {
  const v = (value ?? '').trim();
  if (!v) return IS_DINO;
  if (DINO_SPECIES.some((s) => s.key === v || s.label === v)) return true;
  if (INSECT_SPECIES.some((s) => s.key === v || s.label === v)) return false;
  if (/공룡|사우루스|랍토르|돈$/.test(v)) return true;
  return IS_DINO;
}

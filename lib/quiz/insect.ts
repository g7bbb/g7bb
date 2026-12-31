// 🧠 곤충 주제 퀴즈 (2026-12-04 Jin, 부산 "G7BB 퀴즈배틀"부터)
//
// 뼈대·주제 분리 원칙: 퀴즈 화면(app/quiz/*)은 어느 주제에나 쓰고, **문제는 주제별 파일**에 둔다.
// 공룡·어류… 버전을 만들면 lib/quiz/dino.ts 처럼 같은 모양으로 하나 더 만들면 된다.
// ⚠️ 정답·설명은 Jin(또는 전문 선생님)이 검수한 것만 쓴다. 설명 문장(explain)은 Claude 초안 — Jin 확인 필요.
//
// 🔁 12/4 Jin: 게임 한 판 흐름에 퀴즈 3번 —
//   ① 시작 퀴즈(처음 온 아이는 이름·설문 뒤, 다음 게임부터는 랭킹 도전 시작 때) · ② 1판 뒤 · ③ 3판 뒤 **마지막 퀴즈(어려움)**
//   → 마지막 퀴즈를 맞추면 **한 판 더**. ①②는 QUIZ_EASY, ③은 QUIZ_HARD 에서 낸다 (같은 아이에게 되도록 안 겹치게).
//   정답 자리는 1·2·3번에 고르게 나눴다 (Jin "정답이 한 번호에 몰리지 않게").

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  /** 정답 번호 (0부터) */
  answer: number;
  /** 답을 고른 뒤 보여주는 한두 줄 */
  explain: string;
  /** 특정 오답을 골랐을 때 덧붙이는 말 (선택) */
  wrongNote?: Record<number, string>;
}

/** 🚪 Jin 이 낸 시작 문제 2개 ("곤충을 조금이라도 아는지" 알아보기, Jin 문항 그대로) */
export const ENTRY_QUIZ: QuizQuestion[] = [
  {
    id: 'what-is-insect',
    question: '곤충이란 뭘까??',
    options: ['머리·가슴·배로 나뉘어지고 다리가 6개인 귀요미', '지네', '거미'],
    answer: 0,
    explain: '곤충은 몸이 머리·가슴·배 3부분으로 나뉘고 다리가 6개야! 지네는 다리가 아주 많고, 거미는 다리가 8개라서 곤충이 아니야.',
    wrongNote: { 2: '거미는 몸이 2부분(머리가슴·배)이고 다리가 8개야. 곤충이랑 비슷해 보이지만 다른 친구야!' },
  },
  {
    id: 'stag-vs-rhino',
    question: '사슴벌레와 장수풍뎅이는 뭐가 달라?',
    options: ['눈 갯수가 달라', '다리 갯수가 달라', '턱이랑 뿔이 있는게 달라'],
    answer: 2,
    explain: '사슴벌레는 집게 같은 큰 턱, 장수풍뎅이는 머리에 멋진 뿔이 있어! (둘 다 다리는 6개야)',
  },
];

/** 🙂 기본 퀴즈 (시작 · 1판 뒤) — Jin 문제 2개 + 곤충·공룡 18개 = 20. 정답 1번 7개 · 2번 6개 · 3번 7개 */
export const QUIZ_EASY: QuizQuestion[] = [
  ...ENTRY_QUIZ,
  {
    id: 'legs-on-thorax',
    question: '곤충의 다리 6개는 몸의 어디에 붙어 있을까?',
    options: ['머리', '배', '가슴'],
    answer: 2,
    explain: '다리 6개는 전부 가슴에 붙어 있어! 날개도 가슴에 붙어 있지.',
  },
  {
    id: 'butterfly-pupa',
    question: '나비 애벌레는 어른 나비가 되기 전에 무엇이 될까?',
    options: ['번데기', '올챙이', '다시 알'],
    answer: 0,
    explain: '알 → 애벌레 → 번데기 → 어른 나비! 번데기 안에서 몸이 완전히 바뀌어.',
  },
  {
    id: 'rhino-horn',
    question: '장수풍뎅이의 멋진 뿔은 누구에게 있을까?',
    options: ['암컷에게만', '수컷에게만', '수컷·암컷 모두'],
    answer: 1,
    explain: '뿔은 수컷만 있어! 암컷은 뿔이 없고 몸이 더 둥글둥글해.',
  },
  {
    id: 'firefly-light',
    question: '반딧불이는 왜 반짝반짝 빛을 낼까?',
    options: ['몸이 뜨거워서', '짝에게 신호를 보내려고', '전기를 먹어서'],
    answer: 1,
    explain: '반딧불이는 빛을 깜빡여서 짝을 찾아! 이 빛은 뜨겁지 않은 \'차가운 빛\'이야.',
  },
  {
    id: 'dragonfly-eyes',
    question: '잠자리의 커다란 눈은 무엇으로 되어 있을까?',
    options: ['커다란 눈 1개', '투명한 껍데기만', '아주 작은 눈 수만 개가 모인 겹눈'],
    answer: 2,
    explain: '작은 눈이 수만 개나 모여 있어서 거의 모든 방향을 한꺼번에 볼 수 있어!',
  },
  {
    id: 'cicada-underground',
    question: '매미 애벌레는 어른 매미가 되기 전에 어디에서 오래 살까?',
    options: ['물속', '땅속', '구름 위'],
    answer: 1,
    explain: '땅속에서 나무뿌리 즙을 먹으며 몇 년 동안 살다가 밖으로 나와 어른 매미가 돼!',
  },
  {
    id: 'insects-first',
    question: '곤충과 공룡, 누가 지구에 먼저 나타났을까?',
    options: ['공룡', '둘이 같은 날', '곤충'],
    answer: 2,
    explain: '곤충은 약 4억 년 전, 공룡은 약 2억 3천만 년 전에 나타났어. 곤충이 대선배야!',
  },
  {
    id: 'meganeura',
    question: '공룡보다도 옛날에 살았던 큰 잠자리 \'메가네우라\'. 날개를 쫙 펴면 얼마나 컸을까?',
    options: ['어른 팔 하나 길이쯤 (약 70cm)', '손가락만큼', '버스만큼'],
    answer: 0,
    explain: '지금 잠자리보다 훨씬 커서 날개를 펴면 70cm 정도였어. 아주 옛날(약 3억 년 전) 이야기야!',
  },
  {
    id: 'birds-are-dinos',
    question: '지금 살아 있는 동물 중에서 공룡의 후손은 누구일까?',
    options: ['고양이', '새', '개구리'],
    answer: 1,
    explain: '과학자들은 새가 공룡에서 나왔다고 봐. 마당의 참새도 공룡의 먼 친척이야!',
  },
  {
    id: 'triceratops-horns',
    question: '\'트리케라톱스\'는 \'뿔이 ○개 있는 얼굴\'이라는 뜻이야. 뿔은 몇 개일까?',
    options: ['3개', '1개', '10개'],
    answer: 0,
    explain: '눈 위에 긴 뿔 2개, 코 위에 짧은 뿔 1개, 그래서 3개야!',
  },
  // 🦖 12/4 Jin "쉬운 공룡 문제 3개 더"
  {
    id: 'what-is-fossil',
    question: '공룡의 뼈·알·발자국이 아주 오랜 세월 돌처럼 굳어서 남은 것을 뭐라고 부를까?',
    options: ['화석', '보석', '조개껍데기'],
    answer: 0,
    explain: '돌처럼 굳어 남은 옛날 생물의 흔적을 화석이라고 해. 화석 덕분에 공룡이 어떻게 생겼는지 알 수 있어!',
  },
  {
    id: 'long-neck',
    question: '목이 아주 길어서 높은 나뭇잎을 먹던 커다란 공룡은 누구일까?',
    options: ['티라노사우루스', '브라키오사우루스', '벨로키랍토르'],
    answer: 1,
    explain: '브라키오사우루스는 긴 목으로 높은 나뭇잎을 먹던 초식 공룡이야. 티라노사우루스·벨로키랍토르는 고기를 먹었어!',
  },
  {
    id: 'dino-eggs',
    question: '공룡은 아기를 어떻게 낳았을까?',
    options: ['새끼를 그대로 낳았어', '씨앗에서 자랐어', '알을 낳았어'],
    answer: 2,
    explain: '공룡은 알을 낳았어! 공룡 알 화석도 세계 곳곳에서 많이 발견됐어.',
  },
  // ➕ 12/6 Jin "다시 온 친구에게 같은 퀴즈가 안 나가게, 비슷한 수준으로 5문제 더" (곤충 4 + 공룡 1, 설명은 Claude 초안 — Jin 확인)
  {
    id: 'ant-trail',
    question: '개미들은 왜 줄을 지어 같은 길로 다닐까?',
    options: ['먼저 간 개미가 남긴 냄새를 따라가서', '줄넘기 놀이를 해서', '눈이 아주 좋아서'],
    answer: 0,
    explain: '개미는 몸에서 나오는 냄새(페로몬)로 길을 표시해. 친구들이 그 냄새 길을 따라 줄지어 다니는 거야!',
  },
  {
    id: 'bee-nectar',
    question: '꿀벌은 꽃에서 무엇을 모아 꿀을 만들까?',
    options: ['꽃잎', '꽃 속의 달콤한 즙(꽃꿀)', '아침 이슬'],
    answer: 1,
    explain: '꽃 속 달콤한 즙(꽃꿀)을 모아 벌집에서 꿀로 만들어. 꽃가루는 따로 모아서 아기 벌들의 먹이로 써!',
  },
  {
    id: 'ladybug-aphid',
    question: '칠성무당벌레가 아주 좋아하는 먹이는 뭘까?',
    options: ['나뭇잎', '모래', '진딧물'],
    answer: 2,
    explain: '칠성무당벌레는 식물에 붙어 즙을 빨아먹는 진딧물을 잡아먹어. 그래서 농부들이 아주 좋아하는 곤충이야!',
  },
  {
    id: 'water-strider',
    question: '물 위를 미끄러지듯 걸어 다니는 곤충은 누구일까?',
    options: ['메뚜기', '나비', '소금쟁이'],
    answer: 2,
    explain: '소금쟁이는 다리 끝의 아주 가는 털이 물을 밀어내서, 물에 빠지지 않고 물 위를 걸어 다녀!',
  },
  {
    id: 'saurus-meaning',
    question: '공룡 이름 끝에 자주 붙는 \'사우루스\'는 무슨 뜻일까?',
    options: ['도마뱀', '물고기', '새'],
    answer: 0,
    explain: '\'사우루스\'는 옛날 그리스 말로 \'도마뱀\'이라는 뜻이야. 그래서 브라키오사우루스·티라노사우루스처럼 이름에 많이 붙어!',
  },
];

/** 🔥 마지막 퀴즈 (3판 뒤, 맞추면 한 판 더) — 기본보다 조금 어렵게, 곤충 5 + 공룡 8. 정답 1번 4개 · 2번 5개 · 3번 4개 */
export const QUIZ_HARD: QuizQuestion[] = [
  {
    id: 'exoskeleton',
    question: '곤충은 몸 안에 뼈가 없어. 그럼 무엇이 몸을 단단하게 지켜줄까?',
    options: ['몸 안의 물주머니', '몸 밖의 단단한 껍데기 (외골격)', '보송보송한 털'],
    answer: 1,
    explain: '곤충은 몸 바깥의 단단한 껍데기(외골격)가 갑옷처럼 몸을 지켜줘! 그래서 자랄 때는 껍질을 벗는 \'허물벗기\'를 해.',
  },
  {
    id: 'dragonfly-nymph',
    question: '잠자리 애벌레(학배기)는 어디에서 살까?',
    options: ['물속', '땅속', '나무 꼭대기'],
    answer: 0,
    explain: '잠자리 애벌레는 연못·개울 물속에서 살면서 작은 물속 동물을 잡아먹어. 다 자라면 물 밖으로 나와 날개를 펴!',
  },
  {
    id: 'no-pupa',
    question: '다음 중 번데기 시기가 없는 곤충은 누구일까?',
    options: ['나비', '장수풍뎅이', '메뚜기'],
    answer: 2,
    explain: '메뚜기는 알 → 애벌레 → 어른으로 번데기 없이 자라 (안갖춘탈바꿈). 나비·장수풍뎅이는 번데기를 거쳐 (갖춘탈바꿈)!',
  },
  {
    id: 'antenna-smell',
    question: '곤충은 주로 어디로 냄새를 맡을까?',
    options: ['다리', '날개', '더듬이'],
    answer: 2,
    explain: '곤충은 더듬이로 냄새를 맡아! 재미있게도 나비는 발로 맛을 볼 수 있어.',
  },
  {
    id: 'bee-dance',
    question: '꿀벌은 친구들에게 꽃이 있는 곳을 어떻게 알려줄까?',
    options: ['노래를 불러서', '엉덩이를 흔드는 춤을 춰서', '땅에 지도를 그려서'],
    answer: 1,
    explain: '꿀벌은 엉덩이를 흔들며 8자 모양으로 춤을 춰서 꽃까지의 방향과 거리를 알려줘!',
  },
  {
    id: 'archaeopteryx',
    question: '아주 오래된 새로 유명한 \'시조새\'는 지금의 새와 뭐가 달랐을까?',
    options: ['날개에 발톱이 있고 입에 이빨이 있었어', '다리가 6개였어', '물속에서만 살았어'],
    answer: 0,
    explain: '시조새는 깃털 달린 날개가 있었지만, 날개 끝에 발톱이 있고 입에 이빨이 있었어. 공룡과 새의 중간 모습이야!',
  },
  {
    id: 'trex-fingers',
    question: '티라노사우루스의 짧은 앞발에는 손가락이 몇 개 있었을까?',
    options: ['10개', '5개', '2개'],
    answer: 2,
    explain: '티라노사우루스는 몸은 엄청 큰데 앞발은 짧고, 손가락이 2개뿐이었어!',
  },
  {
    id: 'dino-extinction',
    question: '커다란 공룡들이 사라진 까닭으로 많은 과학자가 꼽는 것은 뭘까?',
    options: ['아주 큰 운석(소행성)이 지구에 부딪혀서', '사람들이 사냥해서', '공룡끼리 싸우다가'],
    answer: 0,
    explain: '약 6600만 년 전 아주 큰 운석이 지구에 부딪혀 날씨가 크게 바뀌었어. 사람은 그보다 훨씬 나중에 나타났어!',
  },
  // 🦖 12/4 Jin "어려운 공룡 문제도 섞어서 5개 더"
  {
    id: 'pteranodon',
    question: '하늘을 날던 \'프테라노돈\'은 공룡일까?',
    options: ['공룡이 맞아', '공룡이 아니라 하늘을 나는 파충류(익룡)야', '커다란 새야'],
    answer: 1,
    explain: '프테라노돈은 공룡과 같은 시대에 살았지만 공룡이 아니라 \'익룡\'이라는 하늘을 나는 파충류야!',
  },
  {
    id: 'stegosaurus-plates',
    question: '스테고사우루스의 등에 줄지어 솟아 있던 것은 뭘까?',
    options: ['날개', '지느러미', '커다란 뼈 판 (골판)'],
    answer: 2,
    explain: '스테고사우루스 등에는 커다란 뼈 판이 두 줄로 솟아 있고, 꼬리 끝에는 뾰족한 가시가 있었어!',
  },
  {
    id: 'mesozoic-periods',
    question: '공룡이 살던 때는 트라이아스기 → 쥐라기 → ○○기 로 나눠. ○○에 들어갈 말은?',
    options: ['백악기', '석기', '빙하기'],
    answer: 0,
    explain: '트라이아스기 → 쥐라기 → 백악기! 티라노사우루스와 트리케라톱스는 마지막 백악기에 살았어.',
  },
  {
    id: 'goseong-footprints',
    question: '우리나라에서 공룡 발자국 화석이 아주 많이 발견된 곳은 어디일까?',
    options: ['서울 남산', '경남 고성', '제주 한라산 꼭대기'],
    answer: 1,
    explain: '경남 고성 바닷가에는 공룡 발자국 화석이 아주 많아서 공룡 박물관도 있어. 부산에서도 가까워!',
  },
  {
    id: 'trex-vs-stego',
    question: '스테고사우루스와 티라노사우루스는 서로 만난 적이 있을까?',
    options: ['매일 만나서 싸웠어', '사는 시대가 아주 달라서 못 만났어', '둘은 같은 공룡이야'],
    answer: 1,
    explain: '스테고사우루스는 약 1억 5천만 년 전, 티라노사우루스는 약 6800만 년 전에 살았어. 8천만 년 넘게 차이가 나서 못 만났어!',
  },
];

/** 안 본 문제 중에서 하나 (다 봤으면 아무거나) */
/**
 * 안 본 문제부터 낸다. `seen` 은 **오래된 것 → 최근 것** 순서.
 * 🔁 12/6 Jin "재접속하는 친구에게 같은 퀴즈가 안 나가게": 다 본 아이(게임을 아주 많이 한 아이)는 예전엔 아무거나 다시 골라서
 * 방금 본 문제가 또 나올 수 있었다 → 이제 **가장 오래전에 본 문제**부터 다시 낸다 (한 바퀴를 다 돌기 전엔 같은 문제가 안 나온다).
 */
export function pickQuiz(pool: QuizQuestion[], seen: string[], rand: () => number = Math.random): QuizQuestion {
  const fresh = pool.filter((q) => !seen.includes(q.id));
  if (fresh.length) return fresh[Math.floor(rand() * fresh.length)];
  // 다 봤으면: 문제마다 마지막으로 본 때(순서 번호)를 재서 가장 오래된 것
  const lastSeen = (id: string) => seen.lastIndexOf(id);
  const oldest = Math.min(...pool.map((q) => lastSeen(q.id)));
  const from = pool.filter((q) => lastSeen(q.id) === oldest);
  return from[Math.floor(rand() * from.length)];
}

/**
 * 🎓 퀴즈모드에서만 더 나오는 쉬운 문제 (12/31 — 퀴즈모드 한 번이 10문제라 기본 20개로는 금방 겹침).
 * Claude 가 쓰고 한 번 더 점검함 (1/1 Jin "너가 한번 더 체크해주면 될 거야"). 배틀 퀴즈(레벨·순위에 영향)에는 안 나온다.
 */
export const QUIZ_MORE: QuizQuestion[] = [
  { id: 'm-spider-legs', question: '거미의 다리는 몇 개일까?', options: ['6개', '8개', '10개'], answer: 1, explain: '거미 다리는 8개! 다리가 6개인 곤충과는 다른 친구야.' },
  { id: 'm-night', question: '장수풍뎅이와 사슴벌레는 주로 언제 돌아다닐까?', options: ['깜깜한 밤', '햇볕 쨍쨍한 낮', '눈 오는 날'], answer: 0, explain: '주로 밤에 나무 수액을 먹으러 나와. 그래서 채집도 밤에 가는 거야!' },
  { id: 'm-rhino-food', question: '장수풍뎅이 어른벌레가 좋아하는 먹이는?', options: ['작은 물고기', '나무 수액', '모래'], answer: 1, explain: '참나무에서 나오는 달콤한 수액을 핥아 먹어.' },
  { id: 'm-larva-home', question: '장수풍뎅이 애벌레는 어디에서 살까?', options: ['연못 물속', '꽃봉오리 안', '썩은 나뭇잎 흙 속'], answer: 2, explain: '부엽토라고 부르는 폭신한 흙 속에서 썩은 나뭇잎을 먹고 자라.' },
  { id: 'm-mantis-arm', question: '사마귀의 앞다리는 무엇을 닮았을까?', options: ['낫', '숟가락', '부채'], answer: 0, explain: '낫처럼 생긴 앞다리로 먹이를 꽉 잡아!' },
  { id: 'm-butterfly-mouth', question: '나비는 꿀을 어떻게 먹을까?', options: ['작은 이빨로 씹어서', '돌돌 말린 입으로 빨아서', '앞발로 떠서 핥아서'], answer: 1, explain: '평소에는 돌돌 말아 두었다가 꿀을 먹을 때 빨대처럼 쭉 펴.' },
  { id: 'm-cricket-sound', question: '귀뚜라미는 어떻게 소리를 낼까?', options: ['날개를 서로 비벼서', '입으로 노래해서', '발로 땅을 쳐서'], answer: 0, explain: '수컷 귀뚜라미가 앞날개 두 장을 비벼서 소리를 내.' },
  { id: 'm-bee-home', question: '꿀벌 집의 방은 어떤 모양일까?', options: ['동그라미', '세모', '육각형'], answer: 2, explain: '육각형 방이 빈틈없이 딱 붙어 있어서 튼튼해!' },
  { id: 'm-ant-queen', question: '개미 나라에서 알을 낳는 개미는?', options: ['일개미', '여왕개미', '병정개미'], answer: 1, explain: '여왕개미가 알을 낳고, 일개미들이 먹이를 모으고 알을 돌봐.' },
  { id: 'm-snail', question: '달팽이는 곤충일까?', options: ['아니, 곤충이 아니야', '응, 곤충이야', '작은 공룡이야'], answer: 0, explain: '곤충은 다리가 6개인데 달팽이는 다리가 없어. 조개나 문어랑 더 가까운 친구야.' },
  { id: 'm-grasshopper', question: '메뚜기가 높이 뛸 때 쓰는 다리는?', options: ['앞다리', '가운뎃다리', '뒷다리'], answer: 2, explain: '길고 튼튼한 뒷다리로 폴짝! 멀리 뛰어.' },
  { id: 'm-mosquito', question: '사람의 피를 빨아 먹는 모기는?', options: ['수컷 모기', '암컷 모기', '아기 모기'], answer: 1, explain: '암컷 모기가 알을 만들 힘을 얻으려고 피를 먹어. 평소에는 꽃꿀이나 과일즙을 먹지.' },
  { id: 'm-trex-food', question: '티라노사우루스는 무엇을 먹었을까?', options: ['고기', '나뭇잎', '꽃'], answer: 0, explain: '크고 날카로운 이빨로 고기를 먹는 육식공룡이야.' },
  { id: 'm-trike-food', question: '트리케라톱스는 무엇을 먹었을까?', options: ['물고기', '다른 공룡', '풀과 나뭇잎'], answer: 2, explain: '무섭게 생겼지만 풀을 먹는 초식공룡이야!' },
  { id: 'm-ankylo-tail', question: '안킬로사우루스의 꼬리 끝에는 무엇이 있었을까?', options: ['기다란 깃털', '단단한 뼈 뭉치', '커다란 집게'], answer: 1, explain: '망치 같은 뼈 뭉치를 휘둘러 몸을 지켰어.' },
  { id: 'm-spino-back', question: '스피노사우루스의 등에는 무엇이 있었을까?', options: ['커다란 돛', '커다란 날개', '뾰족한 뿔'], answer: 0, explain: '등에 배의 돛처럼 생긴 커다란 돛이 솟아 있었어.' },
  { id: 'm-pachy-head', question: '파키케팔로사우루스의 머리는 어떻게 생겼을까?', options: ['뿔이 세 개였어', '아주 길쭉했어', '두껍고 단단했어'], answer: 2, explain: '머리뼈가 아주 두꺼워서 박치기 공룡이라고도 불러.' },
  { id: 'm-dino-now', question: '티라노사우루스를 지금 동물원에서 볼 수 있을까?', options: ['응, 볼 수 있어', '아니, 옛날에 사라졌어', '밤에만 볼 수 있어'], answer: 1, explain: '약 6600만 년 전에 사라졌어. 지금은 박물관에서 화석으로 만날 수 있지!' },
  { id: 'm-para-crest', question: '파라사우롤로푸스의 머리 뒤로 길게 뻗은 것은?', options: ['속이 빈 볏', '날카로운 뿔', '기다란 귀'], answer: 0, explain: '속이 빈 볏으로 나팔 같은 소리를 냈을 거라고 과학자들은 생각해.' },
  { id: 'm-raptor-claw', question: '벨로키랍토르의 발에는 무엇이 있었을까?', options: ['둥근 발굽', '물갈퀴', '휘어진 큰 발톱'], answer: 2, explain: '뒷발에 낫처럼 휜 큰 발톱이 하나씩 있었어.' },
];

export function findQuiz(id: string): QuizQuestion | undefined {
  return [...QUIZ_EASY, ...QUIZ_HARD, ...QUIZ_MORE].find((q) => q.id === id);
}

// 🃏 카드·엽서 글씨체 (12/5 Jin 'B안'): 바탕 = 본고딕(Noto Sans KR), 곤충 이름·LV·필살기 이름·출신지 = 배민 도현체.
// 전엔 글씨체를 안 정해서 기기 기본 글씨(윈도우 = 맑은 고딕)로 나와 올드해 보였고, 기기마다 달랐다.
// next/font 가 빌드할 때 구글 폰트를 받아 우리 서버(/_next/static/media)에 같이 올린다 → 행사장에서 구글에 따로 안 붙음.
// 한글은 글자 묶음별로 잘게 나뉜 파일이라 그 화면에 실제로 나온 글자 묶음만 받는다(처음 한 번, 그 뒤엔 기기에 저장).
// 앱 다른 화면 글씨는 그대로 — 카드(InsectCard·SelphyCard)와 엽서 캔버스에만 쓴다.
import { Do_Hyeon, Noto_Sans_KR } from 'next/font/google';

export const cardBodyFont = Noto_Sans_KR({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-card-body' });
export const cardTitleFont = Do_Hyeon({ weight: '400', subsets: ['latin'], display: 'swap', preload: false, variable: '--font-card-title' });

/** html 에 붙이는 CSS 변수 클래스 (글씨를 바꾸지는 않고 변수만 정의) */
export const CARD_FONT_VARS = `${cardBodyFont.variable} ${cardTitleFont.variable}`;
/** 캔버스(엽서)용 글씨 이름 */
export const CARD_BODY_FAMILY = `${cardBodyFont.style.fontFamily}, sans-serif`;
export const CARD_TITLE_FAMILY = `${cardTitleFont.style.fontFamily}, ${cardBodyFont.style.fontFamily}, sans-serif`;

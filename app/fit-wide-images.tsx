'use client';

import { useEffect } from 'react';

// 12/25 Jin "가운데 안 맞는 그림들 다 원래대로 맞춰줘" — 12/25 전에는 AI 그림 비율을 안 정해서,
// 태블릿을 눕혀 찍은 아이는 **가로로 긴 그림**이 저장됐다. 그런 그림을 칸에 꽉 채우면(cover) 양끝(공룡 머리·꼬리)이 잘린다.
// DB 그림은 그대로 두고, 화면에서 **가로로 긴 곤충 그림만** 통째로(contain) 보이게 바꾼다 — 랭킹·순위판·영상·토너먼트 등 어디든.
// 곤충 그림 = data:/blob: 주소 (화면에 들어 있는 고정 그림 /…jpg 은 안 건드림). 흐린 그림을 깐 화면(카드·배틀·포스터)은 그쪽이 따로 맞춘다.
const MARK = 'data-fitwide';

function fix(img: HTMLImageElement) {
  if (!img.naturalWidth || img.getAttribute('aria-hidden') === 'true') return;
  const src = img.currentSrc || img.src || '';
  if (!src.startsWith('data:') && !src.startsWith('blob:')) return;
  const wide = img.naturalWidth > img.naturalHeight * 1.05;
  if (wide) {
    if (img.hasAttribute(MARK)) return;
    if (getComputedStyle(img).objectFit !== 'cover') return;
    img.setAttribute(MARK, '1');
    img.style.objectFit = 'contain';
    if (!img.style.backgroundColor) img.style.backgroundColor = '#0b1220';
  } else if (img.hasAttribute(MARK)) {
    // 같은 칸에 다음 그림(정사각형)이 들어오면 원래대로
    img.removeAttribute(MARK);
    img.style.objectFit = '';
    img.style.backgroundColor = '';
  }
}

export default function FitWideImages() {
  useEffect(() => {
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement) fix(e.target);
    };
    document.addEventListener('load', onLoad, true);
    Array.from(document.images).forEach((im) => im.complete && fix(im));
    return () => document.removeEventListener('load', onLoad, true);
  }, []);
  return null;
}

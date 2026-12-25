/**
 * ⚔️🛡️🧠🍀 능력치 4타입 밸런스 (12/25). 숫자를 고치면 돌려 볼 것.
 *   node -r sucrase/register tools/sim/types.ts
 * 종류·출신지·성장단계는 무작위, LV1, 타이밍 보너스 없음, 무승부 제외.
 */
import { calculateStats, AGE_STAGES } from '../../lib/insect-stats';
import { rollBattle, resolveBattle, BattleSide } from '../../lib/battle-engine';
import { baseMoveFor, movesFor } from '../../lib/special-moves';
import { SPECIES } from '../../lib/species';
import { ORIGIN_EFFECTS } from '../../lib/origins';
import { STAT_TYPES, StatTypeKey, typeMatchup } from '../../lib/stat-types';
import { EnvironmentKey, BodyPartScores } from '../../lib/types';

const N = Number(process.env.N || 20000);
const ORIGINS = Object.keys(ORIGIN_EFFECTS) as EnvironmentKey[];
const AGES = AGE_STAGES.map((a) => a.key);
const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const rnd = (): BodyPartScores => {
  const r = () => 1 + Math.floor(Math.random() * 5);
  return { head: r(), legs: r(), armor: r(), wings: r(), eyes: r(), instinct: r(), genetics: r() };
};

function make(type: StatTypeKey | 'rand' | 'flat') {
  const species = pick(SPECIES).label;
  const origin = pick(ORIGINS);
  const age = pick(AGES);
  const parts =
    type === 'rand' ? rnd() : type === 'flat' ? { head: 3, legs: 3, armor: 3, wings: 3, eyes: 3, instinct: 3, genetics: 3 } : STAT_TYPES.find((t) => t.key === type)!.parts;
  const side: BattleSide = {
    stats: calculateStats(parts, age, undefined, species, origin),
    level: 1,
    origin,
    type: type === 'rand' || type === 'flat' ? null : type,
  };
  return { side, species, moves: movesFor(species, 1).map((m) => m.key) };
}

function rate(a: any, b: any): string {
  let w = 0, l = 0;
  for (let i = 0; i < N; i++) {
    const A = make(a), B = make(b);
    const rolls = rollBattle(A.side, B.side);
    const r = resolveBattle(rolls.a, rolls.b, A.moves, B.moves, 1, undefined, {
      a: rolls.a.bonus ? baseMoveFor(A.species).key : null,
      b: rolls.b.bonus ? baseMoveFor(B.species).key : null,
    });
    if (r.winner === 'A') w++;
    else if (r.winner === 'B') l++;
  }
  return ((w / (w + l)) * 100).toFixed(1).padStart(5) + '%';
}

const keys = STAT_TYPES.map((t) => t.key);
console.log('행 = 나, 열 = 상대 (상성 이김 *, 짐 ·)');
console.log('        ' + keys.map((k) => k.padStart(8)).join(''));
for (const a of keys) {
  console.log(a.padEnd(8) + keys.map((b) => {
    const m = typeMatchup(a, b);
    return (rate(a, b) + (m === 1 ? '*' : m === -1 ? '·' : ' ')).padStart(8);
  }).join(''));
}
for (const a of keys) console.log(`${a} vs 옛 방식 무작위 점수: ${rate(a, 'rand')}  vs 전부3점: ${rate(a, 'flat')}`);

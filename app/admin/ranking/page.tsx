'use client';

// 📋 직원용 전체 순위 (12/6 Jin "직원화면에서 전체순위만 스크롤해서 볼 수 있는 화면도")
// - 순위 기준은 /final·/ranking 과 같다: 그 행사 기록 · 아이별 최고 점수 · 같은 점수는 같은 등수 · 테스트 번호(900~)는 뺌.
// - 흐르지 않는다(손으로 스크롤). 50위·20위 같은 자르기 없이 끝까지. 그림은 안 받는다(가볍게).
// - 직원 화면이라 종이 번호도 같이 보여준다 (상품 줄 때 찾기 쉽게). 비밀번호는 안 보여준다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminGate from '../admin-gate';
import { supabase } from '@/lib/supabaseClient';
import { CURRENT_EVENT, EVENTS, type EventInfo } from '@/lib/event-config';
import { LORA } from '@/lib/venue';
import { rankingWindow } from '@/lib/final-ranking';
import { loadTestPlayerIds } from '@/lib/test-world';
import { displayTicket } from '@/lib/ticket';
import { speciesLabel } from '@/lib/species';
import { applyRankLimit, rankLimitedPlayers } from '@/lib/rank-limit';

interface Row {
  rank: number;
  playerId: string;
  score: number;
  insect: string;
  species: string;
  level: number;
  kid: string;
  ticket: string;
  /** 🔒 이름 묶기로 같은 아이로 묶인 줄 (lib/rank-limit.ts RANK_LIMIT_NAMES) */
  locked?: boolean;
}

const CHUNK = 150; // .in() 한 번에 넣는 id 수 (주소가 너무 길어지지 않게)

async function loadBattles(ev: EventInfo) {
  const win = rankingWindow(ev);
  const out: { player_id: string; insect_id: string; score: number }[] = [];
  for (let page = 0; page < 30; page++) {
    let q = supabase.from('battles').select('player_id, insect_id, score').gte('created_at', win.from);
    if (win.to) q = q.lt('created_at', win.to);
    const { data, error } = await q.order('score', { ascending: false }).range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    out.push(...((data || []) as any));
    if (!data || data.length < 1000) break;
  }
  return applyRankLimit(out); // 🔒 순위 제한 묶음은 최대 4장만 (lib/rank-limit.ts)
}

async function loadInChunks<T>(table: string, cols: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data } = await supabase.from(table).select(cols).in('id', ids.slice(i, i + CHUNK));
    out.push(...((data || []) as T[]));
  }
  return out;
}

// 🛝 로라바운스 천호점 (12/24) — 행사 탭처럼 보이지만 기간은 장소 시작부터 끝없이, 아이는 로라바운스 번호만
const LORA_TAB: EventInfo = { name: LORA.name, short: `${LORA.emoji} ${LORA.short}`, from: LORA.from };

function RankingInner() {
  const [ev, setEv] = useState<EventInfo>(CURRENT_EVENT);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('venue') === 'lora') setEv(LORA_TAB);
  }, []);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (target: EventInfo) => {
    setBusy(true);
    setError('');
    try {
      const [battles, testIds] = await Promise.all([loadBattles(target), loadTestPlayerIds()]);
      const best = new Map<string, { score: number; insect_id: string }>();
      battles.forEach((b) => {
        if (target === LORA_TAB ? testIds.get(b.player_id) !== 'lora' : testIds.has(b.player_id)) return;
        const cur = best.get(b.player_id);
        if (!cur || b.score > cur.score) best.set(b.player_id, { score: b.score, insect_id: b.insect_id });
      });
      const ranked = Array.from(best.entries())
        .map(([player_id, v]) => ({ player_id, ...v }))
        .sort((a, b) => b.score - a.score);
      const [insects, players] = await Promise.all([
        loadInChunks<{ id: string; nickname: string | null; species: string | null; level: number | null }>(
          'insects',
          'id, nickname, species, level',
          ranked.map((r) => r.insect_id)
        ),
        loadInChunks<{ id: string; display_name: string | null; ticket_code: string | null }>(
          'players',
          'id, display_name, ticket_code',
          ranked.map((r) => r.player_id)
        ),
      ]);
      const insectOf = new Map(insects.map((i) => [i.id, i]));
      const playerOf = new Map(players.map((p) => [p.id, p]));
      const lockedPlayers = await rankLimitedPlayers().catch(() => new Map<string, string>());
      let prevScore = Number.NaN;
      let prevRank = 0;
      const next: Row[] = ranked.map((r, i) => {
        const rank = r.score === prevScore ? prevRank : i + 1; // 같은 점수는 같은 등수
        prevScore = r.score;
        prevRank = rank;
        const ins = insectOf.get(r.insect_id);
        const pl = playerOf.get(r.player_id);
        return {
          rank,
          playerId: r.player_id,
          score: r.score,
          insect: ins?.nickname || '이름없음',
          species: speciesLabel(ins?.species) || ins?.species || '',
          level: ins?.level ?? 1,
          kid: pl?.display_name || '',
          ticket: pl?.ticket_code ? displayTicket(pl.ticket_code) : '',
          locked: lockedPlayers.has(r.player_id),
        };
      });
      setRows(next);
      setLoadedAt(new Date());
    } catch (e: any) {
      setError(e?.message || '순위를 못 불러왔어. 새로고침을 눌러줘!');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    setRows(null);
    void load(ev);
  }, [ev, load]);

  const shown = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.insect.toLowerCase().includes(q) || r.kid.toLowerCase().includes(q) || r.ticket.includes(q.replace(/^a-?/i, ''))
    );
  }, [rows, query]);

  const medal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '');

  return (
    <main className="max-w-3xl mx-auto px-4 pb-16">
      {/* 위 띠는 붙어 있어서 스크롤해도 보인다 */}
      <div className="sticky top-0 z-10 bg-slate-950/95 backdrop-blur pt-3 pb-3 flex flex-col gap-2 border-b border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-black">📋 전체 순위</h1>
          <button
            onClick={() => void load(ev)}
            disabled={busy}
            className="rounded-full bg-slate-800 border border-slate-600 px-4 py-1.5 text-sm font-bold disabled:opacity-50"
          >
            {busy ? '불러오는 중…' : '🔄 새로고침'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[LORA_TAB, ...[...EVENTS].reverse()].map((e) => (
            <button
              key={e.short}
              onClick={() => setEv(e)}
              className={`rounded-full px-3 py-1 text-sm font-bold border ${
                e === ev ? 'bg-emerald-500 text-slate-900 border-emerald-400' : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
            >
              {e.short}
              {e === CURRENT_EVENT ? ' (이번 행사)' : ''}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="🔍 곤충·닉네임·번호로 찾기"
          className="bg-slate-800 rounded-xl px-4 py-2 text-base"
        />
        <p className="text-xs text-slate-400">
          {rows ? `총 ${rows.length}명` : ''}
          {shown && rows && shown.length !== rows.length ? ` · 찾은 ${shown.length}명` : ''}
          {loadedAt ? ` · ${loadedAt.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })} 기준` : ''}
          {' · 아이별 최고 점수 · 테스트 번호 빠짐'}
        </p>
      </div>

      {error && <p className="mt-4 text-red-400 text-sm">{error}</p>}
      {!shown && !error && <p className="mt-8 text-center text-slate-400">불러오는 중…</p>}
      {shown && shown.length === 0 && <p className="mt-8 text-center text-slate-400">아직 기록이 없어.</p>}

      {shown && shown.length > 0 && (
        <ol className="mt-3 flex flex-col gap-1.5">
          {shown.map((r) => (
            <li
              key={r.playerId}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 border ${
                r.rank <= 3 ? 'bg-amber-500/10 border-amber-400/40' : 'bg-slate-900 border-slate-800'
              }`}
            >
              <div className="w-14 shrink-0 text-center">
                <div className="text-lg font-black tabular-nums">{r.rank}위</div>
                {medal(r.rank) && <div className="text-lg leading-none">{medal(r.rank)}</div>}
              </div>
              <div className="min-w-0 flex-1" style={{ overflowWrap: 'anywhere' }}>
                <div className="font-bold">
                  🐞 {r.insect}
                  {r.locked && (
                    <span className="ml-2 align-middle rounded-full border border-rose-400 bg-rose-500/15 px-2 py-0.5 text-[0.7rem] font-bold text-rose-300">
                      🔒 묶음
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400">
                  👦 {r.kid || '—'}
                  {r.ticket ? ` · ${r.ticket}번` : ''} · {r.species} · LV.{r.level}
                </div>
              </div>
              <div className="shrink-0 text-right font-black tabular-nums text-emerald-300">{r.score.toLocaleString()}</div>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}

export default function AdminRankingPage() {
  return (
    <AdminGate title="전체 순위">
      <RankingInner />
    </AdminGate>
  );
}

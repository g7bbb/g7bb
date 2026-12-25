-- 곤충 배틀 베타 - Supabase 테이블 설정
-- Supabase 대시보드 접속 후 왼쪽 메뉴의 SQL Editor 에서
-- 이 파일 내용을 전부 복사/붙여넣기 하고 Run 버튼을 누르면 됩니다.
-- 팝업이 뜨면 "Run without RLS"를 선택해주세요 (이유는 README 참고).

create extension if not exists "pgcrypto";

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  login_id text unique not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists insects (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  nickname text not null,
  species text,
  origin text,
  age_stage text,
  body_parts jsonb,
  image_base64 text not null,
  mime_type text not null default 'image/png',
  stats jsonb not null,
  level int not null default 1,
  xp int not null default 0,
  battle_count int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists battles (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  insect_id uuid not null references insects(id) on delete cascade,
  opponent_insect_id uuid references insects(id) on delete set null,
  environment text not null,
  score numeric not null,
  result text not null,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- 이미 스키마를 예전 버전으로 실행하신 분들을 위한 업데이트(마이그레이션)입니다.
-- 위 create table 구문은 새 프로젝트 기준이라 이미 테이블이 있으면 그대로 유지되고,
-- 새로 추가된 컬럼들만 아래 구문으로 붙여넣어야 합니다. 이미 위 구문을 실행해서
-- insects 테이블에 species/origin/level 등이 없다면 아래를 실행해주세요.
-- (이미 있는 컬럼은 건너뛰기 때문에 여러 번 실행해도 안전합니다.)
alter table insects add column if not exists species text;
alter table insects add column if not exists origin text;
alter table insects add column if not exists age_stage text;
alter table insects add column if not exists body_parts jsonb;
alter table insects add column if not exists level int not null default 1;
alter table insects add column if not exists xp int not null default 0;
alter table insects add column if not exists battle_count int not null default 0;
-- =====================================================================

-- =====================================================================
-- Google/이메일(매직링크) 로그인 도입에 따른 마이그레이션
-- 상품 지급을 위해 "본인 계정으로만 자기 기록을 쓸 수 있게" RLS를 켭니다.
-- players.id는 더 이상 무작위 생성이 아니라, 가입 시 Supabase Auth의
-- auth.users.id 값을 그대로 사용합니다 (앱 코드에서 upsert할 때 지정).
-- =====================================================================
alter table players drop column if exists login_id;
alter table players add column if not exists email text;
alter table players add column if not exists marketing_consent boolean not null default false;

alter table players enable row level security;
alter table insects enable row level security;
alter table battles enable row level security;

drop policy if exists "players_select_own" on players;
drop policy if exists "players_insert_own" on players;
drop policy if exists "players_update_own" on players;
create policy "players_select_own" on players for select using (auth.uid() = id);
create policy "players_insert_own" on players for insert with check (auth.uid() = id);
create policy "players_update_own" on players for update using (auth.uid() = id);

-- insects/battles는 배틀 상대 선택과 랭킹 집계를 위해 전체 읽기는 열어두고,
-- 쓰기(생성/수정)는 본인 player_id 소유 데이터만 가능하게 합니다.
drop policy if exists "insects_select_all" on insects;
drop policy if exists "insects_insert_own" on insects;
drop policy if exists "insects_update_own" on insects;
create policy "insects_select_all" on insects for select using (true);
create policy "insects_insert_own" on insects for insert with check (auth.uid() = player_id);
create policy "insects_update_own" on insects for update using (auth.uid() = player_id);

drop policy if exists "battles_select_all" on battles;
drop policy if exists "battles_insert_own" on battles;
create policy "battles_select_all" on battles for select using (true);
create policy "battles_insert_own" on battles for insert with check (auth.uid() = player_id);

-- 행사 종료 후에는 아래 명령으로 테이블을 비워서 아이들 데이터를 정리해주세요.
-- truncate table battles, insects, players cascade;

-- =====================================================================
-- 종이 참가 번호 방식 도입에 따른 마이그레이션 (2026-09-17)
--
-- 부스에서는 구글/이메일 로그인 대신 "종이에 인쇄된 참가 번호"로 본인을 확인합니다.
-- 로그인이 없어졌으므로 auth.uid() 를 쓰는 RLS 정책은 모든 저장을 막아버립니다.
-- 아래 구문을 SQL Editor 에 붙여넣고 Run 해주세요. (여러 번 실행해도 안전합니다.)
-- =====================================================================

alter table players add column if not exists ticket_code text;
alter table players add column if not exists prize_choice text;
alter table players add column if not exists survey jsonb;

-- 같은 번호가 두 명에게 발급되는 사고를 막습니다.
create unique index if not exists players_ticket_code_key on players (ticket_code);

-- 로그인 기반 정책을 모두 제거하고 RLS를 다시 끕니다.
drop policy if exists "players_select_own" on players;
drop policy if exists "players_insert_own" on players;
drop policy if exists "players_update_own" on players;
drop policy if exists "insects_select_all" on insects;
drop policy if exists "insects_insert_own" on insects;
drop policy if exists "insects_update_own" on insects;
drop policy if exists "battles_select_all" on battles;
drop policy if exists "battles_insert_own" on battles;

alter table players disable row level security;
alter table insects disable row level security;
alter table battles disable row level security;

-- =====================================================================
-- 특별 진화(상상으로 더 그린 부위) 도입에 따른 마이그레이션 (2026-09-17)
-- 아이가 턱 4개, 다리 8개처럼 실제와 다르게 그린 개수를 저장합니다.
-- SQL Editor에서 실행해주세요. (여러 번 실행해도 안전합니다.)
-- =====================================================================
alter table insects add column if not exists mutations jsonb;

-- =====================================================================
-- 예쁜 곤충 랭킹 (2026-09-18)
-- 아이들은 하트를 눌러 마음에 드는 곤충을 고르고, 최종 순위는 운영자가 정합니다.
-- 하트 수는 운영자 심사 화면에 참고용으로만 표시됩니다.
-- SQL Editor에서 실행해주세요. (여러 번 실행해도 안전합니다.)
-- =====================================================================

create table if not exists hearts (
  insect_id uuid not null references insects(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- 한 아이가 같은 곤충에 하트를 여러 번 누를 수 없게 막습니다.
  primary key (insect_id, player_id)
);

alter table hearts disable row level security;

-- 운영자가 정한 예쁜 곤충 순위 (1~4위). 정하지 않았으면 비어 있습니다.
alter table insects add column if not exists judge_rank int;

-- =====================================================================
-- 📸 촬영부스 엽서 사진 보관 (2026-12-02, 부산 행사)
-- 보호자 동의를 받고 찍은 엽서(아이 + 곤충) JPG 를 보관했다가, 다시 받고 싶다고 하면 보내준다.
-- ⚠️ 아이 얼굴 사진이라 RLS 를 **켜고 정책을 안 만든다** → 화면(anon 키)으로는 읽기·쓰기 모두 막힘.
--    서버(app/api/booth-photo, service_role 키)만 드나든다. Vercel 에 SUPABASE_SERVICE_ROLE_KEY 를 넣어야 동작.
-- 아이(players)나 곤충을 지우면 사진도 같이 지워진다.
-- SQL Editor에서 실행해주세요. (여러 번 실행해도 안전합니다.)
-- =====================================================================
create table if not exists booth_photos (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references players(id) on delete cascade,
  insect_id uuid references insects(id) on delete cascade,
  ticket_code text,
  orient text,
  bg text,
  image_base64 text not null,
  created_at timestamptz not null default now()
);
alter table booth_photos enable row level security;
create index if not exists booth_photos_ticket on booth_photos (ticket_code, created_at desc);

-- =====================================================================
-- 🔐 기록 지우기·배틀 점수 고치기 막기 (2026-12-24, 일산·로라바운스 행사 전)
-- 지금까지 RLS 가 꺼져 있어, 화면에 든 공개 키(anon)만으로 누구나 기록을 지우거나 고칠 수 있었다.
-- 이 블록 = RLS 를 켜고 앱이 실제로 쓰는 것만 허락한다:
--   아이·곤충: 읽기·새로 쓰기·고치기 O / 지우기 X
--   배틀 기록: 읽기·새로 쓰기 O / 고치기·지우기 X
--   하트: 읽기·누르기·취소 O
-- 직원 🧹 오늘 기록 지우기는 서버(app/api/admin-data, service_role 키)가 지운다 → service_role 은 RLS 를 안 탄다.
-- SQL Editor 에서 실행. 여러 번 실행해도 안전.
-- =====================================================================
alter table players enable row level security;
alter table insects enable row level security;
alter table battles enable row level security;
alter table hearts  enable row level security;

drop policy if exists "g7bb_players_select" on players;
drop policy if exists "g7bb_players_insert" on players;
drop policy if exists "g7bb_players_update" on players;
create policy "g7bb_players_select" on players for select using (true);
create policy "g7bb_players_insert" on players for insert with check (true);
create policy "g7bb_players_update" on players for update using (true) with check (true);

drop policy if exists "g7bb_insects_select" on insects;
drop policy if exists "g7bb_insects_insert" on insects;
drop policy if exists "g7bb_insects_update" on insects;
create policy "g7bb_insects_select" on insects for select using (true);
create policy "g7bb_insects_insert" on insects for insert with check (true);
create policy "g7bb_insects_update" on insects for update using (true) with check (true);

drop policy if exists "g7bb_battles_select" on battles;
drop policy if exists "g7bb_battles_insert" on battles;
create policy "g7bb_battles_select" on battles for select using (true);
create policy "g7bb_battles_insert" on battles for insert with check (true);

drop policy if exists "g7bb_hearts_select" on hearts;
drop policy if exists "g7bb_hearts_insert" on hearts;
drop policy if exists "g7bb_hearts_delete" on hearts;
create policy "g7bb_hearts_select" on hearts for select using (true);
create policy "g7bb_hearts_insert" on hearts for insert with check (true);
create policy "g7bb_hearts_delete" on hearts for delete using (true);

-- 표 통째로 비우기(truncate)도 화면 키로는 못 하게 (원래도 화면에서 낼 길은 없지만 한 겹 더)
revoke truncate on players, insects, battles, hearts from anon, authenticated;

-- 🚨 행사 중에 저장이 막히는 등 문제가 생기면, 아래 4줄만 실행하면 바로 예전(오늘 전) 상태로 돌아간다:
-- alter table players disable row level security;
-- alter table insects disable row level security;
-- alter table battles disable row level security;
-- alter table hearts  disable row level security;

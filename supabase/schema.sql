begin;

create schema if not exists extensions;
create extension if not exists "pgcrypto" with schema extensions;
revoke create on schema public from public, anon, authenticated;

create table events (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Jólabjórsmakkið',
  join_code text,
  phase text not null default 'lobby'
    check (phase in ('lobby','tasting','results')),
  active_beer_id uuid,
  categories jsonb not null default '[
    {"key":"look","label":"Útlit","emoji":"👀","enabled":true},
    {"key":"aroma","label":"Lykt","emoji":"👃","enabled":true},
    {"key":"taste","label":"Bragð","emoji":"👅","enabled":true},
    {"key":"finish","label":"Eftirbragð","emoji":"✨","enabled":true},
    {"key":"christmas","label":"Jólaandi","emoji":"🎄","enabled":true},
    {"key":"overall","label":"Heildareinkunn","emoji":"⭐","enabled":true}
  ]',
  tags jsonb not null default '["Karamella","Súkkulaði","Kaffi","Jólakrydd","Kanill","Negull","Appelsína","Ber","Humlar","Beiskur","Sætur","Malt","Brauð","Reykur","Lakkrís","Vanilla"]',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table beers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  position int not null,               -- 1..N, röð í smakkinu
  name text not null,
  brewery text,
  style text,
  abv numeric(4,1),
  price_isk int,
  description text,
  image_url text,
  voting_open boolean not null default false,
  unique (event_id, position)
);

create table participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,                  -- birtist á TV
  avatar text not null,                -- lykill jólasveins, t.d. 'gattathefur'
  secret_token text not null unique,   -- SHA-256 hash, never the raw token
  is_test boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  beer_id uuid not null references beers(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  scores jsonb not null default '{}',  -- {"look":4,"aroma":5,...}
  tags text[] not null default '{}',
  comment text check (char_length(comment) <= 140),
  show_on_tv boolean not null default false,
  hide_name_on_tv boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (beer_id, participant_id)
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  beer_id uuid references beers(id) on delete cascade,  -- null = almenn spurning
  position int not null default 0,
  type text not null check (type in ('multiple_choice','numeric','boolean')),
  prompt text not null,
  options jsonb,                       -- fyrir multiple_choice: ["IPA","Stout",...]
  correct_option int,                  -- index í options
  correct_number numeric,              -- fyrir numeric
  tolerance_full numeric,              -- 2 stig
  tolerance_half numeric,              -- 1 stig
  correct_bool boolean,
  auto_answer text,                    -- null, 'group_avg_bucket' eða 'beats_previous' (sjá kafla 10)
  is_open boolean not null default true
);

create table answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  option_index int,
  number_value numeric,
  bool_value boolean,
  updated_at timestamptz not null default now(),
  unique (question_id, participant_id)
);

create table display_state (
  event_id uuid primary key references events(id) on delete cascade,
  mode text not null default 'welcome',
  payload jsonb not null default '{}', -- t.d. {"beer_id":"...","step":3,"award":"best_nose","text":"..."}
  updated_at timestamptz not null default now()
);

alter table events enable row level security;
alter table beers enable row level security;
alter table participants enable row level security;
alter table ratings enable row level security;
alter table questions enable row level security;
alter table answers enable row level security;
alter table display_state enable row level security;

-- Admin
create table admin_settings (
  id int primary key default 1 check (id = 1),
  password_hash text not null
);
create table admin_sessions (
  token_hash text primary key,
  expires_at timestamptz not null
);
create table admin_login_attempts (
  at timestamptz not null default now(),
  ok boolean not null
);
alter table admin_settings enable row level security;
alter table admin_sessions enable row level security;
alter table admin_login_attempts enable row level security;

-- Engar policies! Aðgangur eingöngu í gegnum föllin í 8.1.
revoke all on all tables in schema public from anon, authenticated;
create unique index one_active_event on events (is_active) where is_active;
create unique index participant_names on participants (event_id, lower(name));
create index participant_joins on participants (event_id, created_at);
create index ratings_by_participant on ratings (participant_id);
create index answers_by_participant on answers (participant_id);
create index questions_by_beer on questions (beer_id);
create index admin_attempt_time on admin_login_attempts (at);
alter table events add constraint active_beer_fk foreign key (active_beer_id) references beers(id) on delete set null;

insert into events default values;
commit;

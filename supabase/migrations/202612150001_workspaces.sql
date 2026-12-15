begin;
-- A private schema is intentionally not exposed by Supabase's Data API.
create schema marrai;
revoke all on schema marrai from public;
create table marrai.projects (
 id uuid primary key default gen_random_uuid(), org_id text not null unique,
 domain text not null, competitors text[] not null check(cardinality(competitors)<=3),
 profile jsonb not null default '{}', demo boolean not null default false,
 created_at timestamptz not null default now()
);
create table marrai.records (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references marrai.projects on delete cascade,
 kind text not null, title text not null, body jsonb not null, status text not null,
 origin text not null check(origin in ('live','imported','synthetic')), provider text not null,
 observed_at timestamptz not null default now(), created_at timestamptz not null default now(),
 dedupe text, unique(project_id,kind,dedupe), unique(project_id,id)
);
create index records_by_project on marrai.records(project_id,kind,observed_at desc,id);
create table marrai.jobs (
 id uuid primary key default gen_random_uuid(), project_id uuid not null, source_id uuid not null,
 kind text not null, payload jsonb not null, status text not null default 'queued'
 check(status in ('queued','running','completed','failed')), attempts int not null default 0,
 available_at timestamptz not null default now(), lease uuid, result jsonb, error text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(project_id,source_id) references marrai.records(project_id,id) on delete cascade,
 unique(project_id,source_id,kind)
);
create index jobs_claim on marrai.jobs(status,available_at);
alter table marrai.projects enable row level security;
alter table marrai.records enable row level security;
alter table marrai.jobs enable row level security;
commit;

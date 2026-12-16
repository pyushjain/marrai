begin;

-- Analytics facts are tenant-owned entities. Records retain the original evidence;
-- jobs are only the execution queue. No client/Data API access to this schema.
create table marrai.tracked_brands (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references marrai.projects on delete cascade,
  domain text not null check(domain = lower(domain)),
  name text not null,
  aliases text[] not null default '{}',
  is_primary boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(project_id,domain), unique(project_id,id)
);
create unique index one_primary_brand on marrai.tracked_brands(project_id) where is_primary;

create table marrai.tracked_prompts (
  id uuid primary key,
  project_id uuid not null references marrai.projects on delete cascade,
  text text not null check(length(text) between 3 and 1000),
  status text not null check(status in ('active','archived')),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id,id),
  foreign key(project_id,id) references marrai.records(project_id,id) on delete cascade
);
create index prompts_by_project on marrai.tracked_prompts(project_id,status);

create table marrai.visibility_responses (
  id uuid primary key,
  project_id uuid not null references marrai.projects on delete cascade,
  prompt_id uuid not null,
  prompt_text text not null,
  provider text not null,
  platform text not null,
  model text not null,
  country text not null default 'default',
  reported_country text,
  origin text not null check(origin in ('live','imported','synthetic')),
  status text not null check(status in ('queued','running','completed','failed')),
  answer_text text,
  answer_url text,
  snapshot_id text,
  citations_observed boolean not null default false,
  searched boolean,
  recommended boolean,
  error text,
  observed_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(project_id,id),
  foreign key(project_id,id) references marrai.records(project_id,id) on delete cascade,
  foreign key(project_id,prompt_id) references marrai.tracked_prompts(project_id,id) on delete cascade
);
create index responses_analytics on marrai.visibility_responses(project_id,origin,observed_at desc);
create index responses_cohort on marrai.visibility_responses(project_id,platform,country,prompt_id,observed_at desc);

create table marrai.brand_mentions (
  project_id uuid not null,
  response_id uuid not null,
  brand_id uuid not null,
  occurrences integer not null check(occurrences > 0),
  method text not null check(method in ('alias_match','legacy_count')),
  primary key(project_id,response_id,brand_id),
  foreign key(project_id,response_id) references marrai.visibility_responses(project_id,id) on delete cascade,
  foreign key(project_id,brand_id) references marrai.tracked_brands(project_id,id) on delete cascade
);
create index mentions_by_brand on marrai.brand_mentions(project_id,brand_id,response_id);

create table marrai.brand_rankings (
  project_id uuid not null,
  response_id uuid not null,
  brand_id uuid not null,
  position integer not null check(position between 1 and 100),
  evidence text not null,
  method text not null default 'explicit_list' check(method = 'explicit_list'),
  primary key(project_id,response_id,brand_id),
  foreign key(project_id,response_id,brand_id) references marrai.brand_mentions(project_id,response_id,brand_id) on delete cascade
);

create table marrai.citation_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references marrai.projects on delete cascade,
  url text not null check(length(url) <= 2048 and url ~ '^https?://'),
  domain text not null,
  source_type text not null check(source_type in ('first_party','competitor','community','reference','other')),
  unique(project_id,url), unique(project_id,id)
);
create index sources_by_domain on marrai.citation_sources(project_id,domain);

create table marrai.response_citations (
  project_id uuid not null,
  response_id uuid not null,
  source_id uuid not null,
  original_url text not null,
  position integer not null check(position > 0),
  kind text not null check(kind in ('citation','link')),
  primary key(project_id,response_id,source_id,kind),
  foreign key(project_id,response_id) references marrai.visibility_responses(project_id,id) on delete cascade,
  foreign key(project_id,source_id) references marrai.citation_sources(project_id,id) on delete cascade
);
create index citations_by_source on marrai.response_citations(project_id,source_id,response_id);

-- Search positions are not AI answer positions; retain their own dated facts.
create table marrai.search_rankings (
  project_id uuid not null,
  import_id uuid not null,
  row_number integer not null,
  query text,
  observed_on date,
  clicks integer not null check(clicks >= 0),
  impressions integer not null check(impressions >= 0),
  position numeric not null check(position >= 0),
  primary key(project_id,import_id,row_number),
  foreign key(project_id,import_id) references marrai.records(project_id,id) on delete cascade
);
create index search_rankings_history on marrai.search_rankings(project_id,query,observed_on desc);

alter table marrai.tracked_brands enable row level security;
alter table marrai.tracked_prompts enable row level security;
alter table marrai.visibility_responses enable row level security;
alter table marrai.brand_mentions enable row level security;
alter table marrai.brand_rankings enable row level security;
alter table marrai.citation_sources enable row level security;
alter table marrai.response_citations enable row level security;
alter table marrai.search_rankings enable row level security;
revoke all on all tables in schema marrai from public;
commit;

begin;
create table marrai.conversations (
 project_id uuid not null references marrai.projects on delete cascade,
 id text not null,
 title text not null,
 saved boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(project_id,id)
);
create index conversations_by_project on marrai.conversations(project_id,updated_at desc);
alter table marrai.conversations enable row level security;

-- Backfill chats created by the conversational release from their first turn.
insert into marrai.conversations(project_id,id,title,created_at,updated_at)
select t.project_id,
       t.thread,
       left((array_agg(t.title order by t.observed_at,t.id))[1],160),
       min(t.observed_at),
       max(t.observed_at)
from (
  select id,project_id,body->>'thread' as thread,title,observed_at
  from marrai.records
  where kind='axiom_turn' and body ? 'thread'
) t
where t.thread is not null and t.thread <> ''
group by t.project_id,t.thread
on conflict(project_id,id) do nothing;

-- Legacy investigations that no chat turn already references become chats of
-- their own, rooted at the first ancestor in the parentId chain. Their result
-- record stays the authoritative investigation; the synthetic turn only makes
-- the history visible in the conversation model.
with recursive chain as (
  select r.id,r.project_id,r.id as root,array[r.id] as seen
  from marrai.records r
  where r.kind='investigation' and nullif(r.body->>'parentId','') is null
  union all
  select r.id,r.project_id,c.root,c.seen || r.id
  from marrai.records r
  join chain c on r.project_id=c.project_id and r.body->>'parentId'=c.id::text
  where r.kind='investigation' and not r.id = any(c.seen)
),
legacy as (
  select r.*,coalesce(c.root,r.id) as root
  from marrai.records r
  left join chain c on c.project_id=r.project_id and c.id=r.id
  where r.kind='investigation'
    and not exists (
      select 1 from marrai.records t
      where t.project_id=r.project_id and t.kind='axiom_turn'
        and (t.body->'investigationIds') ? r.id::text
    )
)
insert into marrai.conversations(project_id,id,title,created_at,updated_at)
select distinct on (l.project_id,l.root)
       l.project_id,l.root::text,l.title,l.observed_at,l.observed_at
from legacy l
join marrai.records root on root.project_id=l.project_id and root.id=l.root
order by l.project_id,l.root,l.observed_at,l.id
on conflict(project_id,id) do nothing;

with recursive chain as (
  select r.id,r.project_id,r.id as root,array[r.id] as seen
  from marrai.records r
  where r.kind='investigation' and nullif(r.body->>'parentId','') is null
  union all
  select r.id,r.project_id,c.root,c.seen || r.id
  from marrai.records r
  join chain c on r.project_id=c.project_id and r.body->>'parentId'=c.id::text
  where r.kind='investigation' and not r.id = any(c.seen)
),
legacy as (
  select r.*,coalesce(c.root,r.id) as root
  from marrai.records r
  left join chain c on c.project_id=r.project_id and c.id=r.id
  where r.kind='investigation'
    and not exists (
      select 1 from marrai.records t
      where t.project_id=r.project_id and t.kind='axiom_turn'
        and (t.body->'investigationIds') ? r.id::text
    )
)
insert into marrai.records(project_id,kind,title,body,status,origin,provider,observed_at,dedupe)
select l.project_id,'axiom_turn',left(coalesce(nullif(l.body->>'task',''),l.title),120),
       jsonb_build_object(
         'thread',l.root::text,
         'question',coalesce(nullif(l.body->>'task',''),l.title),
         'answer',coalesce(l.body->>'summary',''),
         'investigationIds',jsonb_build_array(l.id),
         'legacy',true
       ),
       case when l.status='completed' then 'completed' else 'failed' end,
       l.origin,l.provider,l.observed_at,'legacy:' || l.id
from legacy l
on conflict(project_id,kind,dedupe) do nothing;
commit;

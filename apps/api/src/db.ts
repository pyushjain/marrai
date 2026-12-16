import pg from "pg";
import type { bootstrap, Entry, Origin, Project } from "@marrai/contracts";
import { config } from "./config.ts";
import { ApiError, missing } from "./errors.ts";
import { logger } from "./logger.ts";
import {
  normalizedKinds,
  persistFacts,
  syncBrands,
} from "./visibility/repository.ts";

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
pool.on("error", (err) =>
  logger.error(
    { event: "postgres.idle_connection", err },
    "Idle PostgreSQL connection failed",
  ),
);
export function database() {
  if (!config.DATABASE_URL) missing("DATABASE_URL");
  return pool;
}
export async function transaction<T>(fn: (c: pg.PoolClient) => Promise<T>) {
  const c = await database().connect();
  try {
    await c.query("begin");
    const value = await fn(c);
    await c.query("commit");
    return value;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export async function openProject(org: string) {
  const p = (
    await database().query<Project>(
      "select * from marrai.projects where org_id=$1",
      [org],
    )
  ).rows[0];
  if (!p)
    throw new ApiError(
      404,
      "not_found",
      "Open the workspace to initialize this project.",
    );
  return p;
}
export async function syncProject(
  org: string,
  data: ReturnType<typeof bootstrap.parse>,
  client?: pg.PoolClient,
): Promise<Project> {
  if (!client) return transaction((c) => syncProject(org, data, c));
  const inserted = await client.query<Project>(
    `insert into marrai.projects(org_id,domain,competitors,demo,profile)
     values($1,$2,$3,$4,$5) on conflict(org_id) do nothing returning *`,
    [
      org,
      data.domain,
      data.competitors,
      config.DEMO_MODE &&
        config.DEMO_ORG_ID === org &&
        data.domain === "relaynest.example",
      data.initialProfile ?? {},
    ],
  );
  const project = inserted.rows[0];
  if (!project)
    return (
      await client.query<Project>(
        "select * from marrai.projects where org_id=$1",
        [org],
      )
    ).rows[0];
  const store = new Store(project, client);
  await syncBrands(client, project);
  if (data.initialProfile) {
    const profile = data.initialProfile;
    const context = await store.add({
      kind: "context",
      title: "Organization profile confirmed",
      body: profile,
    });
    await store.enqueue(context.id, "retain", {
      sourceId: context.id,
      category: "business_context",
      text: `Confirmed organization profile: ${JSON.stringify(profile)}`,
      at: new Date(context.observed_at).toISOString(),
      origin: context.origin,
    });
  }
  if (data.initialPrompt)
    await store.add({
      kind: "prompt",
      status: "active",
      title: data.initialPrompt,
      body: { prompt: data.initialPrompt },
    });
  return project;
}
export type NewEntry = {
  kind: string;
  title: string;
  body: object;
  status?: string;
  origin?: Origin;
  provider?: string;
  key?: string;
  at?: string;
};
export class Store {
  project: Project;
  db: pg.Pool | pg.PoolClient;
  constructor(project: Project, db: pg.Pool | pg.PoolClient = database()) {
    this.project = project;
    this.db = db;
  }
  async list<B = Record<string, unknown>>(
    kind: string,
    limit = 50,
    offset = 0,
  ) {
    return (
      await this.db.query<Entry<B>>(
        "select * from marrai.records where project_id=$1 and kind=$2 order by observed_at desc,id limit $3 offset $4",
        [this.project.id, kind, limit, offset],
      )
    ).rows;
  }
  async get<B = Record<string, unknown>>(
    kind: string,
    id: string,
    lock = false,
  ) {
    const r = (
      await this.db.query<Entry<B>>(
        `select * from marrai.records where project_id=$1 and kind=$2 and id=$3 ${lock ? "for update" : ""}`,
        [this.project.id, kind, id],
      )
    ).rows[0];
    if (!r)
      throw new ApiError(
        404,
        "not_found",
        "Record not found in this workspace.",
      );
    return r;
  }
  async add(e: NewEntry): Promise<Entry> {
    if (normalizedKinds.has(e.kind) && this.db instanceof pg.Pool)
      return this.atomic((s) => s.add(e));
    const row = (
      await this.db.query<Entry>(
        `insert into marrai.records(project_id,kind,title,body,status,origin,provider,dedupe,observed_at) values($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9,now())) on conflict(project_id,kind,dedupe) do update set dedupe=excluded.dedupe returning *`,
        [
          this.project.id,
          e.kind,
          e.title,
          e.body,
          e.status ?? "completed",
          this.project.demo ? "synthetic" : (e.origin ?? "live"),
          e.provider ?? "operator",
          e.key,
          e.at,
        ],
      )
    ).rows[0];
    if (normalizedKinds.has(e.kind))
      await persistFacts(this.db, this.project, row);
    return row;
  }
  async update(id: string, status: string, body: object): Promise<Entry> {
    if (this.db instanceof pg.Pool)
      return this.atomic((s) => s.update(id, status, body));
    const row = (
      await this.db.query<Entry>(
        "update marrai.records set status=$3,body=$4 where project_id=$1 and id=$2 returning *",
        [this.project.id, id, status, body],
      )
    ).rows[0];
    if (row && normalizedKinds.has(row.kind))
      await persistFacts(this.db, this.project, row);
    return row;
  }
  async enqueue(source: string, kind: string, payload: object) {
    await this.db.query(
      `insert into marrai.jobs(project_id,source_id,kind,payload) values($1,$2,$3,$4) on conflict(project_id,source_id,kind) do nothing`,
      [this.project.id, source, kind, payload],
    );
  }
  atomic<T>(fn: (store: Store) => Promise<T>) {
    return transaction((c) => fn(new Store(this.project, c)));
  }
}

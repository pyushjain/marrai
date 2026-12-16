import { PassThrough } from "node:stream";
import { z } from "zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  AxiomEvent,
  AxiomThread,
  AxiomTurn,
  Entry,
  InvestigationResult,
} from "@marrai/contracts";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { submitInTransaction } from "../jobs.ts";
import type { Scope } from "../routes.ts";
import { answerConversation } from "./conversation.ts";
import { investigationView } from "./investigation-view.ts";
import { keyOf } from "./routes.ts";

const threadSchema = z.union([z.literal("main"), z.uuid()]);
const path = "/v1/projects/:org/conversations";
const params = z.object({ thread: threadSchema });
const turnParams = z.object({ thread: threadSchema, turnId: z.uuid() });
const message = z.strictObject({
  question: z.string().trim().min(1).max(1000),
  parentId: z.uuid().optional(),
});
const patch = z.strictObject({
  title: z.string().trim().min(1).max(160).optional(),
  saved: z.boolean().optional(),
});
const listQuery = z.object({ query: z.string().trim().max(200).optional() });
type TurnBody = Pick<AxiomTurn, "question" | "answer" | "error"> & {
  thread: string;
  investigationIds: string[];
  parentId?: string;
  suggestedFollowUps?: string[];
};
type TurnRow = Entry<TurnBody> & { dedupe?: string };
type ThreadRow = AxiomThread & { saved: boolean; updatedAt: string };

async function history(s: Store, thread: string, lock = false) {
  return (
    await s.db.query<TurnRow>(
      `select * from marrai.records where project_id=$1 and kind='axiom_turn'
      and body->>'thread'=$2 order by observed_at,id ${lock ? "for update" : ""}`,
      [s.project.id, thread],
    )
  ).rows;
}

async function renderTurns(s: Store, rows: TurnRow[]): Promise<AxiomTurn[]> {
  const ids = [...new Set(rows.flatMap((row) => row.body.investigationIds))];
  const investigations = ids.length
    ? (
        await s.db.query<Entry>(
          "select * from marrai.records where project_id=$1 and kind='investigation' and id=any($2::uuid[])",
          [s.project.id, ids],
        )
      ).rows
    : [];
  const byId = new Map(
    investigations.map((row) => [row.id, investigationView(row)]),
  );
  return rows.map(({ id, body, status, observed_at }) => {
    const expired =
      status === "running" &&
      Date.now() - new Date(observed_at).getTime() > 120_000;
    const investigations = body.investigationIds.flatMap(
      (id) => byId.get(id) ?? [],
    );
    const suggestedFollowUps =
      body.suggestedFollowUps ??
      investigations
        .flatMap((entry) =>
          Array.isArray(entry.body.followUps) ? entry.body.followUps : [],
        )
        .filter((entry): entry is string => typeof entry === "string");
    return {
      id,
      question: body.question,
      answer: body.answer,
      status: expired ? "failed" : (status as AxiomTurn["status"]),
      error: expired ? "The response was interrupted." : body.error,
      investigations,
      suggestedFollowUps: [...new Set(suggestedFollowUps)].slice(0, 3),
      createdAt: new Date(observed_at).toISOString(),
    };
  });
}

function titleOf(question: string) {
  const clean = question.replace(/\s+/g, " ").trim();
  return (clean.length > 80 ? clean.slice(0, 77).trimEnd() + "…" : clean).slice(
    0,
    160,
  );
}

export function conversationRoutes(
  app: FastifyInstance,
  scope: Scope,
  answer = answerConversation,
) {
  app.get(path, async (r) => {
    const s = await scope(r);
    const { query } = listQuery.parse(r.query ?? {});
    return (
      await s.db.query<ThreadRow>(
        `select c.id,c.title,c.saved,c.updated_at as "updatedAt",
          count(t.id)::int as "turnCount"
         from marrai.conversations c
         left join marrai.records t on t.project_id=c.project_id
           and t.kind='axiom_turn' and t.body->>'thread'=c.id
         where c.project_id=$1 and (
           $2='' or c.title ilike $3 or exists (
             select 1 from marrai.records r
             where r.project_id=c.project_id and r.kind='axiom_turn'
               and r.body->>'thread'=c.id
               and (r.body->>'question' ilike $3 or r.body->>'answer' ilike $3)
           )
         )
         group by c.project_id,c.id,c.title,c.saved,c.updated_at
         order by c.saved desc,c.updated_at desc limit 100`,
        [s.project.id, query ?? "", `%${query ?? ""}%`],
      )
    ).rows;
  });
  app.get(path + "/:thread", async (r) => {
    const s = await scope(r);
    return renderTurns(s, await history(s, params.parse(r.params).thread));
  });
  app.patch(path + "/:thread", async (r) => {
    const s = await scope(r);
    const { thread } = params.parse(r.params);
    const input = patch.parse(r.body);
    if (input.title === undefined && input.saved === undefined)
      throw new ApiError(400, "invalid_request", "Provide a title or saved flag.");
    const row = (
      await s.db.query<ThreadRow>(
        `update marrai.conversations set
           title=coalesce($3,title), saved=coalesce($4,saved), updated_at=now()
         where project_id=$1 and id=$2
         returning id,title,saved,updated_at as "updatedAt"`,
        [s.project.id, thread, input.title ?? null, input.saved ?? null],
      )
    ).rows[0];
    if (!row)
      throw new ApiError(404, "not_found", "Conversation not found.");
    return row;
  });
  app.delete(path + "/:thread", async (r) => {
    const s = await scope(r);
    const { thread } = params.parse(r.params);
    await s.atomic(async (tx) => {
      await tx.db.query(
        "delete from marrai.records where project_id=$1 and kind='axiom_turn' and body->>'thread'=$2",
        [s.project.id, thread],
      );
      await tx.db.query(
        "delete from marrai.conversations where project_id=$1 and id=$2",
        [s.project.id, thread],
      );
    });
    return { deleted: true };
  });
  app.post(path + "/:thread/messages", async (r, reply) => {
    const s = await scope(r);
    const { thread } = params.parse(r.params);
    const input = message.parse(r.body);
    const key = keyOf(r);
    const { row, prior, duplicate } = await s.atomic(async (tx) => {
      await tx.db.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`${s.project.id}:${thread}`],
      );
      const prior = await history(tx, thread);
      const existing =
        key && prior.find((row) => row.dedupe === `${thread}:${key}`);
      if (existing) return { row: existing, prior, duplicate: true };
      if (
        prior.some(
          (row) =>
            row.status === "running" &&
            Date.now() - new Date(row.observed_at).getTime() <= 120_000,
        )
      )
        throw new ApiError(
          409,
          "turn_running",
          "Axiom is still responding in this conversation.",
        );
      const parentId =
        prior[0]?.body.parentId ?? (!prior.length ? input.parentId : undefined);
      if (parentId) await tx.get("investigation", parentId);
      const body: TurnBody = {
        thread,
        question: input.question,
        answer: "",
        investigationIds: [],
        parentId,
      };
      const row = (await tx.add({
        kind: "axiom_turn",
        title: input.question.slice(0, 120),
        status: "running",
        key: key ? `${thread}:${key}` : undefined,
        body,
      })) as TurnRow;
      await tx.db.query(
        `insert into marrai.conversations(project_id,id,title)
         values($1,$2,$3)
         on conflict(project_id,id) do update set updated_at=now()`,
        [tx.project.id, thread, titleOf(input.question)],
      );
      return { row, prior, duplicate: false };
    });
    await streamTurn(
      r,
      reply,
      s,
      row,
      prior,
      input.question,
      duplicate,
      answer,
    );
  });
  app.post(path + "/:thread/turns/:turnId/retry", async (r, reply) => {
    const s = await scope(r);
    const { thread, turnId } = turnParams.parse(r.params);
    const { row, prior } = await s.atomic(async (tx) => {
      await tx.db.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`${s.project.id}:${thread}`],
      );
      const rows = await history(tx, thread, true);
      const existing = rows.find((row) => row.id === turnId);
      if (!existing)
        throw new ApiError(404, "not_found", "Turn not found in this conversation.");
      if (existing.status !== "failed")
        throw new ApiError(409, "turn_not_failed", "Only failed responses can be retried.");
      if (
        rows.some(
          (row) =>
            row.id !== turnId &&
            row.status === "running" &&
            Date.now() - new Date(row.observed_at).getTime() <= 120_000,
        )
      )
        throw new ApiError(409, "turn_running", "Axiom is still responding in this conversation.");
      const body: TurnBody = {
        thread,
        question: existing.body.question,
        answer: "",
        investigationIds: [],
        ...(existing.body.parentId ? { parentId: existing.body.parentId } : {}),
      };
      const updated = (
        await tx.db.query<TurnRow>(
          `update marrai.records
           set status='running',body=$3,observed_at=now()
           where project_id=$1 and id=$2 and kind='axiom_turn'
           returning *`,
          [tx.project.id, turnId, body],
        )
      ).rows[0];
      await tx.db.query(
        `insert into marrai.conversations(project_id,id,title)
         values($1,$2,$3)
         on conflict(project_id,id) do update set updated_at=now()`,
        [tx.project.id, thread, titleOf(existing.body.question)],
      );
      return {
        row: { ...updated, body, status: "running", observed_at: new Date().toISOString() },
        prior: rows.filter((row) => row.id !== turnId),
      };
    });
    await streamTurn(r, reply, s, row, prior, row.body.question, false, answer);
  });
}

async function streamTurn(
  r: FastifyRequest,
  reply: FastifyReply,
  s: Store,
  row: TurnRow,
  prior: TurnRow[],
  question: string,
  duplicate: boolean,
  answer: typeof answerConversation,
) {
  const stream = new PassThrough();
  const emit = (event: AxiomEvent) => stream.write(JSON.stringify(event) + "\n");
  const [current] = await renderTurns(s, [row]);
  if (duplicate) {
    emit({ type: "turn", turn: current });
    stream.end();
  } else {
    emit({ type: "turn", turn: current });
    void respond()
      .catch((err) => {
        r.log.error({ err, turnId: row.id }, "Could not persist Axiom response");
        emit({
          type: "turn",
          turn: {
            ...current,
            status: "failed",
            error: "Axiom could not save its response.",
          },
        });
      })
      .finally(() => stream.end());
  }
  return reply
    .header("Cache-Control", "no-store")
    .type("application/x-ndjson")
    .send(stream);

  async function respond() {
    let body = row.body;
    let status: AxiomTurn["status"] = "completed";
    let streamed = "";
    try {
      const parent = body.parentId
        ? await s.get<InvestigationResult>("investigation", body.parentId)
        : undefined;
      const priorTurns = await renderTurns(s, prior);
      const messages = priorTurns.flatMap((turn) => [
        { role: "user" as const, content: turn.question },
        {
          role: "assistant" as const,
          content:
            [
              turn.answer,
              ...turn.investigations.map((entry) =>
                JSON.stringify({
                  title: entry.title,
                  status: entry.status,
                  summary: entry.body.summary,
                  evidence: entry.body.evidence,
                  memories: entry.body.memories,
                  approvals: entry.body.approvals,
                  error: entry.body.error,
                }),
              ),
            ]
              .filter(Boolean)
              .join("\n") ||
            (turn.status === "failed"
              ? "The response failed."
              : "The response is pending."),
        },
      ]);
      if (parent)
        messages.unshift(
          { role: "user", content: parent.body.task ?? parent.title },
          {
            role: "assistant",
            content: parent.body.summary ?? `Analysis status: ${parent.status}`,
          },
        );
      messages.push({ role: "user", content: question });
      const result = await answer(
        s,
        messages,
        (delta) => {
          streamed += delta;
          emit({ type: "text", delta });
        },
        async (task) => {
          const updated = await s.atomic(async (tx) => {
            const job = await submitInTransaction(
              tx,
              "investigation",
              task,
              { task, transcript: messages },
              row.id,
            );
            const next = {
              ...body,
              investigationIds: [...body.investigationIds, job.id],
            };
            const saved = (await tx.update(row.id, "running", next)) as TurnRow;
            return { job, saved };
          });
          body = updated.saved.body;
          current.investigations.push(investigationView(updated.job));
          emit({ type: "turn", turn: { ...current, answer: streamed } });
          return updated.job.id;
        },
        undefined,
        (label) => emit({ type: "progress", label }),
      );
      body = {
        ...body,
        answer: result.answer,
        suggestedFollowUps: result.suggestedFollowUps,
      };
      const artifact = result.artifact;
      if (artifact) {
        await s.atomic(async (tx) => {
          const saved = await tx.add({
            kind: "investigation",
            title: artifact.title,
            body: artifact,
            provider: artifact.provider,
          });
          body = {
            ...body,
            investigationIds: [...body.investigationIds, saved.id],
          };
          await tx.update(row.id, status, body);
        });
      } else await s.update(row.id, status, body);
      await s.db.query(
        "update marrai.conversations set updated_at=now() where project_id=$1 and id=$2",
        [s.project.id, row.body.thread],
      );
    } catch (error) {
      status = "failed";
      body = {
        ...body,
        answer: streamed,
        error:
          error instanceof ApiError
            ? error.message
            : "Axiom could not complete the response. Try again.",
      };
      r.log.warn({ err: error, turnId: row.id }, "Axiom response failed");
      await s.update(row.id, status, body);
    }
    const [turn] = await renderTurns(s, [{ ...row, status, body }]);
    emit({ type: "turn", turn });
  }
}

import { PassThrough } from "node:stream";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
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
const message = z.strictObject({
  question: z.string().trim().min(1).max(1000),
  parentId: z.uuid().optional(),
});
type TurnBody = Pick<AxiomTurn, "question" | "answer" | "error"> & {
  thread: string;
  investigationIds: string[];
  parentId?: string;
};
type TurnRow = Entry<TurnBody> & { dedupe?: string };

async function history(s: Store, thread: string) {
  return (
    await s.db.query<TurnRow>(
      `select * from marrai.records where project_id=$1 and kind='axiom_turn'
      and body->>'thread'=$2 order by observed_at,id`,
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
    return {
      id,
      question: body.question,
      answer: body.answer,
      status: expired ? "failed" : (status as AxiomTurn["status"]),
      error: expired ? "The response was interrupted." : body.error,
      investigations: body.investigationIds.flatMap((id) => byId.get(id) ?? []),
    };
  });
}

export function conversationRoutes(
  app: FastifyInstance,
  scope: Scope,
  answer = answerConversation,
) {
  app.get(path, async (r) => {
    const s = await scope(r);
    return (
      await s.db.query<AxiomThread>(
        `select id,title from (
        select distinct on (body->>'thread') body->>'thread' as id,title,observed_at
        from marrai.records where project_id=$1 and kind='axiom_turn'
        order by body->>'thread', observed_at, marrai.records.id
      ) threads order by observed_at desc limit 50`,
        [s.project.id],
      )
    ).rows;
  });
  app.get(path + "/:thread", async (r) => {
    const s = await scope(r);
    return renderTurns(s, await history(s, params.parse(r.params).thread));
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
      return { row, prior, duplicate: false };
    });
    const stream = new PassThrough();
    const emit = (event: AxiomEvent) =>
      stream.write(JSON.stringify(event) + "\n");
    const [current] = await renderTurns(s, [row]);
    if (duplicate) {
      emit({ type: "turn", turn: current });
      stream.end();
    } else {
      emit({ type: "turn", turn: current });
      void respond()
        .catch((err) => {
          r.log.error(
            { err, turnId: row.id },
            "Could not persist Axiom response",
          );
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
              content:
                parent.body.summary ?? `Analysis status: ${parent.status}`,
            },
          );
        messages.push({ role: "user", content: input.question });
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
              const saved = (await tx.update(
                row.id,
                "running",
                next,
              )) as TurnRow;
              return { job, saved };
            });
            body = updated.saved.body;
            current.investigations.push(investigationView(updated.job));
            emit({ type: "turn", turn: { ...current, answer: streamed } });
            return updated.job.id;
          },
        );
        body = { ...body, answer: result.answer };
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
  });
}

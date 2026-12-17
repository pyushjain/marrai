import { config } from "../config.ts";
import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import { z } from "zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  AxiomArtifact,
  AxiomEvent,
  AxiomThread,
  AxiomTurn,
  AxiomUiBlock,
  ComparisonArm,
  Entry,
  InvestigationResult,
  MemoryActivityStep,
  MemoryAttribution,
  TurnComparison,
} from "@marrai/contracts";
import type { Store } from "../db.ts";
import { ApiError } from "../errors.ts";
import { hash, remember, saveExperience } from "./learning.ts";
import { assertPublicWriteAllowed, type Scope } from "../routes.ts";
import { answerConversation } from "./conversation.ts";
import { investigationView } from "./investigation-view.ts";
import { keyOf } from "./routes.ts";
import {
  plainTextSummary,
  buildComparisonDiff,
  generateConversationTitle,
} from "./ui-builder.ts";

const threadSchema = z.union([z.literal("main"), z.uuid()]);
const path = "/v1/projects/:org/conversations";
const params = z.object({ thread: threadSchema });
const turnParams = z.object({ thread: threadSchema, turnId: z.uuid() });
const message = z.strictObject({
  question: z.string().trim().min(1).max(1000),
  parentId: z.uuid().optional(),
  memoryEnabled: z.boolean().optional(),
  artifactContext: z
    .strictObject({
      title: z.string().trim().min(1).max(200),
      summary: z.string().trim().max(500).optional(),
    })
    .optional(),
});
const retryBody = z.strictObject({
  memoryEnabled: z.boolean().optional(),
});
const regenerateBody = z.strictObject({
  memoryEnabled: z.boolean().optional(),
});
const feedbackBody = z.strictObject({
  feedback: z.enum(["up", "down"]).nullable().optional(),
  category: z
    .enum(["decision", "constraint", "learned_insight", "user_feedback"])
    .optional(),
  note: z.string().trim().min(1).max(1000).optional(),
  retainToMemory: z.boolean().optional(),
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
  memoryEnabled?: boolean;
  memoryActivity?: MemoryActivityStep[];
  memories?: MemoryAttribution[];
  uiBlocks?: AxiomUiBlock[];
  artifacts?: AxiomArtifact[];
  comparison?: TurnComparison;
  feedback?: "up" | "down";
  memoryRetention?: AxiomTurn["memoryRetention"];
  suggestedFollowUps?: string[];
  artifactContext?: { title: string; summary?: string };
};
type TurnRow = Entry<TurnBody> & { dedupe?: string; retained?: boolean };
type ThreadRow = AxiomThread & { saved: boolean; updatedAt: string };

async function history(s: Store, thread: string, lock = false) {
  return (
    await s.db.query<TurnRow>(
      `select r.*, exists(select 1 from marrai.jobs j where j.project_id=r.project_id
      and j.source_id=(r.body->'memoryRetention'->>'sourceId')::uuid and j.kind='retain'
      and j.status='completed' and j.result->>'confirmedAt' is not null) as retained
      from marrai.records r where project_id=$1 and kind='axiom_turn'
      and body->>'thread'=$2 order by observed_at,id ${lock ? "for update" : ""}`,
      [s.project.id, thread],
    )
  ).rows;
}

function attachInvestigationToBlocks(
  blocks: AxiomUiBlock[] | undefined,
  investigations: Entry[],
): AxiomUiBlock[] | undefined {
  if (!blocks?.length) return blocks;
  const approvalsById = new Map<
    string,
    {
      investigationId: string;
      status: "pending" | "approved" | "rejected";
      decidedAt?: string;
      resultId?: string;
    }
  >();
  for (const inv of investigations) {
    const list = Array.isArray(inv.body.approvals)
      ? (inv.body.approvals as {
          id: string;
          status: "pending" | "approved" | "rejected";
          decidedAt?: string;
          resultId?: string;
        }[])
      : [];
    for (const a of list) {
      approvalsById.set(a.id, {
        investigationId: inv.id,
        status: a.status,
        decidedAt: a.decidedAt,
        resultId: a.resultId,
      });
    }
  }
  return blocks.map((block) => {
    if (block.type !== "approval_request") return block;
    const live = approvalsById.get(block.approvalId);
    if (!live) return block;
    return {
      ...block,
      investigationId: live.investigationId,
      status: live.status,
      ...(live.decidedAt ? { decidedAt: live.decidedAt } : {}),
      ...(live.resultId ? { resultId: live.resultId } : {}),
    };
  });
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
  return rows.map(({ id, body, status, observed_at, retained }) => {
    const expired =
      status === "running" &&
      Date.now() - new Date(observed_at).getTime() > 120_000;
    const invs = body.investigationIds.flatMap((iid) => byId.get(iid) ?? []);
    const suggestedFollowUps =
      body.suggestedFollowUps ??
      invs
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
      memoryEnabled: body.memoryEnabled ?? true,
      memoryRetention: retained
        ? { ...body.memoryRetention, status: "retained" }
        : body.memoryRetention,
      ...(body.memoryActivity?.length
        ? { memoryActivity: body.memoryActivity }
        : {}),
      ...(body.memories?.length ? { memories: body.memories } : {}),
      ...(body.uiBlocks?.length
        ? { uiBlocks: attachInvestigationToBlocks(body.uiBlocks, invs) }
        : {}),
      ...(body.artifacts?.length ? { artifacts: body.artifacts } : {}),
      ...(body.comparison ? { comparison: body.comparison } : {}),
      ...(body.feedback ? { feedback: body.feedback } : {}),
      investigations: invs,
      suggestedFollowUps: [...new Set(suggestedFollowUps)].slice(0, 3),
      createdAt: new Date(observed_at).toISOString(),
    };
  });
}

function titleOf(question: string) {
  return generateConversationTitle(question).slice(0, 160);
}

async function buildMessages(
  s: Store,
  prior: TurnRow[],
  questionText: string,
  parentId?: string,
  artifactContext?: { title: string; summary?: string },
) {
  const parent = parentId
    ? await s.get<InvestigationResult>("investigation", parentId)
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
              summary:
                typeof entry.body.summary === "string"
                  ? entry.body.summary.slice(0, 400)
                  : undefined,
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
  const promptQuestion = artifactContext
    ? `[Regarding artifact "${artifactContext.title}"${artifactContext.summary ? `: ${artifactContext.summary}` : ""}]\n${questionText}`
    : questionText;
  messages.push({ role: "user", content: promptQuestion });
  return messages;
}

export function conversationRoutes(
  app: FastifyInstance,
  scope: Scope,
  answer = answerConversation,
) {
  const chatOptions = config.PUBLIC_WORKSPACE_ORG_ID
    ? { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }
    : {};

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
         order by c.saved desc,c.updated_at desc`,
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
      throw new ApiError(
        400,
        "invalid_request",
        "Provide a title or saved flag.",
      );
    const row = (
      await s.db.query<ThreadRow>(
        `update marrai.conversations set
           title=coalesce($3,title), saved=coalesce($4,saved), updated_at=now()
         where project_id=$1 and id=$2
         returning id,title,saved,updated_at as "updatedAt"`,
        [s.project.id, thread, input.title ?? null, input.saved ?? null],
      )
    ).rows[0];
    if (!row) throw new ApiError(404, "not_found", "Conversation not found.");
    return row;
  });

  app.delete(path + "/:thread", async (r) => {
    const s = await scope(r);
    assertPublicWriteAllowed(s.project.org_id);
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

  app.post(path + "/:thread/messages", chatOptions, async (r, reply) => {
    const s = await scope(r);
    const { thread } = params.parse(r.params);
    const input = message.parse(r.body);
    const memoryEnabled = input.memoryEnabled !== false;
    const key = keyOf(r);
    const generatedTitle = titleOf(input.question);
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
        memoryEnabled,
        investigationIds: [],
        parentId,
        ...(input.artifactContext
          ? { artifactContext: input.artifactContext }
          : {}),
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
        [tx.project.id, thread, generatedTitle],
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
    const input = retryBody.parse(r.body ?? {});
    const { row, prior } = await s.atomic(async (tx) => {
      await tx.db.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`${s.project.id}:${thread}`],
      );
      const rows = await history(tx, thread, true);
      const existing = rows.find((row) => row.id === turnId);
      if (!existing)
        throw new ApiError(
          404,
          "not_found",
          "Turn not found in this conversation.",
        );
      if (existing.status !== "failed")
        throw new ApiError(
          409,
          "turn_not_failed",
          "Only failed responses can be retried.",
        );
      if (
        rows.some(
          (row) =>
            row.id !== turnId &&
            row.status === "running" &&
            Date.now() - new Date(row.observed_at).getTime() <= 120_000,
        )
      )
        throw new ApiError(
          409,
          "turn_running",
          "Axiom is still responding in this conversation.",
        );
      const memoryEnabled =
        input.memoryEnabled ?? existing.body.memoryEnabled ?? true;
      const body: TurnBody = {
        thread,
        question: existing.body.question,
        answer: "",
        memoryEnabled,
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
      const index = rows.findIndex((row) => row.id === turnId);
      return {
        row: {
          ...updated,
          body,
          status: "running",
          observed_at: new Date().toISOString(),
        },
        prior: rows.slice(0, index),
      };
    });
    await streamTurn(r, reply, s, row, prior, row.body.question, false, answer);
  });

  app.post(path + "/:thread/turns/:turnId/regenerate", chatOptions, async (r, reply) => {
    const s = await scope(r);
    const { thread, turnId } = turnParams.parse(r.params);
    const input = regenerateBody.parse(r.body ?? {});
    const { row, prior } = await s.atomic(async (tx) => {
      await tx.db.query(
        "select pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`${s.project.id}:${thread}`],
      );
      const rows = await history(tx, thread, true);
      const index = rows.findIndex((row) => row.id === turnId);
      const existing = rows[index];
      if (!existing)
        throw new ApiError(
          404,
          "not_found",
          "Turn not found in this conversation.",
        );
      if (
        rows.some(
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
      const memoryEnabled =
        input.memoryEnabled ?? existing.body.memoryEnabled ?? true;
      const body: TurnBody = {
        thread,
        question: existing.body.question,
        answer: "",
        memoryEnabled,
        investigationIds: [],
        ...(existing.body.parentId ? { parentId: existing.body.parentId } : {}),
        artifactContext: existing.body.artifactContext,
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
      return {
        row: {
          ...updated,
          body,
          status: "running",
          observed_at: new Date().toISOString(),
        },
        prior: rows.slice(0, index),
      };
    });
    await streamTurn(r, reply, s, row, prior, row.body.question, false, answer);
  });

  const comparing = new Set<string>();
  app.post(path + "/:thread/turns/:turnId/compare", chatOptions, async (r, reply) => {
    const s = await scope(r);
    const { thread, turnId } = turnParams.parse(r.params);
    const rows = await history(s, thread);
    const index = rows.findIndex((row) => row.id === turnId);
    const existing = rows[index];
    if (!existing)
      throw new ApiError(
        404,
        "not_found",
        "Turn not found in this conversation.",
      );
    if (existing.status !== "completed")
      throw new ApiError(
        409,
        "turn_not_completed",
        "Wait for the response to finish before comparing memory modes.",
      );

    const prior = rows.slice(0, index);
    const lock = s.project.id + ":" + turnId;
    if (comparing.has(lock))
      throw new ApiError(
        409,
        "already_comparing",
        "This answer is already being compared.",
      );
    comparing.add(lock);
    const baseMemoryEnabled = existing.body.memoryEnabled !== false;
    const oppositeMemoryEnabled = !baseMemoryEnabled;
    const stream = new PassThrough();
    const emit = (event: AxiomEvent) =>
      stream.write(JSON.stringify(event) + "\n");

    const comparisonId = randomUUID();
    const baseArm: ComparisonArm = {
      answer: existing.body.answer,
      memoryEnabled: baseMemoryEnabled,
      latencyMs: 0,
      evidenceCount: existing.body.uiBlocks?.length ?? 0,
      memoriesUsed: baseMemoryEnabled
        ? (existing.body.memories?.length ?? 0)
        : 0,
      ...(baseMemoryEnabled && existing.body.memories?.length
        ? { memories: existing.body.memories }
        : {}),
      ...(existing.body.uiBlocks?.length
        ? { uiBlocks: existing.body.uiBlocks }
        : {}),
      ...(existing.body.memoryActivity?.length
        ? { memoryActivity: existing.body.memoryActivity }
        : {}),
    };

    const runningComparison: TurnComparison = {
      id: comparisonId,
      question: existing.body.question,
      createdAt: new Date().toISOString(),
      status: "running",
      ...(baseMemoryEnabled
        ? { withMemory: baseArm }
        : { withoutMemory: baseArm }),
    };
    emit({ type: "comparison", turnId, comparison: runningComparison });

    void (async () => {
      let body = existing.body;
      try {
        const messages = await buildMessages(
          s,
          prior,
          existing.body.question,
          existing.body.parentId,
          existing.body.artifactContext,
        );
        emit({
          type: "progress",
          label: oppositeMemoryEnabled
            ? "Generating comparison with Hindsight memory ON"
            : "Generating stateless baseline with memory OFF",
          kind: oppositeMemoryEnabled ? "memory" : "thinking",
        });

        const oppositeResult = await answer(
          s,
          messages,
          (delta) => emit({ type: "text", delta }),
          undefined,
          (label, kind) => emit({ type: "progress", label, kind }),
          {
            memoryEnabled: oppositeMemoryEnabled,
            turnId: `${turnId}-compare`,
            onMemoryActivity: (step) => emit({ type: "memory_activity", step }),
          },
        );

        const oppositeArm: ComparisonArm = {
          answer: oppositeResult.answer,
          memoryEnabled: oppositeMemoryEnabled,
          latencyMs: oppositeResult.latencyMs ?? 0,
          evidenceCount: oppositeResult.evidenceCount ?? 0,
          memoriesUsed: oppositeMemoryEnabled
            ? (oppositeResult.memories?.length ?? 0)
            : 0,
          ...(oppositeMemoryEnabled && oppositeResult.memories?.length
            ? { memories: oppositeResult.memories }
            : {}),
          ...(oppositeResult.uiBlocks?.length
            ? { uiBlocks: oppositeResult.uiBlocks }
            : {}),
          ...(oppositeResult.memoryActivity?.length
            ? { memoryActivity: oppositeResult.memoryActivity }
            : {}),
        };

        const withoutMemory = baseMemoryEnabled ? oppositeArm : baseArm;
        const withMemory = baseMemoryEnabled ? baseArm : oppositeArm;
        const diff = buildComparisonDiff(withoutMemory, withMemory);

        const completed: TurnComparison = {
          id: comparisonId,
          question: existing.body.question,
          createdAt: runningComparison.createdAt,
          status: "completed",
          withoutMemory,
          withMemory,
          diff,
        };
        body = await mergeTurn(s, existing, { comparison: completed });
        emit({ type: "comparison", turnId, comparison: completed });
        const [turn] = await renderTurns(s, [{ ...existing, body }]);
        emit({ type: "turn", turn });
      } catch (error) {
        const failed: TurnComparison = {
          ...runningComparison,
          status: "failed",
          error:
            error instanceof ApiError
              ? error.message
              : "Could not generate the comparison. Try again.",
        };
        await mergeTurn(s, existing, { comparison: failed }).catch(() => {});
        emit({ type: "comparison", turnId, comparison: failed });
      } finally {
        comparing.delete(lock);
        stream.end();
      }
    })();

    return reply
      .header("Cache-Control", "no-store")
      .type("application/x-ndjson")
      .send(stream);
  });

  app.patch(path + "/:thread/turns/:turnId/feedback", async (r) => {
    const s = await scope(r);
    const { thread, turnId } = turnParams.parse(r.params);
    const input = feedbackBody.parse(r.body);
    const rows = await history(s, thread);
    const existing = rows.find((row) => row.id === turnId);
    if (!existing)
      throw new ApiError(
        404,
        "not_found",
        "Turn not found in this conversation.",
      );
    const patch: Partial<TurnBody> = {};
    if (input.feedback !== undefined)
      patch.feedback = input.feedback ?? undefined;
    if (input.retainToMemory ?? Boolean(input.note)) {
      if (existing.status !== "completed")
        throw new ApiError(
          409,
          "turn_not_completed",
          "Wait for the answer to finish.",
        );
      const category =
        input.category ?? (input.feedback ? "user_feedback" : "decision");
      const verdict =
        input.feedback === "down"
          ? "unhelpful or rejected"
          : input.feedback === "up"
            ? "helpful or approved"
            : "saved";
      const title = `Response ${verdict} · ${existing.body.question}`.slice(
        0,
        180,
      );
      const text = `I advised the ${s.project.domain} team on "${plainTextSummary(existing.body.question, 150)}". My response was "${plainTextSummary(existing.body.answer, 450)}". The user marked it as ${verdict}.${input.note ? " User " + category.replaceAll("_", " ") + ": " + input.note : ""}`;
      const item = { title, text, turnId, category };
      const saved = await saveExperience(s, item, "feedback:" + hash(item));
      patch.memoryRetention = {
        status: saved.receipt ? "retained" : "queued",
        summary: input.note ?? title,
        sourceId: saved.sourceId,
      };
    }
    const nextBody = await mergeTurn(s, existing, patch);
    const [turn] = await renderTurns(s, [{ ...existing, body: nextBody }]);
    return turn;
  });
}

// Keep a late comparison or synchronous feedback receipt from overwriting
// edits saved while the remote call was in flight.
async function mergeTurn(
  s: Store,
  existing: TurnRow,
  patch: Partial<TurnBody>,
) {
  return s.atomic(async (tx) => {
    const current = (await history(tx, existing.body.thread, true)).find(
      (r) => r.id === existing.id,
    );
    if (
      !current ||
      current.status !== "completed" ||
      current.body.answer !== existing.body.answer
    )
      throw new ApiError(
        409,
        "turn_changed",
        "The answer changed. Refresh this conversation.",
      );
    const body = { ...current.body, ...patch };
    await tx.update(existing.id, current.status, body);
    return body;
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
    const memoryEnabled = body.memoryEnabled !== false;
    try {
      const messages = await buildMessages(
        s,
        prior,
        question,
        body.parentId,
        body.artifactContext,
      );
      const result = await answer(
        s,
        messages,
        (delta) => {
          streamed += delta;
          emit({ type: "text", delta });
        },
        undefined,
        (label, kind) => emit({ type: "progress", label, kind }),
        {
          memoryEnabled,
          turnId: row.id,
          onMemoryActivity: (step) => emit({ type: "memory_activity", step }),
        },
      );

      const artifact = result.artifact;
      body = {
        ...body,
        answer: result.answer,
        memoryEnabled,
        memoryActivity: result.memoryActivity,
        memories: result.memories,
        uiBlocks: result.uiBlocks,
        artifacts: result.artifacts,
        suggestedFollowUps: result.suggestedFollowUps,
      };
      await s.atomic(async (tx) => {
        body.memoryRetention = { status: "skipped" };
        if (result.learning) {
          const source = await tx.add({
            kind: "context",
            key: "turn:" + row.id,
            title: question.slice(0, 180),
            body: { summary: result.learning, turnId: row.id },
          });
          await remember(
            tx,
            source,
            "learned_insight",
            String(source.body.summary),
          );
          body.memoryRetention = {
            status: "queued",
            summary: String(source.body.summary),
            sourceId: source.id,
          };
        }
        if (artifact) {
          const saved = await tx.add({
            kind: "investigation",
            title: artifact.title,
            body: artifact,
            provider: artifact.provider,
          });
          const patchedBlocks = result.uiBlocks?.map((block) =>
            block.type === "approval_request"
              ? { ...block, investigationId: saved.id }
              : block,
          );
          body = {
            ...body,
            ...(patchedBlocks ? { uiBlocks: patchedBlocks } : {}),
            investigationIds: [...body.investigationIds, saved.id],
          };
        }
        await tx.update(row.id, status, body);
      });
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

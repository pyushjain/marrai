import {
  axiomArtifact,
  axiomUiBlock,
  memoryAttribution,
  type AxiomArtifact,
  type AxiomUiBlock,
  type ComparisonArm,
  type Evidence,
  type InvestigationApproval,
  type InvestigationCard,
  type MemoryAttribution,
  type MemoryUnit,
  type TurnComparison,
} from "@marrai/contracts";

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "from",
  "have",
  "were",
  "been",
  "into",
  "your",
  "about",
  "their",
  "there",
  "which",
  "would",
  "could",
  "should",
  "what",
  "when",
  "where",
  "they",
  "them",
  "than",
  "then",
  "also",
  "more",
  "most",
  "some",
  "such",
  "only",
  "very",
  "just",
  "over",
  "after",
  "before",
  "because",
]);

function keywordsOf(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  return new Set(words.filter((w) => !STOP_WORDS.has(w)));
}

function cleanSnippet(text: string, max = 220): string {
  const stripped = text
    .replace(/Source record:\s*[0-9a-f-]+\.?\s*/gi, "")
    .replace(/Data origin:\s*\w+\.?\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= max) return stripped;
  return stripped.slice(0, max - 1).trimEnd() + "…";
}

export function plainTextSummary(markdown: string, max = 260) {
  const prose = markdown
    .split(/\r?\n/)
    .filter((line) => !/^\s*\||\|.*\|/.test(line))
    .map((line) =>
      line
        .replace(/^\s*(?:#{1,6}|[-+*>]|\d+[.)])\s+/, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`]/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" ")
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");
  return cleanSnippet(prose, max);
}
export function prioritize(units: MemoryUnit[]) {
  const rank = (u: MemoryUnit) =>
    u.factType === "experience" ? 0 : u.factType === "observation" ? 1 : 2;
  return [...units].sort((a, b) => rank(a) - rank(b));
}
function firstSentence(text: string, max = 140): string {
  const clean = cleanSnippet(text, max * 2);
  const split = clean.split(/(?<=[.!?])\s+/)[0] ?? clean;
  return split.length <= max ? split : split.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Generates a crisp, readable conversation title from the user's opening message
 * without spending extra LLM tokens.
 */
export function generateConversationTitle(question: string): string {
  const cleaned = question
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:hey\s+axiom[,!:\s]+|hi\s+axiom[,!:\s]+|axiom[,!:\s]+)/i, "")
    .replace(
      /^(?:can\s+you\s+(?:please\s+)?|could\s+you\s+(?:please\s+)?|please\s+)/i,
      "",
    )
    .replace(/^(?:tell\s+me\s+|help\s+me\s+)/i, "")
    .replace(/[.!]+$/, "")
    .trim();
  const base = cleaned || question.replace(/\s+/g, " ").trim();
  const titled = base.charAt(0).toUpperCase() + base.slice(1);
  return titled.length > 72 ? titled.slice(0, 69).trimEnd() + "…" : titled;
}

export function isUnsuccessfulMemory(text: string): boolean {
  return /\b(failed|unsuccessful|rejected|declined|no lift|no impact|did not work|didn't work|avoid|do not|don't|dropped|underperformed|wasted|reverted|abandoned)\b/i.test(
    text,
  );
}

export function isConstraintMemory(category: string, text: string): boolean {
  return (
    category === "constraint" ||
    category === "user_feedback" ||
    /\b(budget|constraint|limit|cap|policy|must not|cannot|can't|avoid|prefer|priority|prioritize|freeze|no redesign|approved|rejected)\b/i.test(
      text,
    )
  );
}

export function isOutcomeMemory(category: string, text: string): boolean {
  return (
    category === "learned_insight" ||
    category === "decision" ||
    category === "visibility_observation" ||
    /\b(outcome|result|improved|increased|declined|gained|lost|lift|impact|worked|tested|trial|previous)\b/i.test(
      text,
    )
  );
}

export function enrichMemories(
  units: MemoryUnit[],
  answer: string,
  sourceTitles: Map<string, string>,
): MemoryAttribution[] {
  const answerTerms = keywordsOf(answer);

  return prioritize(units).map((unit) => {
    const clean = cleanSnippet(unit.text, 1600);
    const title =
      (unit.sourceId ? sourceTitles.get(unit.sourceId) : undefined) ??
      firstSentence(clean, 100);
    const memTerms = keywordsOf(clean);
    const overlap = [...memTerms].filter((term) => answerTerms.has(term));
    const avoided = isUnsuccessfulMemory(clean);
    const constraint = isConstraintMemory(unit.category, clean);

    const influence =
      overlap.length >= 2
        ? `Also discussed in this answer — ${overlap.slice(0, 3).join(", ")}.`
        : "Retrieved for context. No clear textual match in the answer.";
    let decisionOrOutcome: string | undefined;
    if (avoided) {
      decisionOrOutcome = firstSentence(clean, 190);
    } else if (isOutcomeMemory(unit.category, clean) || constraint) {
      decisionOrOutcome = firstSentence(clean, 190);
    }

    return memoryAttribution.parse({
      id: unit.id,
      sourceId: unit.sourceId,
      factType: unit.factType,
      context: unit.context,
      title: title.slice(0, 220) || "Recalled memory",
      text: clean || unit.text.slice(0, 1600),
      category: unit.category.slice(0, 80) || "unknown",
      at: unit.at,
      origin: unit.origin.slice(0, 60),
      ...(unit.score !== undefined
        ? { score: Number(unit.score.toFixed(3)) }
        : {}),
      ...(decisionOrOutcome ? { decisionOrOutcome } : {}),
      ...(unit.sourceId && sourceTitles.has(unit.sourceId)
        ? { sourceLabel: sourceTitles.get(unit.sourceId)?.slice(0, 220) }
        : {}),
      ...(influence ? { influence } : {}),
    });
  });
}

export interface ToolRecord {
  tool: string;
  summary: string;
  data: Record<string, unknown>;
}

/**
 * Deterministically derives compact, validated generative UI blocks and
 * interactive side-panel artifacts directly from verified tool outputs and
 * recalled Hindsight memories. Zero extra LLM tokens spent reproducing data.
 */
export function buildGenerativeUi(input: {
  question: string;
  answer: string;
  domain: string;
  cards: InvestigationCard[];
  toolRecords: ToolRecord[];
  evidence: Evidence[];
  memories: MemoryAttribution[];
  approvals: InvestigationApproval[];
  investigationId?: string;
  turnId?: string;
}): { blocks: AxiomUiBlock[]; artifacts: AxiomArtifact[] } {
  const blocks: AxiomUiBlock[] = [];
  const artifacts: AxiomArtifact[] = [];
  const now = new Date().toISOString();
  const seenIds = new Set<string>();

  const pushBlock = (raw: AxiomUiBlock) => {
    const id = seenIds.has(raw.id) ? `${raw.id}-${blocks.length}` : raw.id;
    seenIds.add(id);
    const parsed = axiomUiBlock.safeParse({ ...raw, id });
    if (parsed.success) blocks.push(parsed.data);
  };

  for (const card of input.cards) {
    if (card.kind === "metrics") {
      pushBlock({
        id: `ui-${card.id}`,
        type: "metric_summary",
        title: card.title,
        period: card.period
          ? { from: card.period.from, to: card.period.to }
          : undefined,
        evidenceIds: card.evidenceIds,
        metrics: card.items.map((item) => {
          const [deltaRaw, ...rest] = item.note.split(" · ");
          const hasDelta = /^[+-]?\d/.test(deltaRaw.trim());
          const tone = hasDelta
            ? deltaRaw.trim().startsWith("+")
              ? "positive"
              : deltaRaw.trim().startsWith("-")
                ? "negative"
                : "neutral"
            : "neutral";
          return {
            label: item.label,
            value: item.value,
            ...(hasDelta ? { delta: deltaRaw.trim(), tone } : {}),
            note: (hasDelta ? rest.join(" · ") : item.note).slice(0, 220),
          };
        }),
      });
    } else if (card.kind === "trend" && card.points.length) {
      pushBlock({
        id: `ui-${card.id}`,
        type: "line_chart",
        title: card.title,
        period: card.period
          ? { from: card.period.from, to: card.period.to }
          : undefined,
        unit: "percent",
        evidenceIds: card.evidenceIds,
        series: card.brands.map((b) => ({
          key: b.id,
          label: b.name,
          own:
            b.name.toLowerCase() === input.domain.toLowerCase() ||
            input.domain.toLowerCase().includes(b.name.toLowerCase()),
        })),
        points: card.points.slice(-60).map((p) => ({
          label: p.at,
          values: p.values,
        })),
        note: card.note,
      });
    } else if (card.kind === "comparison" && card.rows.length) {
      pushBlock({
        id: `ui-${card.id}`,
        type: "comparison_chart",
        title: card.title,
        period: card.period
          ? { from: card.period.from, to: card.period.to }
          : undefined,
        evidenceIds: card.evidenceIds,
        rows: card.rows.map((r) => ({
          ...r,
          own: r.domain.toLowerCase() === input.domain.toLowerCase(),
        })),
        note: card.note,
      });
    } else if (card.kind === "breakdown" && card.rows.length) {
      if (card.id.startsWith("card-sources")) {
        const citationTool = input.toolRecords.find(
          (t) => t.tool === "analyze_citation_sources",
        );
        const rawSources = Array.isArray(citationTool?.data.sources)
          ? (citationTool.data.sources as Record<string, unknown>[])
          : [];
        if (rawSources.length) {
          pushBlock({
            id: `ui-${card.id}`,
            type: "citation_breakdown",
            title: card.title,
            period: card.period
              ? { from: card.period.from, to: card.period.to }
              : undefined,
            evidenceIds: card.evidenceIds,
            firstPartyAnswers: Number(
              citationTool?.data.firstPartyCitedAnswers ?? 0,
            ),
            totalSampledAnswers: Math.max(
              1,
              rawSources.reduce((n, s) => n + Number(s.answers ?? 0), 0),
            ),
            sources: rawSources.slice(0, 10).map((s) => {
              const dom = String(s.domain ?? "");
              return {
                domain: dom,
                kind: String(s.type ?? "third_party"),
                answers: Number(s.answers ?? 0),
                citations: Number(s.citations ?? 0),
                competitorOnly: Number(s.competitorOnlyAnswers ?? 0),
                usage: typeof s.usage === "number" ? s.usage : null,
                firstParty:
                  dom === input.domain || dom.endsWith(`.${input.domain}`),
              };
            }),
            note: card.note,
          });
        } else {
          pushBlock({
            id: `ui-${card.id}`,
            type: "bar_chart",
            title: card.title,
            unit: "count",
            orientation: "horizontal",
            evidenceIds: card.evidenceIds,
            bars: card.rows.slice(0, 10).map((r) => ({
              label: r.label,
              value: r.value,
              secondary: r.detail,
            })),
            note: card.note,
          });
        }
      } else if (
        card.id.startsWith("card-gaps") ||
        card.id.startsWith("card-keywords")
      ) {
        pushBlock({
          id: `ui-${card.id}`,
          type: "data_table",
          title: card.title,
          evidenceIds: card.evidenceIds,
          columns: card.id.startsWith("card-gaps")
            ? [
                { key: "item", label: "Prompt", align: "left" },
                {
                  key: "detail",
                  label: "Competitor & coverage",
                  align: "left",
                },
                { key: "value", label: "Missed answers", align: "right" },
              ]
            : [
                { key: "item", label: "Keyword", align: "left" },
                { key: "detail", label: "Movement", align: "left" },
                { key: "value", label: "Current pos.", align: "right" },
              ],
          rows: card.rows.slice(0, 15).map((r) => ({
            item: r.label,
            detail: r.detail,
            value: r.value,
          })),
          note: card.note,
        });
      } else {
        pushBlock({
          id: `ui-${card.id}`,
          type: "bar_chart",
          title: card.title,
          unit: "count",
          orientation: "horizontal",
          evidenceIds: card.evidenceIds,
          bars: card.rows.slice(0, 10).map((r) => ({
            label: r.label,
            value: r.value,
            secondary: r.detail,
          })),
          note: card.note,
        });
        if (
          card.id.startsWith("card-audit") &&
          card.rows.length > 0 &&
          card.rows[0].value > 0
        ) {
          pushBlock({
            id: `ui-checklist-${card.id}`,
            type: "checklist",
            title: "Technical fix checklist",
            subtitle:
              "Track audit remediation steps as your team resolves them",
            evidenceIds: card.evidenceIds,
            items: card.rows.slice(0, 6).map((r, idx) => ({
              id: `audit-check-${idx}`,
              label: `Resolve ${r.label} (${r.value} page${r.value === 1 ? "" : "s"})`,
              detail: r.detail,
            })),
          });
        }
      }
    } else if (card.kind === "actions" && card.items.length) {
      const topMemoryNote = input.memories[0]
        ? `${input.memories[0].category.replaceAll("_", " ")}: ${firstSentence(input.memories[0].text, 120)}`
        : undefined;
      pushBlock({
        id: `ui-${card.id}`,
        type: "action_plan",
        title: card.title || "Prioritized action plan",
        evidenceIds: card.evidenceIds,
        items: card.items.map((item, idx) => ({
          id: item.id,
          priority: idx === 0 ? "P0" : idx < 3 ? "P1" : "P2",
          title: item.title,
          rationale: item.rationale,
          effort: item.effort,
          confidence: item.confidence,
          ...(idx === 0 && topMemoryNote ? { memoryNote: topMemoryNote } : {}),
          evidenceIds: item.evidenceIds,
        })),
      });
      pushBlock({
        id: `ui-checklist-${card.id}`,
        type: "checklist",
        title: "Execution checklist",
        subtitle: "Check off steps as you implement this plan",
        evidenceIds: card.evidenceIds,
        items: card.items.map((item) => ({
          id: `check-${item.id}`,
          label: item.title,
          detail: `${item.effort} effort · ${item.confidence}`,
        })),
      });
    } else if (card.kind === "brief") {
      pushBlock({
        id: `ui-${card.id}`,
        type: "content_brief",
        title: card.title,
        evidenceIds: card.evidenceIds,
        targetPage: card.targetPage,
        angle: card.angle,
        outline: card.outline,
        notes: card.notes,
      });
    } else if (card.kind === "approval") {
      const live = input.approvals.find((a) => a.id === card.approvalId);
      pushBlock({
        id: `ui-${card.id}`,
        type: "approval_request",
        title: card.title,
        investigationId: input.investigationId ?? "pending",
        approvalId: card.approvalId,
        action: card.action,
        description: card.description,
        status: live?.status ?? card.status,
        decidedAt: live?.decidedAt,
        resultId: live?.resultId,
      });
    }
  }

  // Chronological memory timeline when user asks about past decisions/history or recalled >= 2 memories.
  const asksHistory =
    /\b(history|past|previous|timeline|decision|remember|what have we|constraint|lessons|earlier|memory)\b/i.test(
      input.question,
    );
  if (input.memories.length >= 2 && asksHistory) {
    const sorted = [...input.memories].sort((a, b) =>
      String(b.at ?? "").localeCompare(String(a.at ?? "")),
    );
    pushBlock({
      id: "ui-memory-timeline",
      type: "historical_timeline",
      title: "Historical decisions & business memory timeline",
      subtitle: `${sorted.length} verified records recalled from Hindsight`,
      items: sorted.slice(0, 12).map((m) => ({
        id: m.id,
        date: m.at,
        category: m.category,
        title: m.title,
        summary: cleanSnippet(m.text, 280),
        outcome: m.influence ?? m.decisionOrOutcome,
        sourceId: m.sourceId,
      })),
    });
  }

  // Assemble interactive side-panel artifacts when substantial outputs exist.
  const hasAnalysis = blocks.some((b) =>
    [
      "metric_summary",
      "line_chart",
      "comparison_chart",
      "citation_breakdown",
      "bar_chart",
      "data_table",
      "action_plan",
      "content_brief",
      "historical_timeline",
    ].includes(b.type),
  );

  if (hasAnalysis) {
    const artifactBlocks = blocks.filter((b) => b.type !== "approval_request");
    const kind: AxiomArtifact["kind"] = blocks.some(
      (b) => b.type === "action_plan",
    )
      ? "action_plan"
      : blocks.some((b) => b.type === "comparison_chart")
        ? "comparison"
        : blocks.some((b) => b.type === "citation_breakdown")
          ? "citation_analysis"
          : blocks.some((b) => b.type === "historical_timeline")
            ? "memory_timeline"
            : blocks.some((b) => b.type === "content_brief")
              ? "strategy"
              : blocks.some(
                    (b) => b.type === "line_chart" || b.type === "data_table",
                  )
                ? "chart_table"
                : "report";

    const artifactTitle =
      kind === "action_plan"
        ? `AI Search Action Plan · ${input.domain}`
        : kind === "comparison"
          ? `Competitor Visibility Comparison · ${input.domain}`
          : kind === "citation_analysis"
            ? `Citation & Gap Analysis · ${input.domain}`
            : kind === "memory_timeline"
              ? `Business Memory Timeline · ${input.domain}`
              : kind === "strategy"
                ? `Content Strategy Brief · ${input.domain}`
                : `Marketing Intelligence Report · ${input.domain}`;

    const artifactId = `artifact-${input.turnId ?? Date.now()}`;
    const parsedArtifact = axiomArtifact.safeParse({
      id: artifactId,
      kind,
      title: artifactTitle,
      subtitle: generateConversationTitle(input.question),
      summary: plainTextSummary(input.answer),
      markdown: input.answer.slice(0, 12000),
      blocks: artifactBlocks.slice(0, 12),
      evidenceIds: input.evidence.map((e) => e.id).slice(0, 24),
      createdAt: now,
      ...(input.turnId ? { turnId: input.turnId } : {}),
    });

    if (parsedArtifact.success) {
      artifacts.push(parsedArtifact.data);
      for (const block of blocks) {
        if (block.type !== "approval_request") {
          block.artifactId = artifactId;
        }
      }
    }
  }

  return { blocks: blocks.slice(0, 10), artifacts };
}

/**
 * Deterministic, grounded comparison diff between Memory OFF and Memory ON arms
 * using the actual recalled Hindsight memories and generated responses.
 */
export function buildComparisonDiff(
  withoutMemory: ComparisonArm,
  withMemory: ComparisonArm,
): NonNullable<TurnComparison["diff"]> {
  const memories = withMemory.memories ?? [];
  const offSentences = withoutMemory.answer
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*#\d.)\s]+/, "").trim())
    .filter((s) => s.length > 24);
  const onSentences = withMemory.answer
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*#\d.)\s]+/, "").trim())
    .filter((s) => s.length > 24);

  const offWords = keywordsOf(withoutMemory.answer);
  const recommendationDifferences: string[] = [];
  for (const s of onSentences) {
    const words = keywordsOf(s);
    const novel = [...words].filter((w) => !offWords.has(w));
    if (novel.length >= 2 && recommendationDifferences.length < 4) {
      recommendationDifferences.push(s.slice(0, 260));
    }
  }
  if (!recommendationDifferences.length && onSentences[0] && offSentences[0]) {
    if (onSentences[0].toLowerCase() !== offSentences[0].toLowerCase()) {
      recommendationDifferences.push(
        `With memory prioritized: "${onSentences[0].slice(0, 180)}"`,
      );
    }
  }

  // Quote the ON answer only where it also matches retrieved evidence.
  const linked = (sentence: string, check: (m: MemoryAttribution) => boolean) =>
    memories.some(
      (m) =>
        check(m) &&
        [...keywordsOf(m.text)].filter((w) => keywordsOf(sentence).has(w))
          .length >= 2,
    );
  const avoidedStrategies = onSentences
    .filter(
      (s) =>
        /\b(avoid|skip|reject\w*|instead of|do not|don't|won't|defer|rule out)\b/i.test(
          s,
        ) && linked(s, (m) => isUnsuccessfulMemory(m.text)),
    )
    .slice(0, 4)
    .map((s) => s.slice(0, 260));
  const respectedConstraints = onSentences
    .filter(
      (s) =>
        /\b(within|budget|hours?|hrs?|resources?|capacity|constraint\w*|no engineering|limit\w*|headcount)\b/i.test(
          s,
        ) && linked(s, (m) => isConstraintMemory(m.category, m.text)),
    )
    .slice(0, 4)
    .map((s) => s.slice(0, 260));

  const historicalContextUsed = memories
    .slice(0, 5)
    .map(
      (m) =>
        `${m.category.replaceAll("_", " ")}${m.at ? ` (${m.at.slice(0, 10)})` : ""}: ${firstSentence(m.text, 180)}`,
    );

  return {
    recommendationChanged: recommendationDifferences.length > 0,
    avoidedPitfalls: avoidedStrategies,
    recalledExperiencesCount: memories.filter(
      (m) => m.factType === "experience",
    ).length,
    recalledObservationsCount: memories.filter(
      (m) => m.factType === "observation",
    ).length,
    recalledWorldFactsCount: memories.filter((m) => m.factType === "world")
      .length,
    recommendationDifferences,
    avoidedStrategies,
    respectedConstraints,
    historicalContextUsed,
  };
}

import { z } from "zod";
export * from "./analytics.js";
import type {
  VisibilityAnalytics,
  AnalyticsObservation,
  TrackedBrand,
} from "./analytics.js";

export const orgId = z.string().regex(/^org_[A-Za-z0-9]{1,100}$/);
export const domain = z
  .hostname()
  .max(253)
  .refine((v) => v.includes(".") && !/^\d+\.\d+\.\d+\.\d+$/.test(v));
export const origin = z.enum(["live", "imported", "synthetic"]);
export const category = z.enum([
  "business_context",
  "constraint",
  "decision",
  "user_feedback",
  "competitor_event",
  "learned_insight",
  "visibility_observation",
]);
export const question = z.string().trim().min(3).max(1000);
export const errorEnvelope = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type Origin = z.infer<typeof origin>;
export type Category = z.infer<typeof category>;
export const profile = z.strictObject({
  brand: z.string().trim().min(1).max(100),
  industry: z.string().max(160),
  audience: z.string().max(500),
  goals: z.string().max(500),
  constraints: z.string().max(800),
  keywords: z.array(z.string().trim().min(1).max(120)).max(30),
});
export type Profile = z.infer<typeof profile>;
export const bootstrap = z.strictObject({
  domain,
  competitors: z.array(domain).max(3),
  initialProfile: profile.optional(),
  initialPrompt: question.optional(),
});
export const roles = [
  "Founder",
  "Marketing",
  "SEO",
  "Content",
  "Product",
  "Other",
] as const;
export const objectives = [
  "Grow AI visibility",
  "Earn more citations",
  "Compare competitors",
] as const;
const personalDetails = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.enum(roles),
});
export const enrollment = z.discriminatedUnion("mode", [
  personalDetails.extend({ mode: z.literal("join") }).strict(),
  personalDetails
    .extend({
      mode: z.literal("create"),
      organization: z.string().trim().min(1).max(100),
      domain,
      competitors: z.array(domain).max(3),
      goal: z.enum(objectives),
      prompt: question.optional(),
    })
    .strict(),
]);
export type Enrollment = z.infer<typeof enrollment>;
export type CompanyMatch = {
  domain: string | null;
  organization: string | null;
};

// The first Marrai membership remains the workspace for legacy multi-project accounts.
type Membership = {
  createdAt: number;
  organization: {
    id: string;
    publicMetadata: { marraiProject?: unknown } | null;
  };
};
export async function primaryOrganization(
  list: (offset: number) => Promise<{ data: Membership[]; totalCount: number }>,
) {
  const memberships: Membership[] = [];
  while (true) {
    const { data, totalCount } = await list(memberships.length);
    memberships.push(...data);
    if (!data.length || memberships.length >= totalCount) break;
  }
  return memberships
    .filter((m) => m.organization.publicMetadata?.marraiProject === true)
    .sort(
      (a, b) =>
        a.createdAt - b.createdAt ||
        a.organization.id.localeCompare(b.organization.id),
    )[0]?.organization.id;
}

export interface Project {
  id: string;
  org_id: string;
  domain: string;
  competitors: string[];
  profile: Partial<Profile>;
  demo: boolean;
}
export interface Entry<B = Record<string, unknown>> {
  id: string;
  project_id: string;
  kind: string;
  title: string;
  body: B;
  status: string;
  origin: Origin;
  provider: string;
  observed_at: string;
  created_at: string;
}
const line = z.string().trim().min(1).max(1600);
export const recommendation = z.strictObject({
  action: line,
  rationale: line,
  observations: line,
  historicalLessons: line,
  evidenceIds: z.array(z.string()).max(24),
  effort: line,
  uncertainty: line,
  alternatives: line,
  measurement: line,
});
export type Recommendation = z.infer<typeof recommendation>;
export const network = z.enum(["experience", "observation", "world"]);
export type Network = z.infer<typeof network>;
export interface BankLive {
  bank: string;
  connected: boolean;
  checkedAt: string;
  counts: Record<Network | "mentalModels" | "directives", number | null>;
  units: MemoryUnit[];
  models: {
    id: string;
    name: string;
    content?: string | null;
    last_refreshed_at?: string | null;
  }[];
  directives: {
    id: string;
    name: string;
    content: string;
    is_active?: boolean;
  }[];
  stats?: {
    total_documents: number;
    pending_operations: number;
    last_consolidated_at?: string | null;
  };
}
export interface MemoryUnit {
  id: string;
  text: string;
  sourceId?: string;
  factType?: Network;
  context?: string;
  category: string;
  at: string | null;
  origin: string;
  score?: number;
}
export interface Evidence {
  id: string;
  kind: string;
  title: string;
  summary: string;
  at: string;
  origin: Origin;
}
export interface StrategyResult {
  recommendation: Recommendation;
  memories: MemoryUnit[];
  evidence: Evidence[];
  provider: string;
  model: string;
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    reasoningTokens?: number;
  };
  latencyMs: number;
  memory: boolean;
  task: string;
  steps: string[];
}
export interface SyncEvent {
  id: string;
  source_id: string;
  status: string;
  payload: { text: string; category: string; origin: Origin; at: string };
  error: string | null;
  result: { documentId: string; confirmedAt: string } | null;
}
export interface KeywordRow {
  query: string | null;
  date: string | null;
  clicks: number;
  impressions: number;
  position: number;
}
export interface ImportSnapshot {
  rows: KeywordRow[];
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
  summary: string;
}
export interface SourceUrl {
  url: string;
  original: string;
  domain: string;
}
export const visibilityPlatforms = {
  chatgpt: { label: "ChatGPT", localized: true },
  gemini: { label: "Gemini", localized: false },
  google_ai_mode: { label: "Google AI Mode", localized: true },
} as const;
export type VisibilityPlatform = keyof typeof visibilityPlatforms;
export type VisibilityCapture = {
  platform: VisibilityPlatform;
  country?: string;
  reportedCountry?: string;
  snapshotId: string;
  answerUrl?: string;
  searched?: boolean;
  citationsObserved?: boolean;
};
export interface Visibility {
  promptId: string;
  prompt: string;
  provider: string;
  model: string;
  at: string;
  text: string;
  counts: Record<string, number>;
  recommended: boolean | null;
  citations: SourceUrl[];
  linkedSources?: SourceUrl[];
  capture?: VisibilityCapture;
  summary: string;
}
export interface Comparison {
  domain: string;
  mentions: number;
  share: number | null;
  citedResponses: number;
}
export type AuditCategory =
  | "Crawlability"
  | "Indexability"
  | "Metadata"
  | "Page structure"
  | "Structured data";
export interface AuditFile {
  url: string;
  state: "available" | "missing" | "invalid" | "unverified";
  status?: number;
  detail: string;
  notes: string[];
}
export interface AuditSnapshot {
  provider: string;
  at?: string;
  summary: string;
  sitemap: boolean | null;
  crawl?: {
    minimum: number;
    target: number;
    audited: number;
    discovered: number;
    stopped: "target" | "exhausted" | "limit";
  };
  files?: {
    robots: AuditFile;
    sitemap: AuditFile;
    llms: AuditFile;
  };
  pages: {
    url: string;
    title: string;
    description: string;
    status: number;
    canonical: string | null;
    robots: string;
    headings: string[];
    words: number;
    internalLinks: number;
    jsonLd: number;
    invalidJsonLd: number;
    issues: string[];
    findings?: { category: AuditCategory; message: string }[];
    state?:
      | "html"
      | "http_error"
      | "non_html"
      | "unreachable"
      | "blocked"
      | "redirect";
    discovery?: {
      requestedUrl: string;
      parentUrl: string | null;
      source: "home" | "link" | "sitemap";
      depth: number;
    };
    redirectCount?: number;
    sitemapListed?: boolean;
  }[];
}
export interface MemoryView {
  live?: BankLive;
  bank: string;
  events: SyncEvent[];
  activity: Entry<{ hypothesis?: string; units?: MemoryUnit[] }>[];
}
export const toolNames = [
  "get_brand_visibility",
  "compare_visibility_periods",
  "analyze_competitors",
  "analyze_citation_sources",
  "identify_citation_gaps",
  "get_keyword_performance",
  "get_site_audit",
  "audit_competitor",
  "recall_business_experience",
  "generate_action_plan",
  "record_user_feedback",
] as const;
export const toolName = z.enum(toolNames);
export type ToolName = z.infer<typeof toolName>;
export const approvalAction = z.enum([
  "audit_competitor",
  "record_user_feedback",
]);
export const approvalStatus = z.enum(["pending", "approved", "rejected"]);
export const investigationApproval = z.strictObject({
  id: z.string().min(1).max(120),
  action: approvalAction,
  title: line,
  description: line,
  payload: z.record(z.string(), z.unknown()),
  status: approvalStatus,
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().optional(),
  resultId: z.uuid().optional(),
});
export type InvestigationApproval = z.infer<typeof investigationApproval>;
export const investigationEvent = z.strictObject({
  at: z.iso.datetime(),
  kind: z.enum(["started", "tool", "approval", "completed", "failed"]),
  label: line,
  detail: z.string().max(600).optional(),
});
export type InvestigationEvent = z.infer<typeof investigationEvent>;
export const investigationLayout = z.strictObject({
  order: z.array(z.string()).max(40),
  collapsed: z.array(z.string()).max(40),
  pinned: z.array(z.string()).max(12),
});
export type InvestigationLayout = z.infer<typeof investigationLayout>;
const cardBase = {
  id: z.string().min(1).max(120),
  title: line,
  evidenceIds: z.array(z.string()).max(24),
};
const measurementPeriod = z
  .strictObject({ from: z.iso.date(), to: z.iso.date(), origin: z.string() })
  .optional();
export const investigationCard = z.discriminatedUnion("kind", [
  z.strictObject({
    ...cardBase,
    kind: z.literal("summary"),
    text: z.string().max(4000),
    highlights: z.array(line).max(10),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("metrics"),
    period: measurementPeriod,
    items: z
      .array(
        z.strictObject({
          label: line,
          value: line,
          note: z.string().max(300),
        }),
      )
      .max(8),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("trend"),
    period: measurementPeriod,
    brands: z.array(z.strictObject({ id: z.string(), name: line })).max(6),
    points: z
      .array(
        z.strictObject({
          at: line,
          values: z.record(z.string(), z.number().nullable()),
        }),
      )
      .max(120),
    note: z.string().max(400),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("breakdown"),
    period: measurementPeriod,
    rows: z
      .array(
        z.strictObject({
          label: line,
          value: z.number(),
          detail: z.string().max(300),
        }),
      )
      .max(20),
    note: z.string().max(400),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("comparison"),
    period: measurementPeriod,
    rows: z
      .array(
        z.strictObject({
          name: line,
          domain: line,
          visibility: z.number().nullable(),
          delta: z.number().nullable(),
          mentions: z.number(),
          position: z.number().nullable(),
        }),
      )
      .max(8),
    note: z.string().max(400),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("findings"),
    items: z
      .array(
        z.strictObject({
          title: line,
          detail: line,
          severity: z.enum(["high", "medium", "low"]),
          evidenceIds: z.array(z.string()).max(12),
        }),
      )
      .max(10),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("actions"),
    items: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(120),
          title: line,
          rationale: line,
          effort: line,
          confidence: line,
          evidenceIds: z.array(z.string()).max(12),
        }),
      )
      .max(10),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("brief"),
    targetPage: line,
    angle: line,
    outline: z.array(line).max(12),
    notes: z.string().max(1200),
  }),
  z.strictObject({
    ...cardBase,
    kind: z.literal("approval"),
    approvalId: z.string().min(1).max(120),
    action: approvalAction,
    description: line,
    status: approvalStatus,
  }),
]);
export type InvestigationCard = z.infer<typeof investigationCard>;
export const investigationEvidence = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  summary: z.string(),
  at: z.string(),
  origin,
});
export const investigationResult = z.strictObject({
  parentId: z.uuid().optional(),
  task: question,
  title: line,
  summary: z.string().max(4000),
  highlights: z.array(line).max(10),
  cards: z.array(investigationCard).max(24),
  events: z.array(investigationEvent).max(80),
  evidence: z.array(investigationEvidence).max(40),
  memories: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        sourceId: z.uuid().optional(),
        factType: network.optional(),
        context: z.string().optional(),
        category: z.string(),
        at: z.string().nullable(),
        origin: z.string(),
        score: z.number().optional(),
      }),
    )
    .max(20),
  approvals: z.array(investigationApproval).max(12),
  followUps: z.array(z.string().trim().min(3).max(200)).max(6),
  layout: investigationLayout,
  provider: z.string(),
  model: z.string(),
  usage: z.object({
    inputTokens: z.number().optional(),
    outputTokens: z.number().optional(),
    reasoningTokens: z.number().optional(),
  }),
  latencyMs: z.number().nonnegative(),
  modelCalls: z.number().int().nonnegative(),
  memoryUsed: z.boolean(),
  memoryEnabled: z.boolean().optional(),
  memoryRecall: z
    .enum([
      "retrieved",
      "no_matches",
      "unavailable",
      "not_requested",
      "disabled",
    ])
    .optional(),
  saved: z.boolean().optional(),
});
export type InvestigationResult = z.infer<typeof investigationResult>;
export interface InvestigationSuggestion {
  id: string;
  title: string;
  prompt: string;
  reason: string;
}
export interface Snapshot {
  analytics?: VisibilityAnalytics;
  analyticsPreview?: {
    brands: TrackedBrand[];
    observations: AnalyticsObservation[];
    now: string;
  };
  rivals: Entry<AuditSnapshot>[];
  keywordChanges: {
    query: string;
    previousDate: string;
    date: string;
    previousPosition: number;
    position: number;
    sourceId: string;
    previousSourceId: string;
  }[];
  benchmarks: Entry<{
    task: string;
    off: StrategyResult;
    on: StrategyResult;
    diff?: TurnComparison["diff"];
    offScore: Record<string, unknown>;
    onScore: Record<string, unknown>;
  }>[];
  project: Project;
  runs: Entry<StrategyResult>[];
  memory: MemoryView;
  visibility: Entry<Visibility>[];
  prompts: Entry[];
  imports: Entry<ImportSnapshot>[];
  scans: Entry<AuditSnapshot>[];
  timeline: Pick<
    Entry,
    "id" | "title" | "kind" | "origin" | "observed_at" | "status"
  >[];
  capabilities: { provider: string; status: string }[];
  investigations?: Entry<InvestigationResult>[];
  investigationSuggestions?: InvestigationSuggestion[];
}
export interface SignalReport {
  gaps: { domain: string; prompt: string; recordId: string; url: string }[];
  provider: string;
  model: string;
  origin: Origin;
  platform?: VisibilityPlatform;
  country?: string;
  n: number;
  attempted: number;
  from: string;
  to: string;
  visibility: number | null;
  recommendation: number | null;
  eligibleRecommendations: number;
  competitors: Comparison[];
  citations: {
    source: SourceUrl;
    count: number;
    firstParty: boolean;
    recordIds: string[];
  }[];
  changes: {
    prompt: string;
    id: string;
    previousId: string;
    gained: string[];
    lost: string[];
  }[];
  trend: {
    at: string;
    mentions: number;
    responses: number;
    cited: number;
    citationSamples?: number;
    brandCount: number;
    totalCount: number;
    recommended: number;
    classified: number;
  }[];
}

export const memoryActivityPhase = z.enum([
  "retrieving",
  "reviewing_outcomes",
  "checking_preferences",
  "applying_context",
  "identifying_unsuccessful",
  "saving_learning",
  "completed",
  "disabled",
  "unavailable",
]);
export type MemoryActivityPhase = z.infer<typeof memoryActivityPhase>;

export const memoryActivityStep = z.strictObject({
  id: z.string().min(1).max(120),
  phase: memoryActivityPhase,
  label: z.string().min(1).max(200),
  detail: z.string().max(400).optional(),
  status: z.enum(["running", "completed", "skipped", "unavailable"]),
  at: z.iso.datetime(),
  count: z.number().int().nonnegative().optional(),
});
export type MemoryActivityStep = z.infer<typeof memoryActivityStep>;

export const memoryAttribution = z.strictObject({
  id: z.string().min(1).max(160),
  sourceId: z.string().min(1).max(160).optional(),
  factType: network.optional(),
  context: z.string().optional(),
  title: z.string().min(1).max(220),
  text: z.string().min(1).max(1600),
  category: z.string().min(1).max(80),
  at: z.string().nullable(),
  origin: z.string().max(60),
  score: z.number().optional(),
  decisionOrOutcome: z.string().max(500).optional(),
  sourceLabel: z.string().max(220).optional(),
  influence: z.string().max(400).optional(),
});
export type MemoryAttribution = z.infer<typeof memoryAttribution>;

const uiBlockBase = {
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  evidenceIds: z.array(z.string()).max(24).optional(),
  artifactId: z.string().max(120).optional(),
};

export const axiomUiBlock = z.discriminatedUnion("type", [
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("metric_summary"),
    period: z
      .strictObject({
        from: z.string(),
        to: z.string(),
        label: z.string().optional(),
      })
      .optional(),
    metrics: z
      .array(
        z.strictObject({
          label: z.string().max(120),
          value: z.string().max(80),
          delta: z.string().max(80).optional(),
          tone: z.enum(["positive", "negative", "neutral"]).optional(),
          note: z.string().max(220).optional(),
        }),
      )
      .max(8),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("line_chart"),
    period: z.strictObject({ from: z.string(), to: z.string() }).optional(),
    unit: z.enum(["percent", "number", "rank"]).default("percent"),
    series: z
      .array(
        z.strictObject({
          key: z.string().max(80),
          label: z.string().max(120),
          own: z.boolean().optional(),
        }),
      )
      .max(6),
    points: z
      .array(
        z.strictObject({
          label: z.string().max(40),
          values: z.record(z.string(), z.number().nullable()),
        }),
      )
      .max(90),
    note: z.string().max(320).optional(),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("bar_chart"),
    unit: z.enum(["percent", "count", "rank"]).default("count"),
    orientation: z.enum(["vertical", "horizontal"]).default("horizontal"),
    bars: z
      .array(
        z.strictObject({
          label: z.string().max(140),
          value: z.number(),
          secondary: z.string().max(160).optional(),
          highlight: z.boolean().optional(),
        }),
      )
      .max(15),
    note: z.string().max(320).optional(),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("comparison_chart"),
    period: z.strictObject({ from: z.string(), to: z.string() }).optional(),
    rows: z
      .array(
        z.strictObject({
          name: z.string().max(120),
          domain: z.string().max(160),
          own: z.boolean().optional(),
          visibility: z.number().nullable(),
          delta: z.number().nullable(),
          mentions: z.number(),
          position: z.number().nullable(),
        }),
      )
      .max(10),
    note: z.string().max(320).optional(),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("data_table"),
    columns: z
      .array(
        z.strictObject({
          key: z.string().max(60),
          label: z.string().max(100),
          align: z.enum(["left", "right"]).optional(),
        }),
      )
      .max(8),
    rows: z
      .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
      .max(30),
    note: z.string().max(320).optional(),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("citation_breakdown"),
    period: z.strictObject({ from: z.string(), to: z.string() }).optional(),
    firstPartyAnswers: z.number().int().nonnegative(),
    totalSampledAnswers: z.number().int().nonnegative(),
    sources: z
      .array(
        z.strictObject({
          domain: z.string().max(160),
          kind: z.string().max(60),
          answers: z.number().int().nonnegative(),
          citations: z.number().int().nonnegative(),
          competitorOnly: z.number().int().nonnegative().optional(),
          usage: z.number().nullable().optional(),
          firstParty: z.boolean().optional(),
        }),
      )
      .max(12),
    note: z.string().max(320).optional(),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("historical_timeline"),
    items: z
      .array(
        z.strictObject({
          id: z.string().max(120),
          date: z.string().nullable(),
          category: z.string().max(80),
          title: z.string().max(200),
          summary: z.string().max(500),
          outcome: z.string().max(300).optional(),
          sourceId: z.string().max(160).optional(),
        }),
      )
      .max(15),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("memory_cards"),
    memories: z.array(memoryAttribution).max(12),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("action_plan"),
    items: z
      .array(
        z.strictObject({
          id: z.string().max(120),
          priority: z.enum(["P0", "P1", "P2"]).default("P1"),
          title: z.string().max(220),
          rationale: z.string().max(600),
          effort: z.string().max(80),
          confidence: z.string().max(140),
          memoryNote: z.string().max(300).optional(),
          evidenceIds: z.array(z.string()).max(12).optional(),
        }),
      )
      .max(10),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("checklist"),
    items: z
      .array(
        z.strictObject({
          id: z.string().max(120),
          label: z.string().max(240),
          detail: z.string().max(320).optional(),
          defaultChecked: z.boolean().optional(),
        }),
      )
      .max(15),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("content_brief"),
    targetPage: z.string().max(300),
    angle: z.string().max(300),
    outline: z.array(z.string().max(240)).max(12),
    notes: z.string().max(1000),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("evidence_list"),
    items: z
      .array(
        z.strictObject({
          id: z.string().max(160),
          kind: z.string().max(80),
          title: z.string().max(220),
          summary: z.string().max(400),
          at: z.string(),
        }),
      )
      .max(16),
  }),
  z.strictObject({
    ...uiBlockBase,
    type: z.literal("approval_request"),
    investigationId: z.string().max(160),
    approvalId: z.string().max(160),
    action: approvalAction,
    description: z.string().max(800),
    status: approvalStatus,
    decidedAt: z.string().optional(),
    resultId: z.string().optional(),
  }),
]);
export type AxiomUiBlock = z.infer<typeof axiomUiBlock>;

export const axiomArtifact = z.strictObject({
  id: z.string().min(1).max(120),
  kind: z.enum([
    "report",
    "comparison",
    "strategy",
    "action_plan",
    "citation_analysis",
    "chart_table",
    "memory_timeline",
  ]),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  summary: z.string().max(1200).optional(),
  markdown: z.string().max(12000).optional(),
  blocks: z.array(axiomUiBlock).max(16),
  evidenceIds: z.array(z.string()).max(32).optional(),
  createdAt: z.iso.datetime(),
  turnId: z.string().max(160).optional(),
});
export type AxiomArtifact = z.infer<typeof axiomArtifact>;

export const comparisonArm = z.strictObject({
  answer: z.string(),
  memoryEnabled: z.boolean(),
  latencyMs: z.number().nonnegative(),
  evidenceCount: z.number().int().nonnegative(),
  memoriesUsed: z.number().int().nonnegative(),
  memories: z.array(memoryAttribution).optional(),
  uiBlocks: z.array(axiomUiBlock).max(12).optional(),
  memoryActivity: z.array(memoryActivityStep).max(16).optional(),
});
export type ComparisonArm = z.infer<typeof comparisonArm>;

export const turnComparison = z.strictObject({
  id: z.string().min(1).max(120),
  question: z.string().min(1).max(1000),
  createdAt: z.iso.datetime(),
  status: z.enum(["running", "completed", "failed"]),
  error: z.string().max(500).optional(),
  withoutMemory: comparisonArm.optional(),
  withMemory: comparisonArm.optional(),
  diff: z
    .strictObject({
      recommendationChanged: z.boolean().optional(),
      avoidedPitfalls: z.array(z.string()).optional(),
      recalledExperiencesCount: z.number().optional(),
      recalledObservationsCount: z.number().optional(),
      recalledWorldFactsCount: z.number().optional(),
      recommendationDifferences: z.array(z.string().max(300)).max(8),
      avoidedStrategies: z.array(z.string().max(300)).max(8),
      respectedConstraints: z.array(z.string().max(300)).max(8),
      historicalContextUsed: z.array(z.string().max(300)).max(8),
    })
    .optional(),
});
export type TurnComparison = z.infer<typeof turnComparison>;

export interface AxiomTurn {
  id: string;
  question: string;
  answer: string;
  status: "running" | "completed" | "failed";
  error?: string;
  memoryEnabled?: boolean;
  memoryActivity?: MemoryActivityStep[];
  memories?: MemoryAttribution[];
  uiBlocks?: AxiomUiBlock[];
  artifacts?: AxiomArtifact[];
  comparison?: TurnComparison;
  feedback?: "up" | "down";
  memoryRetention?: {
    status: "queued" | "skipped" | "retained";
    summary?: string;
    sourceId?: string;
  };
  investigations: Entry[];
  suggestedFollowUps?: string[];
  createdAt?: string;
}
export interface AxiomThread {
  id: string;
  title: string;
  saved?: boolean;
  updatedAt?: string;
  turnCount?: number;
}
export type AxiomEvent =
  | { type: "text"; delta: string }
  | {
      type: "progress";
      label: string;
      kind?: "tool" | "memory" | "rate_limit" | "thinking";
    }
  | { type: "memory_activity"; step: MemoryActivityStep }
  | { type: "title"; title: string }
  | { type: "comparison"; turnId: string; comparison: TurnComparison }
  | { type: "turn"; turn: AxiomTurn };

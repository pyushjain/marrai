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
  "experiment_outcome",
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
export const proposal = z.strictObject({
  title: line,
  hypothesis: line,
  targetPage: line,
  change: line,
  baseline: line,
  direction: line,
  criteria: line,
  days: z.number().int().min(1).max(180),
});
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
  experiment: proposal,
});
export type Recommendation = z.infer<typeof recommendation>;
export interface MemoryUnit {
  id: string;
  text: string;
  sourceId: string;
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
export const outcome = z.strictObject({
  classification: z.enum(["promising", "unsuccessful", "inconclusive"]),
  observed: line,
  confounders: line,
  simulated: z.boolean(),
});
export type Experiment = z.infer<typeof proposal> & {
  runId?: string;
  evidenceIds?: string[];
  startedAt?: string;
  outcome?: z.infer<typeof outcome>;
};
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
  "find_previous_experiments",
  "generate_action_plan",
  "propose_experiment",
  "evaluate_experiment",
  "record_user_feedback",
] as const;
export const toolName = z.enum(toolNames);
export type ToolName = z.infer<typeof toolName>;
export const approvalAction = z.enum([
  "propose_experiment",
  "audit_competitor",
  "record_user_feedback",
]);
export type ApprovalAction = z.infer<typeof approvalAction>;
export const approvalStatus = z.enum(["pending", "approved", "rejected"]);
export type ApprovalStatus = z.infer<typeof approvalStatus>;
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
export const investigationStep = z.strictObject({
  tool: toolName,
  input: z.record(z.string(), z.unknown()).default({}),
  purpose: z.string().max(300).optional(),
});
export type InvestigationStep = z.infer<typeof investigationStep>;
export const investigationPlan = z.strictObject({
  title: line,
  steps: z.array(investigationStep).min(1).max(10),
});
export type InvestigationPlan = z.infer<typeof investigationPlan>;
const cardBase = {
  id: z.string().min(1).max(120),
  title: line,
  evidenceIds: z.array(z.string()).max(24),
};
const measurementPeriod = z.strictObject({ from: z.iso.date(), to: z.iso.date(), origin: z.string() }).optional();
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
          experiment: proposal.optional(),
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
    kind: z.literal("experiment"),
    experimentId: z.uuid().nullable(),
    body: proposal,
    status: z.string(),
    note: z.string().max(400),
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
        sourceId: z.uuid(),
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
  memoryRecall: z.enum(["retrieved", "no_matches", "unavailable", "not_requested"]).optional(),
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
    offScore: Record<string, unknown>;
    onScore: Record<string, unknown>;
  }>[];
  project: Project;
  experiments: Entry<Experiment>[];
  runs: Entry<StrategyResult>[];
  memory: MemoryView;
  reports: SignalReport[];
  promptReports?: Record<string, SignalReport[]>;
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

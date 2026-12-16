"use client";
import { useAuth, UserButton } from "@clerk/nextjs";
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Check,
  ChartNoAxesCombined,
  Ellipsis,
  Globe2,
  LayoutGrid,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MessageSquareText,
  Megaphone,
  PenLine,
  Plus,
  Rocket,
  Search,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  type CompanyMatch,
  type Enrollment,
  roles,
  objectives,
  orgId,
} from "@marrai/contracts";
import { ProductLogo } from "@/components/layout/product-logo";
import { apiClient, type RequestApi } from "@/components/workspace/client";
import {
  competitorFields,
  normalizeDomain,
  parseProjectForm,
  type ProjectField,
} from "@/lib/project";
import "./onboarding.css";

const roleIcons = [Rocket, Megaphone, Search, PenLine, LayoutGrid, Ellipsis];
const goalIcons = [ChartNoAxesCombined, Link2, UsersRound];
const stages = ["Profile", "Organization", "Tracking"];
type Profile = { name: string; email: string };

export function Onboarding(props: Profile) {
  const { getToken } = useAuth();
  return (
    <Wizard {...props} api={apiClient(getToken)} account={<UserButton />} />
  );
}
export function OnboardingPreview() {
  return (
    <Wizard
      email="maya@relaynest.example"
      name=""
      account={
        <span className="text-xs text-zinc-500">
          Preview · Nothing is saved
        </span>
      }
    />
  );
}

function Wizard({
  email,
  name: initialName,
  api,
  account,
}: Profile & { api?: RequestApi; account: ReactNode }) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName);
  const [role, setRole] = useState<Enrollment["role"]>();
  const [match, setMatch] = useState<CompanyMatch>();
  const [organization, setOrganization] = useState("");
  const [site, setSite] = useState("");
  const [competitors, setCompetitors] = useState<string[]>([""]);
  const [goal, setGoal] = useState<(typeof objectives)[number]>(objectives[0]);
  const [prompt, setPrompt] = useState<string>();
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<Partial<Record<ProjectField, string>>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const join = !!match?.organization;
  const brand = match?.organization ?? organization.trim();
  const question =
    prompt ?? (brand ? `What are the best alternatives to ${brand}?` : "");
  // Only user-entered websites drop the www prefix. Work emails match exactly.
  const domain = match?.domain ?? normalizeDomain(site.trim());
  const reservedDemo = !!api && domain === "relaynest.example";
  const finished = step === 2 || (step === 1 && (join || reservedDemo));
  function move(to: number) {
    setError("");
    setInvalid({});
    setStep(to);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!name.trim() || !role) {
      setError("Enter your name and select your role.");
      return;
    }
    setBusy(true);
    try {
      if (step === 0) {
        const found = api
          ? await api<CompanyMatch>("/v1/onboarding")
          : { domain: "relaynest.example", organization: null };
        if (
          found.domain !== match?.domain ||
          found.organization !== match?.organization
        ) {
          setSite(found.domain ?? "");
          const company = found.domain?.split(".")[0] ?? "";
          setOrganization(
            found.organization ??
              company.charAt(0).toUpperCase() + company.slice(1),
          );
        }
        setMatch(found);
        move(1);
        return;
      }
      let data: Enrollment = { mode: "join", name: name.trim(), role };
      if (!join) {
        if (!brand) {
          setError("Enter your organization name.");
          return;
        }
        const raw = new FormData();
        raw.set("domain", site);
        competitors.forEach((v, i) => raw.set(competitorFields[i], v));
        const parsed = parseProjectForm(raw);
        if (!parsed.project) {
          setInvalid(parsed.errors);
          setStep(1);
          return;
        }
        if (step === 1) {
          setSite(domain ?? parsed.project.domain);
          if (!reservedDemo) {
            move(2);
            return;
          }
        }
        if (question.trim() && question.trim().length < 3) {
          setError("Use at least three characters or leave the prompt blank.");
          return;
        }
        data = {
          mode: "create",
          name: name.trim(),
          role,
          organization: brand,
          domain: domain ?? parsed.project.domain,
          competitors: parsed.project.competitors,
          goal,
          prompt: reservedDemo ? undefined : question.trim() || undefined,
        };
      }
      if (!api) {
        router.push("/demo");
        return;
      }
      const result = await api<{ organizationId: string }>(
        "/v1/onboarding",
        "POST",
        data,
      );
      router.replace("/workspace/" + orgId.parse(result.organizationId));
    } catch (err) {
      setError(
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : "We couldn’t reach Marrai. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const titles = [
    "Tell us about yourself",
    join ? `Join ${brand}` : "Set up your organization",
    "What’s your main goal?",
  ];
  const hints = [
    "Add your name and choose the role that best describes your work.",
    join
      ? "We found your team through your verified work email. You’ll share their prompts, experiments and memory."
      : "Your agents will use this information to track your brand in AI answers.",
    "Give your Strategist a starting point. You can update it in Settings.",
  ];
  return (
    <div className="setup">
      <section className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-2">
          <ProductLogo />
          {account}
        </header>
        <div className="mx-auto flex w-full max-w-[448px] flex-1 flex-col justify-center py-10 sm:py-14">
          <ol className="mb-9 flex items-center" aria-label="Setup progress">
            {(join
              ? ["Profile", "Join team"]
              : reservedDemo
                ? stages.slice(0, 2)
                : stages
            ).map((label, i) => (
              <li
                key={label}
                aria-current={step === i ? "step" : undefined}
                className={i <= step ? "reached" : ""}
              >
                <span>{i < step ? <Check size={13} /> : i + 1}</span>
                {label}
              </li>
            ))}
          </ol>
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-[27px] font-semibold tracking-[-.045em] outline-none sm:text-[32px]"
          >
            {titles[step]}
          </h1>
          <p className="mt-2 mb-8 text-[14px] leading-relaxed text-[#68717a]">
            {hints[step]}
          </p>
          <form onSubmit={submit}>
            <fieldset disabled={busy} className="min-w-0 space-y-6">
              {step === 0 && (
                <>
                  <label className="block">
                    Full name
                    <input
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                    />
                  </label>
                  <fieldset>
                    <legend>What’s your role?</legend>
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {roles.map((r, i) => {
                        const Icon = roleIcons[i];
                        return (
                          <label key={r} className="choice">
                            <input
                              type="radio"
                              className="sr-only"
                              required
                              name="role"
                              value={r}
                              checked={role === r}
                              onChange={() => setRole(r)}
                            />
                            <Icon size={17} />
                            {r}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                  <p className="flex items-center gap-2 text-[13px] text-[#69727c]">
                    <Mail size={15} />
                    <span>
                      Signed in as{" "}
                      <strong className="font-medium text-zinc-800">
                        {email || "a Marrai user"}
                      </strong>
                    </span>
                  </p>
                </>
              )}
              {step === 1 &&
                (join ? (
                  <div className="flex items-center gap-3 rounded-xl border bg-zinc-50 p-4">
                    <Building2 size={23} />
                    <div>
                      <strong>{brand}</strong>
                      <p className="text-zinc-500">{match?.domain}</p>
                    </div>
                    <Check className="ml-auto text-emerald-700" size={18} />
                  </div>
                ) : (
                  <>
                    <label className="block">
                      Organization name
                      <input
                        autoComplete="organization"
                        required
                        maxLength={100}
                        placeholder="Acme"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                      />
                    </label>
                    <div>
                      <label>
                        Website domain
                        <span className="relative block">
                          <input
                            required
                            spellCheck={false}
                            autoCapitalize="none"
                            value={site}
                            readOnly={!!match?.domain}
                            onChange={(e) => {
                              setSite(e.target.value);
                              setInvalid({});
                            }}
                            maxLength={2048}
                            placeholder="acme.com"
                            aria-invalid={!!invalid.domain}
                          />
                          {match?.domain && (
                            <LockKeyhole
                              size={15}
                              className="absolute top-1/2 right-4 -translate-y-1/2 text-zinc-400"
                            />
                          )}
                        </span>
                      </label>
                      {invalid.domain ? (
                        <p role="alert">{invalid.domain}</p>
                      ) : (
                        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                          {match?.domain
                            ? `Anyone with a verified @${match.domain} email can join this workspace.`
                            : reservedDemo
                              ? "This demo workspace starts empty for the RelayNest seed."
                              : "This website won’t link your account to other users."}
                        </p>
                      )}
                    </div>
                    <fieldset>
                      <legend className="font-medium">
                        Competitors{" "}
                        <span className="font-normal text-zinc-500">
                          · Optional
                        </span>
                      </legend>
                      {competitors.map((v, i) => (
                        <div key={i}>
                          <div className="flex items-baseline gap-2">
                            <input
                              aria-label={`Competitor ${i + 1}`}
                              aria-invalid={!!invalid[competitorFields[i]]}
                              value={v}
                              onChange={(e) => {
                                setCompetitors(
                                  competitors.map((c, j) =>
                                    j === i ? e.target.value : c,
                                  ),
                                );
                                setInvalid({});
                              }}
                              placeholder="competitor.com"
                              spellCheck={false}
                              autoCapitalize="none"
                              maxLength={2048}
                            />
                            {competitors.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove competitor ${i + 1}`}
                                className="self-center p-2 text-zinc-500"
                                onClick={() => {
                                  setCompetitors(
                                    competitors.filter((_, j) => i !== j),
                                  );
                                  setInvalid({});
                                }}
                              >
                                <X size={17} />
                              </button>
                            )}
                          </div>
                          {invalid[competitorFields[i]] && (
                            <p role="alert">{invalid[competitorFields[i]]}</p>
                          )}
                        </div>
                      ))}
                      {competitors.length < 3 && (
                        <button
                          type="button"
                          className="mt-3 flex items-center gap-1 text-[13px] font-medium text-emerald-700"
                          onClick={() => setCompetitors([...competitors, ""])}
                        >
                          <Plus size={15} />
                          Add competitor
                        </button>
                      )}
                    </fieldset>
                  </>
                ))}
              {step === 2 && (
                <>
                  <fieldset className="space-y-2.5">
                    <legend className="sr-only">Main goal</legend>
                    {objectives.map((g, i) => {
                      const Icon = goalIcons[i];
                      return (
                        <label key={g} className="choice">
                          <input
                            type="radio"
                            className="sr-only"
                            name="goal"
                            value={g}
                            checked={goal === g}
                            onChange={() => setGoal(g)}
                          />
                          <Icon size={18} />
                          {g}
                          {goal === g && (
                            <Check size={17} className="ml-auto" />
                          )}
                        </label>
                      );
                    })}
                  </fieldset>
                  <div>
                    <label>
                      First tracked prompt{" "}
                      <span className="font-normal text-zinc-500">
                        · Optional
                      </span>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={question}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="What would a customer ask about your category?"
                      />
                    </label>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                      {api
                        ? "We’ll send your goal to agent memory. You can run your first search from Visibility."
                        : "In a live workspace, you can run this prompt from Visibility."}
                    </p>
                  </div>
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="flex gap-3 pt-1">
                {step > 0 && (
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-lg border px-4 hover:bg-zinc-50"
                    onClick={() => move(step - 1)}
                  >
                    <ArrowLeft size={16} />
                    Back
                  </button>
                )}
                <button type="submit" className="continue">
                  {busy ? (
                    <>
                      <LoaderCircle
                        className="motion-safe:animate-spin"
                        size={17}
                      />
                      {finished ? "Opening workspace…" : "Checking email…"}
                    </>
                  ) : (
                    <>
                      {!finished
                        ? "Continue"
                        : !api
                          ? "View sample dashboard"
                          : join
                            ? "Join workspace"
                            : "Create workspace"}
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>
            </fieldset>
          </form>
        </div>
      </section>
      <WorkspacePreview
        {...{
          step,
          name,
          role,
          brand,
          site,
          question,
          goal,
          join,
          competitors,
        }}
      />
    </div>
  );
}

function WorkspacePreview({
  step,
  name,
  role,
  brand,
  site,
  question,
  goal,
  join,
  competitors,
}: {
  step: number;
  name: string;
  role?: string;
  brand: string;
  site: string;
  question: string;
  goal: string;
  join: boolean;
  competitors: string[];
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <aside aria-hidden className="canvas">
      <div className="relative w-full max-w-[416px]">
        <svg className="weave" viewBox="0 0 640 640" fill="none">
          <defs>
            <linearGradient id="threads" x1="0" y1="0" x2="1" y2=".8">
              <stop stopColor="#fff" />
              <stop offset=".5" stopColor="#1fae86" />
              <stop offset="1" stopColor="#4898c9" />
            </linearGradient>
          </defs>
          {Array.from({ length: 66 }, (_, i) => (
            <ellipse
              key={i}
              cx="320"
              cy="320"
              rx={284 - i * 0.51}
              ry={115 + i * 1.6}
              transform={`rotate(${i * 2.65 - 53} 320 320)`}
              stroke="url(#threads)"
              strokeWidth=".85"
            />
          ))}
        </svg>
        <div className="preview-window">
          <div className="flex items-center gap-2.5 border-b border-zinc-100 px-6 py-4 text-[12px] font-medium text-zinc-500">
            <LayoutGrid size={15} />
            Workspace preview
            <div className="ml-auto flex gap-1.5">
              {[1, 2, 3].map((i) => (
                <span key={i} className="size-2 rounded-full bg-zinc-200" />
              ))}
            </div>
          </div>
          <div className="space-y-6 p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#182520] text-lg font-semibold text-white">
                {brand?.charAt(0).toUpperCase() || <Building2 size={21} />}
              </span>
              <div className="min-w-0">
                <div className="truncate text-lg font-semibold tracking-tight">
                  {brand || "Your organization"}
                </div>
                <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                  <Globe2 size={13} />
                  <span className="truncate">{site || "Your website"}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 border-y border-zinc-100 py-4">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#daf6ea] text-xs font-semibold text-emerald-800">
                {initials || <BriefcaseBusiness size={16} />}
              </span>
              <span className="truncate text-sm font-medium">
                {name.trim() || "Your name"}
              </span>
              <span className="ml-auto text-xs text-zinc-500">
                {role || "Team member"}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <Sparkles size={16} className="text-emerald-700" />
              Strategist
            </div>
            <p className="-mt-3 text-[14px] leading-relaxed text-zinc-600">
              {join
                ? "Continue with your team’s existing search history and experiments."
                : step === 2
                  ? `I’ll use “${goal}” to guide your next experiment.`
                  : step === 1 && competitors.some(Boolean)
                    ? `I’ll compare ${brand || "your brand"} with ${competitors.filter(Boolean).join(", ").slice(0, 75)} in AI answers.`
                    : "I’ll remember what your team has tried and use those results to plan your next experiment."}
            </p>
          </div>
        </div>
        <div className="floating">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-emerald-700">
            <MessageSquareText size={18} />
          </span>
          <div className="min-w-0">
            <span className="text-xs text-zinc-500">
              {step === 2 && question.trim()
                ? "First tracked prompt"
                : "Example buyer question"}
            </span>
            <p className="truncate text-[13px] font-medium">
              {(!join && question.trim()) ||
                "Which tools would you recommend for my team?"}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}

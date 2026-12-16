import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { parse } from "csv-parse";
import { crmFocus, crmStats, type CrmStudy, type CrmAnswer } from "./stats.ts";

export const studyKey = "esizemore-crm-25029614";
export const publisher = "AI Visibility Ladder Study · eSizemore Consulting";
export const platformForEngine = (engine: string) =>
  ({ ai_mode: "google_ai_mode", aio: "google_ai_overviews" })[engine] ?? engine;
export const projectSetup = {
  domain: "attio.com",
  competitors: ["hubspot.com", "zoho.com", "freshworks.com"],
};
type Row = Record<string, string>;
const sourceKey = (r: Row) => `${r.run}:${r.prompt_id}:${r.engine}`;
const directory = new URL("../../../../visibility-dataset/", import.meta.url);

async function read(name: string, keep: (r: Row) => boolean) {
  const input = createReadStream(new URL(name, directory));
  const stream = name.endsWith(".gz") ? input.pipe(createGunzip()) : input;
  const parser = stream.pipe(parse({ columns: true, bom: true }));
  input.on("error", (e) => parser.destroy(e));
  stream.on("error", (e: Error) => parser.destroy(e));
  const rows: Row[] = [];
  for await (const r of parser) if (keep(r)) rows.push(r);
  return rows;
}

export async function loadDataset() {
  const crm = (r: Row) => r.industry === "crm";
  const [brands, prompts, answers, cells, links, texts] = await Promise.all([
    read("brands.csv", crm),
    read("prompts.csv", crm),
    read("answers.csv", crm),
    read("brand_cells.csv.gz", crm),
    read("links.csv.gz", crm),
    read("answer_text.csv.gz", (r) => r.prompt_id.startsWith("crm-")),
  ]);
  const byBrand = Object.fromEntries(brands.map((r) => [r.brand_key, r.brand]));
  const byPrompt = Object.fromEntries(
    prompts.map((r) => [r.prompt_id, r.prompt]),
  );
  const engines = Object.fromEntries(
    answers.map((r) => [r.engine, r.engine_name]),
  );
  const text = new Map(texts.map((r) => [sourceKey(r), r.answer_text]));
  const judgments = Map.groupBy(cells, sourceKey),
    urls = Map.groupBy(links, sourceKey);
  const keys = new Set(answers.map(sourceKey));
  if (
    brands.length !== 43 ||
    prompts.length !== 20 ||
    answers.length !== 360 ||
    keys.size !== 360 ||
    text.size !== 360 ||
    cells.length !== 15437 ||
    links.length !== 2248 ||
    [...judgments.keys(), ...urls.keys()].some((k) => !keys.has(k))
  )
    throw Error("Unexpected CRM release or orphaned source rows.");
  const rows = answers.map((answer) => {
    const key = sourceKey(answer),
      labels = judgments.get(key) ?? [],
      linkedSources = urls.get(key) ?? [];
    const judged = answer.status === "judged";
    if (
      !["judged", "no_answer"].includes(answer.status) ||
      !text.has(key) ||
      Boolean(text.get(key)) !== judged ||
      !byPrompt[answer.prompt_id] ||
      labels.length !== (judged ? brands.length : 0) ||
      new Set(labels.map((r) => r.brand_key)).size !== labels.length ||
      labels.some(
        (r) => !byBrand[r.brand_key] || r.capture_date !== answer.capture_date,
      ) ||
      linkedSources.length !== Number(answer.links_shown)
    )
      throw Error(`Invalid joins for ${key}`);
    const flags = (flag: string) =>
      labels.filter((r) => r[flag] === "1").map((r) => r.brand_key);
    const fact: Omit<CrmAnswer, "id"> = {
      sourceKey: key,
      date: answer.capture_date,
      engine: answer.engine,
      promptId: answer.prompt_id,
      judged,
      named: flags("named"),
      linked: flags("linked"),
      recommended: flags("recommended"),
    };
    return {
      fact,
      body: {
        answer,
        text: text.get(key)!,
        judgments: labels,
        links: linkedSources,
      },
    };
  });
  return { brands, prompts, byBrand, byPrompt, engines, rows };
}

export function panel(study: CrmStudy, date: string) {
  const day = study.answers.filter((a) => a.date === date);
  const stats = crmStats(day, "attio");
  const relation = (key: string) => {
    const s = crmStats(day, key);
    return `${study.brands[key]}: ${s.named} named, ${s.linked} linked, ${s.recommended} recommended`;
  };
  const engines = Object.entries(study.engines).map(([id, name]) => {
    const s = crmStats(
      day.filter((a) => a.engine === id),
      "attio",
    );
    return `${name}: ${s.recommended} recommended, ${s.unlinked} of those without a link`;
  });
  return {
    summary: `CRM visibility on ${date} (US English): ${stats.scored} scored answers from ${day.length} attempts. ${crmFocus.map(relation).join("; ")}. Attio by engine: ${engines.join("; ")}. Observations only; no site change was measured.`,
    sources: day.map((a) => ({
      id: a.id,
      label: `${study.engines[a.engine]} · ${study.prompts[a.promptId]}`,
    })),
  };
}

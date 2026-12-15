import { parse } from "csv-parse/sync";
import { z } from "zod";
import type { ImportSnapshot, KeywordRow } from "@marrai/contracts";
import { ApiError } from "../errors.ts";
const invalid = (s: string): never => {
  throw new ApiError(400, "invalid_csv", s);
};
export interface RankingProvider {
  parse(text: string): ImportSnapshot;
}
export class SearchConsoleCsvProvider implements RankingProvider {
  parse(text: string) {
    let all: string[][];
    try {
      all = parse(z.string().min(1).max(400000).parse(text), {
        bom: true,
        skip_empty_lines: true,
        trim: true,
        max_record_size: 2048,
      });
    } catch {
      return invalid(
        "Malformed CSV. Use a UTF-8 Search Console query or date export.",
      );
    }
    const [header, ...records] = all;
    const names = (header ?? []).map((x) => x.toLowerCase().trim());
    const index = (...aliases: string[]) =>
      names.findIndex((x) => aliases.includes(x));
    const q = index("query", "queries", "top queries"),
      d = index("date", "dates"),
      c = index("clicks"),
      im = index("impressions"),
      p = index("position", "average position"),
      ctr = index("ctr");
    if (
      (q < 0 && d < 0) ||
      [c, im, p].includes(-1) ||
      !records.length ||
      records.length > 2000
    )
      return invalid(
        "Expected 1–2,000 rows with Query or Date, Clicks, Impressions and Position.",
      );
    const seen = new Set();
    const rows: KeywordRow[] = records.map((v, i) => {
      const num = (k: number) => Number(v[k]?.replaceAll(",", ""));
      const clicks = num(c),
        impressions = num(im),
        position = num(p),
        query = q < 0 ? null : v[q],
        date = d < 0 ? null : v[d];
      if (
        ![c, im, p].every((k) => v[k]?.match(/^\d[\d,]*(\.\d+)?$/)) ||
        ![clicks, impressions].every(Number.isSafeInteger) ||
        clicks > impressions ||
        position < 0 ||
        !Number.isFinite(position) ||
        (d >= 0 && !z.iso.date().safeParse(date).success) ||
        (q >= 0 && (!query || query.length > 300)) ||
        (ctr >= 0 && !/^\d+(\.\d+)?%?$/.test(v[ctr]))
      )
        return invalid(`Invalid query, date or metric on row ${i + 2}.`);
      const key = JSON.stringify([query, date]);
      if (seen.has(key))
        return invalid(
          `Duplicate query/date on row ${i + 2}. Import one aggregation level at a time.`,
        );
      seen.add(key);
      return { query, date, clicks, impressions, position };
    });
    const clicks = rows.reduce((a, v) => a + v.clicks, 0),
      impressions = rows.reduce((a, v) => a + v.impressions, 0);
    const ratio = impressions ? clicks / impressions : null;
    const position =
      impressions &&
      (rows.length === 1 || new Set(rows.map((v) => v.query)).size === 1)
        ? rows.reduce((a, v) => a + v.position * v.impressions, 0) / impressions
        : null;
    return {
      rows,
      clicks,
      impressions,
      ctr: ratio,
      position,
      summary: `GSC: ${rows.length} rows; ${clicks} clicks / ${impressions} impressions. Aggregate CTR ${ratio === null ? "unknown" : (ratio * 100).toFixed(2) + "%"}.`,
    };
  }
}

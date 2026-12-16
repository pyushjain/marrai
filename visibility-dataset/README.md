---
license: odc-by
language:
- en
tags:
- ai-search
- generative-engine-optimization
- brand-visibility
- llm-evaluation
- chatgpt
- gemini
- perplexity
- claude
- google-ai-overviews
pretty_name: AI Visibility Ladder Study
size_categories:
- 100K<n<1M
---

# AI Visibility Ladder Study

**9,000 AI answers to 500 product-advice prompts, scored brand by brand on a nine-rung ladder.**
Six AI engines, 25 industries, 515 tracked brands, three collection days (December 4, 6 and 7, 2026).

Published by eSizemore Consulting under the Open Data Commons Attribution License (ODC-By) v1.0.
Archived on Zenodo with a permanent DOI: https://doi.org/10.5281/zenodo.25029614 (all versions: https://doi.org/10.5281/zenodo.25029613).
Report: *AI Visibility Ladder Study: What 9,000 AI answers say about the way AI visibility is measured* (December 2026).
Read it at https://esizemore.com/ai-visibility-ladder-study/ or download the PDF: https://esizemore.com/wp-content/uploads/2026/12/AI-Visibility-Ladder-Study-eSizemore-2026-12.pdf

## What is in it

Every prompt was asked once on each of six engines (ChatGPT, Gemini, Claude, Perplexity, Google AI Overviews, Google AI Mode) on each of three days. For every answer, every brand on the industry's roster was given one of nine labels, the "rungs" of a ladder:

The rungs are numbered 1 to 9 in order of how good the outcome is for the brand. The numbers are an order, not a score.

| Rung | Label |
|---|---|
| 1 | Negative mention (named, negative sentiment) |
| 2 | Not present |
| 3 | Citation only: the brand's site is linked, the brand is not named |
| 4 | Passing mention, no link, neutral |
| 5 | Passing mention, no link, positive |
| 6 | Passing mention with link, neutral |
| 7 | Passing mention with link, positive |
| 8 | Recommended, no link |
| 9 | Recommended with link |

"Named" and "linked" were decided by code from each brand's name, aliases and website domains. "Recommended" and sentiment were decided by a language model (Claude Sonnet, claude-sonnet-5-5) that read each answer, and checked by hand on a stratified sample of 120 cells with no disagreements. The report's Appendix A gives every rule.

## Files

| File | Rows | One row per |
|---|---|---|
| `industries.csv` | 25 | industry |
| `brands.csv` | 515 | roster brand, with its website domains |
| `prompts.csv` | 500 | prompt, with type (best options / informational) and review status |
| `runs.csv` | 3 | collection run (date, counts) |
| `answers.csv` | 9,000 | answer: counts of roster brands named, linked and recommended; link count; nobody-named flag |
| `brand_cells.csv.gz` | 184,804 | one roster brand in one answer (dense: absent brands are rung 2) |
| `links.csv.gz` | 53,337 | link shown in an answer, with the roster brand it points to if any |
| `rungs.csv` | 9 | ladder rung definitions |
| `answer_text.csv.gz` | 9,000 | the full answer text (markdown) |
| `data_dictionary.csv` | 27 | column meanings |

Join keys: `prompt_id` (prompts, answers, brand_cells, links, answer_text), `industry` + `brand_key` (brands, brand_cells, links), `run` (runs, answers, brand_cells, links, answer_text).

Use of the answer text: `answer_text.csv` is the engines' output as returned, published for research and analysis. The engines' own terms of service may restrict using their outputs to train or develop AI models; check them before any such use.

## Headline numbers

- 80% of the 26,959 recommendations carry no link to the brand's own website (ChatGPT 30%, Google AI Mode 79%, Google AI Overviews 81%, Perplexity 93%, Gemini 97%, Claude 98%).
- 49% of answers to informational prompts name no roster brand; 2% of answers to best-options prompts do.
- Study-wide totals replicate within 1 to 2 points across the three days, but only 50% of brand-and-answer pairs recommended at least once were recommended on all three days, and only 38% of answers recommended the same set of brands all three days.
- 29% of links to a roster brand's site appear in answers that never name the brand (ghost citations).

## Sources

Every row in this dataset was produced by eSizemore Consulting for the AI Visibility Ladder Study (December 2026). No third-party dataset was used. The 500 prompts were written by eSizemore (20 per industry across 25 industries, none naming a brand). The 9,000 answers are the responses of six AI engines to those prompts: ChatGPT, Gemini, Google AI Overviews and Google AI Mode, retrieved through DataForSEO's AI Optimization and SERP APIs; Perplexity, through Perplexity's Sonar API; and Claude, through Anthropic's API (model claude-sonnet-5-5, web search on). The 515-brand rosters were drafted with Anthropic's Claude, extended with brands named in a December 2, 2026 pilot run, and reviewed by hand before collection. The per-brand labels (named, linked, recommended, sentiment, rung) were produced by code for "named" and "linked" and by a Claude Sonnet judge for the rest. The descriptions of how Ahrefs, Semrush, Profound and Peec count visibility come from those vendors' public documentation; every statement is linked to its source page in the report.

## Collection methodology

Each of the 500 prompts was asked once on each of the six engines in three runs, on December 4, 6 and 7, 2026 (US Eastern), about 35 and 42 hours apart. All requests used a United States location, English and desktop settings; ChatGPT and Gemini were queried in their default consumer mode (ChatGPT without forced web search), and the Google surfaces were taken from the search results page for the prompt. 23 Google AI Overviews requests returned no overview and are recorded as `status = no_answer` and excluded from every percentage, leaving 8,977 scored answers. For every answer, code matched each roster brand's name and aliases in the visible text ("named") and each brand's domains among the links shown ("linked"); pages an engine retrieved but did not show were never counted. Answers with at least one roster brand were then read by a language-model judge (Claude Sonnet) that confirmed each match, decided whether the answer recommended the brand, and labelled sentiment; a fixed rule turns those into the nine rungs. A stratified sample of 120 scored cells from run 1 was checked by hand against the answer text with no disagreements, and the judge's settings were held constant for runs 2 and 3. Collection cost $74.51 in DataForSEO fees and scoring $83.17 in Anthropic API fees. The full method, including the roster-selection steps and known limits, is in the report.

## Publications cited in the report

Pages were read in December 2026. Numbering follows the report's Sources list.

1. https://help.ahrefs.com/en/articles/15501968-ai-visibility-metrics
2. https://ahrefs.com/blog/ai-share-of-voice/
3. https://www.semrush.com/kb/1594-ai-seo-metrics
4. https://www.semrush.com/kb/1503-prompt-tracking
5. https://docs.tryprofound.com/cookbook/metrics/how-metrics-are-calculated.md
6. https://docs.peec.ai/metrics/brand-metrics/visibility
7. https://docs.peec.ai/metrics/brand-metrics/win-rate
8. https://help.ahrefs.com/en/articles/16755865-what-is-ai-adjusted-volume-and-how-is-it-calculated
9. https://ahrefs.com/blog/brand-radar-methodology/
10. https://ahrefs.com/blog/ai-sentiment-analysis/
11. https://help.ahrefs.com/en/articles/13192745-how-to-set-up-custom-prompts-to-track-brand-visibility-in-ai-assistants
12. https://help.ahrefs.com/en/articles/11064852-what-is-brand-radar-and-how-to-use-it
13. https://www.semrush.com/kb/1607-semrush-ai-visibility-data
14. https://www.semrush.com/blog/how-to-measure-ai-share-of-voice/
15. https://www.semrush.com/solutions/ai-brand-recommendation-tracking/
16. https://www.semrush.com/kb/1595-brand-performance-reports
17. https://www.semrush.com/blog/ai-optimization-tools/
18. https://www.semrush.com/blog/how-to-track-your-chatgpt-visibility/
19. https://docs.tryprofound.com/getting-started/glossary
20. https://www.tryprofound.com/blog/how-to-track-your-visibility-in-ai-search
21. https://docs.tryprofound.com/answer-engine-insights/sentiment
22. https://www.tryprofound.com/features/answer-engine-insights/prompt-tracking
23. https://docs.peec.ai/metrics/brand-metrics/share-of-voice
24. https://help.peec.ai/article/why-does-a-link-on-google-ai-overview-not-count-as-a-mention-sp1qk4d9uf0eo9zf9pmblbnm
25. https://docs.peec.ai/metrics/brand-metrics/position
26. https://docs.peec.ai/metrics/brand-metrics/sentiment
27. https://docs.peec.ai/setting-up-your-prompts
28. https://peec.ai/pricing
29. https://help.peec.ai/article/why-does-my-source-usage-fluctuate-so-much-cmrx7shrb4gz7cfh4qj61eox
30. https://docs.dataforseo.com/v3/ai_optimization/overview/
31. https://docs.dataforseo.com/v3/serp/google/ai_mode/overview/
32. https://opendatacommons.org/licenses/by/1-0/

## Caveats

- Rosters are finite lists chosen for the study. A brand not on a roster is not counted, so `nobody_named` means "no roster brand named".
- `brand_cells.csv` is dense: a roster brand that does not appear in an answer has a row with rung 2, not present.
- `linked_via_named_sibling = 1` marks cells where the brand is linked but not named while another roster entry sharing the same domain (for example Zoho and Zoho CRM) is named in the same answer. The report excludes these from ghost-citation counts.
- Perplexity and Claude were queried through their APIs, not their consumer apps.

## Citation

eSizemore Consulting (2026). *AI Visibility Ladder Study: What 9,000 AI answers say about the way AI visibility is measured.* Dataset, ODC-By 1.0. DOI: 10.5281/zenodo.25029614. Also at https://huggingface.co/datasets/esizemore/ai-visibility-ladder-study and https://www.kaggle.com/datasets/everettsizemore/ai-visibility-ladder-study. Report: https://esizemore.com/ai-visibility-ladder-study/

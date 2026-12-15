import { probeMemory } from "./providers/memory.ts";
import {
  AzureReasoningProvider,
  GroqReasoningProvider,
} from "./providers/reasoning.ts";
import { statuses } from "./providers/status.ts";
import { azureResearch } from "./providers/visibility.ts";
import { FirecrawlProvider } from "./providers/crawl.ts";
import { configured } from "./providers/status.ts";
const input = {
  task: "Suggest a first measurement with no historical data.",
  domain: "probe.example",
  evidence: [],
  memories: [],
};
await Promise.allSettled([
  probeMemory(),
  new AzureReasoningProvider().generate(input),
  new GroqReasoningProvider().generate(input),
  azureResearch.search("What is the IANA example domain used for?"),
  ...(configured.firecrawl
    ? [
        new FirecrawlProvider().page(
          new URL("https://example.com"),
          "example.com",
        ),
      ]
    : []),
]);
console.table(statuses());
if (
  statuses().some(
    (s) =>
      !["operational", "not_configured", "configured_unverified"].includes(
        s.status,
      ),
  )
)
  process.exitCode = 1;

export type FaqItem = {
  id: string
  question: string
  answer: string
}

export const faqSectionCopy = {
  heading: "Frequently Asked Questions",
  description:
    "Measure brand visibility in AI answers and get memory-backed recommendations from Axiom.",
} as const

export const faqItems = [
  {
    id: "faq-1",
    question: "What is Marrai?",
    answer:
      "Marrai tracks brand mentions and citations across AI answers, compares competitors, and audits public pages. It pairs live evidence with Axiom, an AI strategist powered by Hindsight persistent memory.",
  },
  {
    id: "faq-2",
    question: "What is AI visibility?",
    answer:
      "AI visibility is how often and how accurately your brand appears when people ask AI tools questions related to your industry, products, or competitors.",
  },
  {
    id: "faq-3",
    question: "How is Marrai different from traditional SEO tools?",
    answer:
      "Traditional SEO focuses on search engines and rankings. Marrai focuses on AI answers, citations, brand mentions, competitor visibility, and how AI platforms understand your brand.",
  },
  {
    id: "faq-4",
    question: "Which AI platforms does Marrai track?",
    answer:
      "Marrai captures answers on demand from ChatGPT, Gemini, and Google AI Mode.",
  },
  {
    id: "faq-5",
    question: "Who is Marrai for?",
    answer:
      "Marrai is for founders, marketers, SEO teams, agencies, and brands that want to stay visible as users shift from traditional search to AI-powered discovery.",
  },
  {
    id: "faq-6",
    question: "What does a site audit show?",
    answer:
      "A site audit checks up to 20 reachable HTML pages, plus robots.txt, XML sitemaps, and llms.txt. Review the crawl map, findings, and previous snapshots.",
  },
  {
    id: "faq-7",
    question: "How does Axiom use persistent memory?",
    answer:
      "Each workspace has an isolated Hindsight memory bank. Axiom uses retain, recall, and reflect to store confirmed business context, constraints, past optimization outcomes, and team feedback. This helps it avoid repeating failed tactics and adapt over time instead of starting from scratch in each chat.",
  },
  {
    id: "faq-8",
    question: "Can I verify how persistent memory changes Axiom's recommendations?",
    answer:
      "Run an on-demand Memory OFF vs. ON comparison against the same current evidence snapshot, inspect recalled memories and source records, and confirm new learnings before they are retained.",
  },
  {
    id: "faq-9",
    question: "Do I need technical knowledge to use Marrai?",
    answer:
      "No. Marrai presents AI visibility findings and recommended actions in clear reports your team can use.",
  },
  {
    id: "faq-10",
    question: "Is Marrai useful for early-stage startups?",
    answer:
      "Yes. Startups can use Marrai to understand how AI platforms describe their category, find early visibility opportunities, and build authority before competitors dominate AI answers.",
  },
] as const satisfies readonly FaqItem[]

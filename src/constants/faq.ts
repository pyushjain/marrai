export type FaqItem = {
  id: string
  question: string
  answer: string
}

export const faqSectionCopy = {
  heading: "Frequently Asked Questions",
  description:
    "How Marrai measures AI visibility and helps teams act on what they find.",
} as const

export const faqItems = [
  {
    id: "faq-1",
    question: "What is Marrai?",
    answer:
      "Marrai helps teams track brand mentions and citations in AI answers, compare competitors, audit public pages, and investigate changes with Axiom.",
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
      "A site audit checks reachable public pages and discovery files. You can review the crawl map, findings, and previous snapshots.",
  },
  {
    id: "faq-7",
    question: "How does Axiom recommend a next step?",
    answer:
      "Axiom reviews captured search evidence and can use your team's past decisions and feedback to recommend what to investigate or change next.",
  },
  {
    id: "faq-8",
    question: "Do I need technical knowledge to use Marrai?",
    answer:
      "No. Marrai is designed to make AI visibility simple, with clear reports, scores, insights, and recommended actions your team can understand and use.",
  },
  {
    id: "faq-9",
    question: "Is Marrai useful for early-stage startups?",
    answer:
      "Yes. Startups can use Marrai to understand how AI platforms describe their category, find early visibility opportunities, and build authority before competitors dominate AI answers.",
  },
] as const satisfies readonly FaqItem[]

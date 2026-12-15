export type HomepageSectionId =
  | "navbar"
  | "hero"
  | "ai-discovery"
  | "scroll-feature"
  | "tracking-feature"
  | "cta"
  | "faq"
  | "footer";

export type HomepageSection = {
  id: HomepageSectionId;
  label: string;
};

export const brandAssets = {
  logoPrimaryLight: "/brand/logo-primary-light.svg",
  logoPrimaryDark: "/brand/logo-primary-dark.svg",
  iconMarkLight: "/brand/icon-mark-light.svg",
  iconMarkDark: "/brand/icon-mark-dark.svg",
  wordMarkLight: "/brand/marrai-wordmark-light.svg",
  wordMarkDark: "/brand/marrai-wordmark-dark.svg"
} as const;

export const homepageSections = [
  {
    id: "navbar",
    label: "Navbar",
  },
  {
    id: "hero",
    label: "Hero Section",
  },
  {
    id: "ai-discovery",
    label: "AI Discovery Section",
  },
  {
    id: "scroll-feature",
    label: "Scroll Feature Section",
  },
  {
    id: "tracking-feature",
    label: "Tracking Feature Section",
  },
  {
    id: "cta",
    label: "CTA Section",
  },
  {
    id: "faq",
    label: "FAQ Section",
  },
  {
    id: "footer",
    label: "Footer Section",
  },
] as const satisfies readonly HomepageSection[];

export const siteCopy = {
  brandName: "Marrai",
} as const;


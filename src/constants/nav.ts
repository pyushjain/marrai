export type ProjectEntryAction = {
  href: "/sign-up" | "/onboarding" | `/workspace/${string}`;
  label: "Get Started" | "Go to Dashboard";
};

export const primaryNavItems = [
  { label: "Home", href: "/" },
  { label: "AI Visibility", href: "/#ai-discovery" },
  { label: "Platforms", href: "/#platforms" },
  { label: "FAQ", href: "/#faq" },
] as const;

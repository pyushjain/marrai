import type { ClerkProvider } from "@clerk/nextjs";
import { shadcn } from "@clerk/ui/themes";
import type { ComponentProps } from "react";

import { brandAssets } from "@/constants/homepage-copy";

type ClerkAppearance = NonNullable<ComponentProps<typeof ClerkProvider>["appearance"]>;

const authCard = {
  options: {
    autoFocus: false,
    logoImageUrl: brandAssets.iconMarkDark,
    logoLinkUrl: "/",
    logoPlacement: "inside",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full overflow-hidden rounded-2xl border border-muted-foreground/20 bg-card shadow-xl",
    card: "rounded-none bg-card px-5 py-7 shadow-none sm:px-9 sm:py-8",
    logoImage: "size-12 rounded-xl object-contain",
    headerTitle: "text-h3 font-semibold tracking-tight text-foreground sm:text-h2",
    headerSubtitle: "text-body leading-relaxed text-muted-foreground",
    socialButtonsBlockButton:
      "min-h-11 rounded-lg border border-muted-foreground/35 bg-background text-foreground shadow-none hover:bg-muted",
    formFieldInput:
      "min-h-11 rounded-lg border border-muted-foreground/60 bg-background! text-base text-foreground shadow-none placeholder:text-muted-foreground focus:border-ring focus:ring-1 focus:ring-ring/60 sm:text-body",
    formButtonPrimary:
      "min-h-11 rounded-lg bg-primary text-body font-semibold text-primary-foreground shadow-none hover:bg-primary/90",
    footer: "bg-card",
    footerAction: "border-t border-border",
    footerActionLink: "font-medium text-primary underline-offset-4 hover:underline",
  },
} satisfies NonNullable<ClerkAppearance["signIn"]>;

export const marraiClerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  captcha: { theme: "dark" },
  elements: {
    userButtonPopoverCard: "dark rounded-xl border border-border bg-card text-card-foreground",
    modalContent: "dark",
  },
  signIn: authCard,
  signUp: authCard,
} satisfies ClerkAppearance;

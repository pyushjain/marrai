import {
  Activity,
  BrainCircuit,
  ChartNoAxesCombined,
  ChevronRight,
  Globe,
  LayoutGrid,
  Menu,
  PanelLeftClose,
  Plug,
  ScanSearch,
  Settings2,
  Radar,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { ProductLogo } from "@/components/layout/product-logo";
import type { Snapshot } from "@marrai/contracts";
import { Dialog } from "radix-ui";
import { useState } from "react";

const groups = [
  [
    "Workspace",
    [
      ["Overview", LayoutGrid],
      ["AI Visibility", ChartNoAxesCombined],
      ["Competitors", UsersRound],
      ["Site Audit", ScanSearch],
    ],
  ],
  [
    "Intelligence",
    [
      ["Axiom", Radar],
      ["Knowledge", BrainCircuit],
    ],
  ],
  [
    "Organization",
    [
      ["Integrations", Plug],
      ["Activity", Activity],
      ["Settings", Settings2],
    ],
  ],
] as const;
export type Tab = (typeof groups)[number][1][number][0];
export type Navigate = (tab: Tab) => void;

const tabs = groups.flatMap(([, items]) => items.map(([name]) => name));
export const tabSlug = (tab: Tab) => tab.toLowerCase().replaceAll(" ", "-");
const legacyTabs = new Map<string, Tab>([
  ["visibility", "AI Visibility"],
  ["strategist", "Axiom"],
  ["memory", "Knowledge"],
]);
export const tabFromSlug = (slug?: string | null): Tab =>
  tabs.find((name) => tabSlug(name) === slug) ??
  (slug ? legacyTabs.get(slug) : undefined) ??
  "Overview";

export function Sidebar({
  tab,
  go,
  s,
  domain,
  collapse,
  preview,
  organization,
}: {
  tab: Tab;
  go: Navigate;
  s?: Snapshot;
  domain: string;
  collapse: () => void;
  preview: boolean;
  organization?: string;
}) {
  const [open, setOpen] = useState(false);
  const nav = (
    <div className="flex h-full flex-col overflow-y-auto px-3.5 pb-4">
      <div className="flex h-[68px] shrink-0 items-center justify-between px-2">
        <ProductLogo />
        <button
          className="icon-button hidden lg:flex"
          aria-label="Collapse sidebar"
          onClick={collapse}
        >
          <PanelLeftClose size={17} />
        </button>
        <button
          className="icon-button lg:hidden"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
        >
          <X size={18} />
        </button>
      </div>
      <button
        onClick={() => {
          go("Settings");
          setOpen(false);
        }}
        aria-label="Organization settings"
        className="mb-5 mt-1 flex items-center gap-2.5 rounded-lg border bg-card p-2.5 text-left hover:border-zinc-300"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#202826] text-sm font-semibold text-white">
          {(organization || s?.project.profile.brand || domain)
            .charAt(0)
            .toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">
            {organization || s?.project.profile.brand || domain}
          </div>
          <div className="truncate text-[11px] text-muted-foreground">
            {domain}
          </div>
        </div>
        <ChevronRight size={15} className="ml-auto text-muted-foreground" />
      </button>
      <nav aria-label="Workspace screens" className="space-y-5">
        {groups.map(([label, items]) => (
          <div key={label}>
            <p className="mb-2 px-3 text-[11px] font-medium tracking-wide text-muted-foreground">
              {label}
            </p>
            {items.map(([name, Icon]) => (
              <button
                key={name}
                className="nav-item"
                aria-current={tab === name ? "page" : undefined}
                onClick={() => {
                  go(name);
                  setOpen(false);
                }}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {preview && (
        <div className="mt-auto pt-8">
          <Link href="/onboarding" className="nav-item border-t pt-3">
            <Globe size={16} />
            My workspace
            <ChevronRight className="ml-auto" size={14} />
          </Link>
        </div>
      )}
    </div>
  );
  return (
    <>
      <aside className="sidebar hidden lg:block">
        {tab === "Axiom" ? <div className="ax-app-rail">
          <Link href="/" aria-label="Marrai home"><Image src="/brand/icon-mark-light.svg" alt="" width={36} height={36} /></Link>
          <nav aria-label="Workspace screens">{groups.map(([label, items]) => <div key={label}>{items.map(([name, Icon]) => <button type="button" key={name} title={name} aria-label={name} aria-current={tab === name ? "page" : undefined} onClick={() => go(name)}><Icon size={18} /></button>)}</div>)}</nav>
          <button type="button" title="Collapse sidebar" aria-label="Collapse sidebar" onClick={collapse}><PanelLeftClose size={16}/></button>
        </div> : nav}
      </aside>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger
          aria-label="Open menu"
          className="icon-button lg:hidden"
        >
          <Menu size={20} />
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Dialog.Content
            aria-describedby={undefined}
            className="dashboard fixed inset-y-0 left-0 z-50 w-[260px] bg-[#f8f9fa]"
          >
            <Dialog.Title className="sr-only">Workspace menu</Dialog.Title>
            {nav}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

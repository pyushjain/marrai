import {
  Bookmark,
  BrainCircuit,
  Crosshair,
  History,
  PanelRight,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { statusOf, type Investigation } from "./model";

export function AxiomToolbar({
  domain,
  workspace,
  selected,
  preparing,
  start,
  history,
  evidence,
  compare,
}: {
  domain: string;
  workspace?: string;
  selected?: Investigation;
  preparing: boolean;
  start?: () => void;
  history: (saved?: boolean) => void;
  evidence?: () => void;
  compare: () => void;
}) {
  const status = preparing ? "Preparing" : selected ? statusOf(selected) : "";
  return (
    <>
      <header className="ax-toolbar">
        <div className="ax-identity">
          <div className="ax-mark">
            <Crosshair size={21} strokeWidth={1.65} />
          </div>
          <div>
            <h1>Axiom</h1>
            <p>Marketing intelligence command center</p>
          </div>
        </div>
        <div className="ax-toolbar-actions">
          <Button
            size="sm"
            variant="ghost"
            aria-haspopup="dialog"
            onClick={() => history()}
          >
            <History /> History
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-haspopup="dialog"
            onClick={() => history(true)}
          >
            <Bookmark /> Saved
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-haspopup="dialog"
            disabled={!evidence}
            onClick={evidence}
          >
            <PanelRight /> Inspector
          </Button>
          {start && (
            <Button size="sm" disabled={preparing} onClick={start}>
              <Plus /> New investigation
            </Button>
          )}
        </div>
      </header>
      <div className="ax-context-bar">
        <div className="ax-context">
          <span className="ax-overline">Workspace</span>
          <span>{workspace || domain}</span>
          {workspace && workspace.toLowerCase() !== domain.toLowerCase() && (
            <span className="ax-muted">/ {domain}</span>
          )}
        </div>
        <div className="ax-context-actions">
          {status && (
            <span role="status" className="ax-status" data-status={status}>
              <i />
              {status}
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-haspopup="dialog"
            onClick={compare}
          >
            <BrainCircuit /> Compare memory off / on
          </Button>
        </div>
      </div>
    </>
  );
}

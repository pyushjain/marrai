import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";

export function Drawer({
  open,
  close,
  title,
  description,
  side = "right",
  wide,
  restore,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  description: string;
  side?: "left" | "right";
  wide?: boolean;
  restore: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="ax-overlay" />
        <Dialog.Content
          className={`dashboard ax-surface ax-drawer ax-drawer-${side}${wide ? " ax-drawer-wide" : ""}`}
          onCloseAutoFocus={(e) => {
            if (restore.current?.isConnected) {
              e.preventDefault();
              restore.current.focus({ preventScroll: true });
            }
          }}
        >
          <header className="ax-drawer-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Close ${title.toLowerCase()}`}
              >
                <X />
              </Button>
            </Dialog.Close>
          </header>
          <div className="ax-drawer-content">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

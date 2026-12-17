import { useState, type RefObject } from "react";
import type { Entry } from "@marrai/contracts";
import { Drawer } from "./drawer";
import { RecordPreview } from "./record-preview";
export function SourceRecordDrawer({
  source,
  close,
  restore,
  fetchRecord,
}: {
  source: string;
  close: () => void;
  restore: RefObject<HTMLElement | null>;
  fetchRecord: (id: string) => Promise<Entry>;
}) {
  const [id, follow] = useState(source);
  return (
    <Drawer
      open
      title="Source record"
      description="Workspace evidence"
      close={close}
      restore={restore}
    >
      <RecordPreview
        key={id}
        id={id}
        follow={follow}
        fetchRecord={fetchRecord}
      />
    </Drawer>
  );
}

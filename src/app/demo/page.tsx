import { publicWorkspaceOrgId } from "@/lib/public-workspace";
import { redirect } from "next/navigation";
import { Dashboard } from "@/components/workspace/workspace";
import { preview } from "./preview";

export const metadata = {
  title: "Workspace preview",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  const publicOrg = publicWorkspaceOrgId();
  if (publicOrg) redirect(`/workspace/${publicOrg}`);

  return (
    <main>
      <Dashboard s={preview} domain={preview.project.domain} />
    </main>
  );
}

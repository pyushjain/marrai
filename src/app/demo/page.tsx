import { Dashboard } from "@/components/workspace/workspace";
import { preview } from "./preview";

export const metadata = {
  title: "Workspace preview",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <main>
      <Dashboard s={preview} domain={preview.project.domain} />
    </main>
  );
}

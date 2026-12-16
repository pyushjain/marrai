import { demoVisibility } from "../../preview";

// Public, fictional evidence only. This module never opens a customer database.
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const answer = demoVisibility.find((row) => row.id === id);
  return answer
    ? Response.json(answer)
    : Response.json({ error: "Example answer not found" }, { status: 404 });
}

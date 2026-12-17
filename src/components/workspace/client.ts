import { errorEnvelope, type AxiomEvent } from "@marrai/contracts";
export type RequestApi = <T>(
  path: string,
  method?: string,
  payload?: unknown,
) => Promise<T>;
export type StreamApi = (path: string, payload: unknown, receive: (event: AxiomEvent) => void) => Promise<void>;
export function apiClient(token?: (() => Promise<string | null>) | null) {
  async function request(path: string, method: string, payload?: unknown) {
    const base =
      process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
    if (
      process.env.NODE_ENV === "production" &&
      new URL(base).protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(new URL(base).hostname)
    )
      throw Error("Configure an HTTPS API URL.");
    const jwt = await token?.();
    if (token && !jwt) throw Error("Session expired. Sign in again.");
    const res = await fetch(base.replace(/\/$/, "") + path, {
      method,
      cache: "no-store",
      headers: {
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
        ...(payload === undefined
          ? {}
          : {
              "content-type": "application/json",
              "idempotency-key": crypto.randomUUID(),
            }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    if (!res.ok) {
      const error = errorEnvelope.safeParse(await res.json().catch(() => undefined));
      throw Error(
        error.success ? error.data.error.message : `API returned ${res.status}`,
      );
    }
    return res;
  }
  const json: RequestApi = async (path, method = "GET", payload) =>
    (await request(path, method, payload)).json();
  const stream: StreamApi = async (path, payload, receive) => {
    const response = await request(path, "POST", payload);
    if (!response.body) throw Error("Axiom returned no response.");
    let buffer = "";
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) if (line) receive(JSON.parse(line) as AxiomEvent);
    }
    if (buffer) throw Error("Axiom's response was interrupted.");
  };
  return Object.assign(json, { stream });
}

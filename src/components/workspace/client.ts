import { errorEnvelope } from "@marrai/contracts";
export type RequestApi = <T>(
  path: string,
  method?: string,
  payload?: unknown,
) => Promise<T>;
export function apiClient(token: () => Promise<string | null>): RequestApi {
  return async <T>(path: string, method = "GET", payload?: unknown) => {
    const base =
      process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
    if (
      process.env.NODE_ENV === "production" &&
      new URL(base).protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(new URL(base).hostname)
    )
      throw Error("Configure an HTTPS API URL.");
    const jwt = await token();
    if (!jwt) throw Error("Session expired. Sign in again.");
    const res = await fetch(base.replace(/\/$/, "") + path, {
      method,
      cache: "no-store",
      headers: {
        authorization: `Bearer ${jwt}`,
        ...(payload === undefined
          ? {}
          : {
              "content-type": "application/json",
              "idempotency-key": crypto.randomUUID(),
            }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const value = await res.json();
    if (!res.ok) {
      const error = errorEnvelope.safeParse(value);
      throw Error(
        error.success ? error.data.error.message : `API returned ${res.status}`,
      );
    }
    return value as T;
  };
}

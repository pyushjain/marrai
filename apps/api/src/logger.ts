import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyBaseLogger } from "fastify";
import pino from "pino";
import { config } from "./config.ts";
import { ApiError } from "./errors.ts";

type ErrorDetails = {
  type: string;
  code?: string;
  statusCode?: number;
  message?: string;
  frames?: string[];
  cause?: ErrorDetails;
};

const errorMessages = new Map([
  ["28P01", "PostgreSQL rejected the configured password."],
  ["3D000", "The configured PostgreSQL database does not exist."],
  [
    "42P01",
    "A PostgreSQL table is missing. Check the database and applied migrations.",
  ],
  ["42501", "PostgreSQL denied permission for this operation."],
  ["53300", "PostgreSQL has reached its connection limit."],
  [
    "57014",
    "PostgreSQL canceled the query, which can happen after a statement timeout.",
  ],
  ["EADDRINUSE", "The configured address or port is already in use."],
  ["ECONNREFUSED", "The remote service refused the connection."],
  ["ENOTFOUND", "DNS could not resolve the remote hostname."],
  ["ETIMEDOUT", "The connection or operation timed out."],
]);

function formatError(err: ErrorDetails, label = "Error"): string {
  const summary = [
    err.type,
    err.code,
    err.statusCode && `HTTP ${err.statusCode}`,
  ]
    .filter(Boolean)
    .join(" ");
  const message = err.message ? ` — ${JSON.stringify(err.message)}` : "";
  const frames = (err.frames ?? [])
    .slice(0, 4)
    .map((frame) => `\n    ${frame}`)
    .join("");
  const cause = err.cause ? formatError(err.cause, "Caused by") : "";
  return `\n  ${label}: ${summary}${message}${frames}${cause}`;
}

const pretty: pino.DestinationStream = {
  write(line) {
    const { time, level, msg, err, ...fields } = JSON.parse(line);
    const details = Object.entries(fields)
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
      .join(" ");
    process.stdout.write(
      `${time} ${level.toUpperCase()} ${msg}${details ? ` | ${details}` : ""}${err ? formatError(err) : ""}\n`,
    );
  },
};

export const logger: FastifyBaseLogger = pino(
  {
    base: { service: "marrai-api" },
    level:
      config.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info"),
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (level) => ({ level }) },
    serializers: {
      err: errorDetails,
      req: (req) => ({ method: req.method, route: req.routeOptions?.url }),
    },
  },
  (config.LOG_FORMAT ??
    (process.env.NODE_ENV === "production" ? "json" : "pretty")) === "pretty"
    ? pretty
    : process.stdout,
);

export const logContext = new AsyncLocalStorage<FastifyBaseLogger>();
export const currentLogger = () => logContext.getStore() ?? logger;

function errorDetails(error: unknown, depth = 0): ErrorDetails {
  if (!error || typeof error !== "object") return { type: typeof error };
  const err = error as Record<string, unknown>;
  const identifier = (value: unknown) =>
    typeof value === "string" && /^[a-zA-Z0-9_.-]{1,80}$/.test(value)
      ? value
      : undefined;
  const status = err.statusCode ?? err.status;
  const cause = err.lastError ?? err.cause;
  const code = identifier(err.code);
  // SDK and database messages may include customer data or credentials.
  // Remove the whole message before extracting frames, including multiline errors.
  const stackHeader =
    error instanceof Error && !(error instanceof ApiError)
      ? Error.prototype.toString.call(error)
      : undefined;
  const frames =
    stackHeader &&
    typeof err.stack === "string" &&
    err.stack.startsWith(stackHeader)
      ? err.stack
          .slice(stackHeader.length)
          .split("\n")
          .filter((line) => /^\s+at /.test(line))
          .slice(0, 8)
          .map((line) => line.trim())
      : undefined;
  return {
    type: identifier(err.name) ?? "Error",
    code,
    statusCode:
      typeof status === "number" && status >= 100 && status <= 599
        ? status
        : undefined,
    message:
      error instanceof ApiError ? error.message : errorMessages.get(code ?? ""),
    frames,
    cause:
      cause != null && depth < 3 ? errorDetails(cause, depth + 1) : undefined,
  };
}

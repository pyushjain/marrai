import { onboardingRoutes } from "./onboarding.ts";
import { randomUUID } from "node:crypto";
import Fastify, { LogController, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { logger, logContext } from "./logger.ts";
import { identity, type Identity } from "./auth.ts";
import { database } from "./db.ts";
import { projectRoutes } from "./routes.ts";
import { statuses } from "./providers/status.ts";
import { learningRoutes } from "./workflows/routes.ts";
import { scanRoutes } from "./workflows/scans.ts";
import { signalRoutes } from "./workflows/signals.ts";
import { dashboardRoutes } from "./workflows/dashboard.ts";
import { conversationRoutes } from "./workflows/conversation-routes.ts";
import { investigationRoutes } from "./workflows/investigation-routes.ts";
import { benchmarkRoutes } from "./evaluation/benchmark.ts";

export async function buildApp(auth: Identity = identity) {
  const app = Fastify({
    bodyLimit: 512 * 1024,
    loggerInstance: logger,
    logController: new LogController({
      disableRequestLogging: true,
      requestIdLogLabel: "requestId",
    }),
    genReqId: () => randomUUID(),
  });
  const failures = new WeakMap<FastifyRequest, Record<string, unknown>>();
  app.addHook("onRequest", (req, res, done) => {
    res.header("x-request-id", req.id);
    logContext.run(req.log, done);
  });
  app.addHook("onResponse", async (req, res) => {
    const statusCode = res.statusCode;
    const route = req.routeOptions.url;
    const fields = {
      event: "http.request",
      method: req.method,
      route: route ?? "(unmatched)",
      statusCode,
      durationMs: Math.round(res.elapsedTime),
      ...failures.get(req),
    };
    if (statusCode >= 500) req.log.error(fields, "Request failed");
    else if (statusCode >= 400) req.log.warn(fields, "Request rejected");
    else if (
      route === "/health" ||
      route === "/ready" ||
      req.method === "OPTIONS"
    )
      req.log.debug(fields, "Request completed");
    else req.log.info(fields, "Request completed");
  });
  await app.register(cors, {
    origin: config.FRONTEND_ORIGINS,
    exposedHeaders: ["x-request-id"],
  });
  await app.register(rateLimit, { max: 100, timeWindow: "1 minute" });
  app.setErrorHandler((err, req, res) => {
    if (err instanceof ZodError) {
      failures.set(req, {
        errorCode: "invalid_input",
        validationCodes: [...new Set(err.issues.map((issue) => issue.code))],
      });
      return res.code(400).send({
        error: {
          code: "invalid_input",
          message: err.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; ")
            .slice(0, 500),
        },
      });
    }
    if (err instanceof ApiError) {
      failures.set(req, { errorCode: err.code, err });
      return res
        .code(err.status)
        .send({ error: { code: err.code, message: err.message } });
    }
    const status =
      typeof err === "object" && err && "statusCode" in err
        ? Number(err.statusCode)
        : 500;
    failures.set(req, { errorCode: "request_failed", err });
    return res.code(status >= 400 && status < 600 ? status : 500).send({
      error: {
        code: "request_failed",
        message:
          status === 429
            ? "Too many requests. Try again shortly."
            : "Request failed. Check API configuration and try again.",
      },
    });
  });
  app.get("/health", async () => ({ status: "ok" }));
  app.get("/ready", async (req, res) => {
    try {
      await database().query(`select p.id from marrai.projects p
        cross join marrai.jobs j cross join marrai.tracked_prompts t
        cross join marrai.tracked_brands b cross join marrai.visibility_responses r
        cross join marrai.brand_mentions m cross join marrai.brand_rankings k
        cross join marrai.citation_sources s cross join marrai.response_citations c
        cross join marrai.search_rankings g limit 0`);
      return { status: "ready" };
    } catch (err) {
      failures.set(req, {
        errorCode: "database_unavailable",
        component: "postgres",
        err,
      });
      return res.code(503).send({ status: "database_unavailable" });
    }
  });
  onboardingRoutes(app, auth);
  const scope = projectRoutes(app, auth);
  learningRoutes(app, scope);
  scanRoutes(app, scope);
  signalRoutes(app, scope);
  dashboardRoutes(app, scope);
  investigationRoutes(app, scope);
  conversationRoutes(app, scope);
  benchmarkRoutes(app, scope);
  app.get("/v1/providers/status", async () => statuses());
  return app;
}

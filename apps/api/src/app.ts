import { onboardingRoutes } from "./onboarding.ts";
import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { config } from "./config.ts";
import { ApiError } from "./errors.ts";
import { identity, type Identity } from "./auth.ts";
import { database } from "./db.ts";
import { projectRoutes } from "./routes.ts";
import { statuses } from "./providers/status.ts";
import { learningRoutes } from "./workflows/routes.ts";
import { scanRoutes } from "./workflows/scans.ts";
import { signalRoutes } from "./workflows/signals.ts";
import { dashboardRoutes } from "./workflows/dashboard.ts";
import { benchmarkRoutes } from "./evaluation/benchmark.ts";

export async function buildApp(auth: Identity = identity) {
  const app = Fastify({
    bodyLimit: 512 * 1024,
    logger: {
      redact: ["req.headers.authorization", "req.headers.cookie"],
      level: process.env.NODE_ENV === "test" ? "silent" : "info",
    },
  });
  await app.register(cors, { origin: config.FRONTEND_ORIGINS });
  await app.register(rateLimit, { max: 100, timeWindow: "1 minute" });
  app.setErrorHandler((err, req, res) => {
    if (err instanceof ZodError)
      return res.code(400).send({
        error: {
          code: "invalid_input",
          message: err.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; ")
            .slice(0, 500),
        },
      });
    if (err instanceof ApiError)
      return res
        .code(err.status)
        .send({ error: { code: err.code, message: err.message } });
    const status =
      typeof err === "object" && err && "statusCode" in err
        ? Number(err.statusCode)
        : 500;
    req.log.warn({ status }, "Request failed");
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
  app.get("/ready", async (_, res) => {
    try {
      await database().query("select id from marrai.projects limit 0");
      return { status: "ready" };
    } catch {
      return res.code(503).send({ status: "database_unavailable" });
    }
  });
  onboardingRoutes(app, auth);
  const scope = projectRoutes(app, auth);
  learningRoutes(app, scope);
  scanRoutes(app, scope);
  signalRoutes(app, scope);
  dashboardRoutes(app, scope);
  benchmarkRoutes(app, scope);
  app.get("/v1/providers/status", async () => statuses());
  return app;
}

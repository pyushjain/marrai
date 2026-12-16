import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { worker } from "./jobs.ts";
import { pool } from "./db.ts";
import { logger } from "./logger.ts";
const app = await buildApp();
try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
} catch (err) {
  logger.fatal(
    { event: "server.start_failed", port: config.PORT, err },
    "API could not listen",
  );
  process.exitCode = 1;
  await app.close();
}

if (app.server.listening) {
  const controller = new AbortController();
  const running = worker(controller.signal);
  logger.info(
    { event: "worker.startup", enabled: Boolean(config.DATABASE_URL) },
    config.DATABASE_URL
      ? "Job worker started"
      : "Job worker disabled because DATABASE_URL is missing",
  );
  const stop = async (signal: NodeJS.Signals) => {
    logger.info({ event: "server.stopping", signal }, "API shutting down");
    controller.abort();
    try {
      await app.close();
    } finally {
      await running;
      await pool.end();
    }
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      stop(signal).catch((err) => {
        logger.error(
          { event: "server.shutdown_failed", err },
          "API shutdown failed",
        );
        process.exitCode = 1;
      });
    });
} else {
  await pool.end();
}

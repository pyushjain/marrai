import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { worker } from "./jobs.ts";
import { pool } from "./db.ts";
const app = await buildApp();
const controller = new AbortController();
const running = worker(controller.signal);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    controller.abort();
    await app.close();
    await running;
    await pool.end();
  });
await app.listen({ port: config.PORT, host: "0.0.0.0" });

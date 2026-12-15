import { demoStore, seed, seedMemory } from "./demo.ts";
import { suite } from "./benchmark.ts";
import { pool } from "../db.ts";
try {
  const s = await demoStore(process.argv[2] === "seed");
  switch (process.argv[2]) {
    case "seed":
      console.log(await seed(s));
      break;
    case "memory":
      console.log(await seedMemory(s));
      break;
    case "benchmark":
      console.log(await suite(s));
      break;
    default:
      throw Error("Unknown command");
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : "Command failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}

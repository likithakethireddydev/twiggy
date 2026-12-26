import { startSimulator } from "./commerce/orders.js";
import { config } from "./config.js";
import { startCleanUp } from "./db/cleanup.js";
import { migrate } from "./db/migrate.js";
import { one, pool } from "./db/pool.js";
import { seed } from "./db/seed.js";
import { getModel, modelName } from "./genie/model.js";
import { createApp } from "./http/app.js";
import { log, reason } from "./log.js";

// A database that is still waking up, or being replaced, is worth waiting for. After a minute, exit and let the host restart us.
for (let attempt = 1; ; attempt++) {
  try {
    await migrate();
    if (!(await one<{ n: number }>(pool, "select count(*) n from dishes"))!.n) log("info", "seeded", await seed());
    break;
  } catch (error) {
    log(attempt < 12 ? "warn" : "error", "database_not_ready", { attempt, ...reason(error) });
    if (attempt === 12) process.exit(1);
    await new Promise((r) => setTimeout(r, 5000));
  }
}

const stopSimulator = startSimulator(), stopCleanUp = startCleanUp();
const server = createApp().listen(config.port, () => {
  log("info", "started", { port: config.port, genie: getModel() ? modelName() : "built-in rules (no LLM key set)", commit: config.commit, boot_ms: Math.round(performance.now()) });
});
server.headersTimeout = 15_000; server.requestTimeout = 30_000; // how long a caller may take to send a request, not to read a stream
server.keepAliveTimeout = 125_000; // longer than the website and any proxy in front keep one, so none reuses a connection we are just closing
server.maxConnections = 1000;
process.on("unhandledRejection", (error) => { log("error", "unhandled_rejection", reason(error)); });
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    stopSimulator(); stopCleanUp();
    server.close(() => void pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });

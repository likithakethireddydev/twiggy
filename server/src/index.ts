import { startSimulator } from "./commerce/orders.js";
import { config } from "./config.js";
import { migrate } from "./db/migrate.js";
import { one, pool } from "./db/pool.js";
import { seed } from "./db/seed.js";
import { getModel, modelName } from "./genie/model.js";
import { createApp } from "./http/app.js";

await migrate();
if (!(await one<{ n: number }>(pool, "select count(*) n from dishes"))!.n) console.log("[seed]", await seed());

const stopSimulator = startSimulator();
const server = createApp().listen(config.port, () => {
  console.log(`[twiggy] API and MCP on port ${config.port}. Genie: ${getModel() ? modelName() : "built-in rules (no LLM key set)"}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    stopSimulator();
    server.close(() => void pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });

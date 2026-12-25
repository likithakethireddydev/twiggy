// Creates .env from the example with a fresh secret. Leaves an existing .env alone.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
if (existsSync(".env")) console.log("Using your existing .env");
else { writeFileSync(".env", readFileSync(".env.example", "utf8").replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString("base64")}`)); console.log("Created .env"); }

import fs from "fs";
import path from "path";
import { ensureDatabaseReady, getFullState } from "../src/lib/db";

function loadDotEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadDotEnvLocal();
  await ensureDatabaseReady();
  const state = await getFullState();
  console.log(
    `Kasvyn database ready (${state.storageBackend}). Transactions: ${state.transactions.length}, Documents: ${state.documents.length}, Period: ${state.settings.selectedPeriod}, Currency: ${state.settings.currency}.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Database init failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});

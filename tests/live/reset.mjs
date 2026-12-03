import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

export default async function reset() {
  const at = (p) => fileURLToPath(new URL(p, import.meta.url));
  const { module } = await runnerImport(at("../server/setup.ts"), { configFile: false, logLevel: "error", resolve: { alias: { "@": at("../../src") } } });
  const sql = module.pool();
  await module.reset(sql);
  await sql.end();
}

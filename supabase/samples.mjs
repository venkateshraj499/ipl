// npm run db:samples: adds sample people and challenges to the database in .env.local.
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const load = async (file) => (await runnerImport(fileURLToPath(new URL(`../src/server/${file}.ts`, import.meta.url)), { configFile: false, logLevel: "error", resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } } })).module;
const { connect } = await load("db");
const { addSamples } = await load("samples");
const sql = connect(process.env.DATABASE_URL, 1);
try {
  console.log(await addSamples(sql));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
await sql.end();

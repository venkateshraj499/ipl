// npm run db:seed: loads players and starting champions into the database in .env.local.
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

process.loadEnvFile(new URL("../.env.local", import.meta.url));
const load = async (file) => (await runnerImport(fileURLToPath(new URL(`../src/server/${file}.ts`, import.meta.url)), { configFile: false, logLevel: "error", resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } } })).module;
const { connect } = await load("db");
const { seed } = await load("seed");
const sql = connect(process.env.DATABASE_URL, 1);
console.log(await seed(sql));
await sql.end();

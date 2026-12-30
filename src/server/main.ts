import { makeApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { Store } from "./db.ts";
import { MADE, MADE_VERSIONS, record } from "./sample.ts";

const config = readConfig(process.env), db = new Store(config.database);
await db.migrate(new URL("../../../migrations/", import.meta.url));
if (config.demo && !(await db.latest(undefined)).some((s) => s.sample)) {
  const now = Date.now(), ago = (d: number | null) => (d === null ? null : new Date(now - d * 86_400_000));
  for (const [realm, project, version, from, to] of MADE_VERSIONS) await db.pool.query("INSERT INTO realm_versions VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", [realm, project, version, ago(from), ago(to)]);
  for (const m of MADE) await db.addRun(null, record(m, now), { listed: true, showName: true });
}
const tidy = () => db.tidy().catch((e) => console.error("tidy:", e.message));
await tidy();
const clock = setInterval(tidy, 6 * 3600_000);
const server = makeApp(config, db).listen(config.port, config.host, (e?: Error) => { if (e) throw e; console.log(`FCON is at ${config.baseUrl}`); });
for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { clearInterval(clock); server.close(() => void db.close().then(() => process.exit(0))); server.closeIdleConnections(); setTimeout(() => process.exit(1), 8000).unref(); });

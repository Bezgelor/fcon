import { makeApp } from "./app.ts";
import { DEMO_KEY, readConfig } from "./config.ts";
import { Store } from "./db.ts";
import { Live, QUIET_MINUTES } from "./live.ts";

const config = readConfig(process.env), db = new Store(config.database), live = new Live(db), started = Date.now();
await db.migrate(new URL("../../../migrations/", import.meta.url));
if (config.demo) await db.addServer("Sample", "Sample", true, DEMO_KEY);
const safely = (name: string, work: () => Promise<void>) => () => void work().catch((e) => console.error(name, e.message));
const tidy = safely("tidy:", () => db.tidy());
// After a restart, the servers get time to come back before their runs count as cut off.
const clocks = [setInterval(tidy, 3600_000), setInterval(safely("sweep:", async () => { if (Date.now() - started > QUIET_MINUTES * 60_000) await live.sweep(); }), 30_000)];
tidy();
const server = makeApp(config, db, live).listen(config.port, config.host, (e?: Error) => { if (e) throw e; console.log(`FCON is at ${config.baseUrl}`); });
for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { clocks.forEach(clearInterval); server.close(() => void db.close().then(() => process.exit(0))); setTimeout(() => server.closeAllConnections(), 1500).unref(); setTimeout(() => process.exit(1), 8000).unref(); });

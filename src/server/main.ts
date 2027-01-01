import { makeApp } from "./app.ts";
import { DEMO_FEED, DEMO_KEY, readConfig } from "./config.ts";
import { Store } from "./db.ts";
import { Readers } from "./feed.ts";
import { Live } from "./live.ts";

const config = readConfig(process.env), db = new Store(config.database), live = new Live(db), readers = new Readers(db, live);
await db.migrate(new URL("../../../migrations/", import.meta.url));
if (config.demo) await db.addServer("Sample", "Sample", { sample: true, key: DEMO_KEY, feed: DEMO_FEED });
const safely = (name: string, work: () => Promise<void>) => () => void work().catch((e) => console.error(name, e.message));
const tidy = safely("tidy:", () => db.tidy());
const look = safely("servers:", () => readers.look()), clocks = [setInterval(tidy, 3600_000), setInterval(safely("sweep:", () => live.sweep()), 30_000), setInterval(look, 30_000)];
const stop = new AbortController();
tidy(); look(); safely("older runs:", () => live.catchUp(stop.signal))();
const server = makeApp(config, db, live).listen(config.port, config.host, (e?: Error) => { if (e) throw e; console.log(`FCON is at ${config.baseUrl}`); });
for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { clocks.forEach(clearInterval); stop.abort(); server.close(() => void readers.stop().then(() => db.close()).then(() => process.exit(0))); setTimeout(() => server.closeAllConnections(), 1500).unref(); setTimeout(() => process.exit(1), 8000).unref(); });

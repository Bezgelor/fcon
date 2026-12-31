import { Store } from "./db.ts";

/** node dist/src/server/add-server.js REALM PROJECT [--sample]: makes a key for a server and prints it once. Needs FCON_DATABASE. */
const sample = process.argv.includes("--sample"), [realm, project = realm] = process.argv.slice(2).filter((a) => !a.startsWith("--")), url = process.env.FCON_DATABASE;
if (!realm || !url) { console.error("Usage: FCON_DATABASE=... add-server.js REALM [PROJECT] [--sample]"); process.exit(2); }
const db = new Store(url);
await db.migrate(new URL("../../../migrations/", import.meta.url));
console.log(await db.addServer(realm, project, sample));
await db.close();

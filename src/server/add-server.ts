import { newKey, Store } from "./db.ts";
import { feedAddress } from "./feed.ts";

/**
 * node dist/src/server/add-server.js REALM PROJECT FEED [--sample] [--new-key]: a game server FCON reads runs from. Prints the key for its settings.
 * For a realm that's here already it changes the feed's address and keeps the key. Needs FCON_DATABASE.
 */
const flag = (n: string) => process.argv.includes("--" + n), [realm, project, feed] = process.argv.slice(2).filter((a) => !a.startsWith("--")), url = process.env.FCON_DATABASE;
if (!realm || !project || !feed || !url) { console.error("Usage: FCON_DATABASE=... add-server.js REALM PROJECT https://the.server/its/feed/ [--sample] [--new-key]"); process.exit(2); }
const db = new Store(url);
await db.migrate(new URL("../../../migrations/", import.meta.url));
console.log(await db.addServer(realm, project, { feed: feedAddress(feed).href, sample: flag("sample"), ...(flag("new-key") ? { key: newKey() } : {}) }));
await db.close();

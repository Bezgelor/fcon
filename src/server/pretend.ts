import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { MADE, stream, type Made } from "./sample.ts";

/** A pretend game server. It plays made-up runs over HTTP, the way a real sender would. */
export interface Pretend { url: string; key: string; speed: number; stop?: AbortSignal }
const say = (m: string) => console.log(new Date().toISOString(), m);

async function send(o: Pretend, method: string, path: string, body?: string): Promise<{ status: number; body: any }> {
  for (let pause = 1; ; pause = Math.min(60, pause * 2)) {
    try {
      const batch = method === "POST", res = await fetch(new URL("/stream/v1/" + path, o.url), { method, headers: { authorization: `Bearer ${o.key}`, ...(body ? { "content-type": batch ? "application/x-ndjson" : "application/json" } : {}), ...(batch ? { "content-encoding": "gzip" } : {}) }, body: body && (batch ? new Uint8Array(gzipSync(body)) : body), signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(o.stop ? [o.stop] : [])]) });
      if (res.status !== 429 && res.status < 500) return { status: res.status, body: await res.json().catch(() => ({})) };
      pause = Math.max(pause, Number(res.headers.get("retry-after")) || 0);
    } catch (e) { if (o.stop?.aborted) throw e; }
    await wait(pause * 1000, undefined, { signal: o.stop });
  }
}
/** Plays one run. At speed Infinity it's sent all at once, as if it had happened `daysAgo`. Returns the addresses. */
export async function play(o: Pretend, m: Made): Promise<{ page: string; api: string }> {
  const old = o.speed === Infinity, began = Date.now(), events = stream(m, old ? began - m.daysAgo * 86_400_000 : began), key = randomUUID();
  let at = 0, answer: any;
  for (let n = 0; at < events.length; n++) {
    const until = old ? Infinity : (Date.now() - began) * o.speed, from = at;
    while (at < events.length && events[at].t <= until && (!old || at - from < 4000)) at++;
    if (at > from) { const a = await send(o, "POST", `runs/${key}/batches/${n}`, events.slice(from, at).map((e) => JSON.stringify(e)).join("\n")); if (a.status !== 200) throw new Error(`FCON said ${a.status}: ${JSON.stringify(a.body)}`); if (!n) say(`${m.place}: ${a.body.page}`); answer = a.body; } else n--;
    if (!old) await wait(1000, undefined, { signal: o.stop });
  }
  return answer;
}
export const address = async (o: Pretend, kind: "players" | "guilds", who: string): Promise<string> => (await send(o, "PUT", `${kind}/${who}`)).body.page;
/** The older runs, so there's something to look at. */
export async function seed(o: Pretend): Promise<void> { for (const m of [...MADE].sort((a, b) => b.daysAgo - a.daysAgo)) await play({ ...o, speed: Infinity }, m); }

if (import.meta.main) {
  const arg = (n: string) => { const i = process.argv.indexOf("--" + n); return i < 0 ? undefined : process.argv[i + 1]; }, stop = new AbortController();
  const o: Pretend = { url: process.env.FCON_URL ?? "http://localhost:4680", key: process.env.FCON_KEY ?? "", speed: Number(arg("speed") ?? 1), stop: stop.signal };
  for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => { stop.abort(); setTimeout(() => process.exit(0), 200); });
  const hello = await send(o, "GET", "hello");
  if (hello.status !== 200) { console.error("FCON doesn't know this key."); process.exit(1); }
  try {
    if (process.argv.includes("--seed")) await seed(o);
    say(`Player: ${await address(o, "players", "sample-huck-ironside")}`); say(`Guild: ${await address(o, "guilds", "sample-paper-tigers")}`);
    if (!process.argv.includes("--seed-only")) for (let i = 0; ; i++) { await play(o, { ...MADE[i % 3], seed: Date.now() % 100_000 }); if (process.argv.includes("--once")) break; await wait((Number(arg("rest") ?? 60)) * 1000, undefined, { signal: stop.signal }); }
  } catch (e) { if (!stop.signal.aborted) throw e; }
}

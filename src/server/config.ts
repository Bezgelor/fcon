export interface Config {
  host: string;
  port: number;
  baseUrl: URL;
  database: string;
  /** How many proxies in front may set the visitor's address. */
  proxies: number;
  /** Made-up runs and a key everybody knows. Only allowed on this computer. */
  demo: boolean;
}
export const DEMO_KEY = "fcon_demo-key-for-this-computer-only", DEMO_FEED = "http://127.0.0.1:4681/";

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const host = env.FCON_HOST ?? "127.0.0.1", port = Number(env.FCON_PORT ?? 4680), demo = env.FCON_DEMO === "1";
  const baseUrl = new URL(env.FCON_BASE_URL ?? `http://localhost:${port}`), database = env.FCON_DATABASE;
  if (!database) throw new Error("Set FCON_DATABASE to a PostgreSQL address.");
  if (!Number.isInteger(port)) throw new Error("FCON_PORT isn't a number.");
  if (demo && (!["127.0.0.1", "::1"].includes(host) || !["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("FCON_DEMO works on this computer only.");
  return { host, port, baseUrl, database, demo, proxies: Number(env.FCON_PROXIES ?? 0) };
}

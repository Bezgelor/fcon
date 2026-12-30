export interface Config {
  host: string;
  port: number;
  baseUrl: URL;
  database: string;
  /** How many proxies in front may set the client's address. */
  proxies: number;
  /** Sample runs, and sign-in as a test player. Only allowed on this computer. */
  demo: boolean;
  oidc?: { issuer: URL; clientId: string; clientSecret: string; label: string };
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const host = env.FCON_HOST ?? "127.0.0.1", port = Number(env.FCON_PORT ?? 4680), demo = env.FCON_DEMO === "1";
  const baseUrl = new URL(env.FCON_BASE_URL ?? `http://localhost:${port}`), database = env.FCON_DATABASE;
  if (!database) throw new Error("Set FCON_DATABASE to a PostgreSQL address.");
  if (!Number.isInteger(port)) throw new Error("FCON_PORT isn't a number.");
  // Anyone can sign in as a test player, so this must never be reachable from outside.
  if (demo && (!["127.0.0.1", "::1"].includes(host) || !["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("FCON_DEMO works on this computer only.");
  const { FCON_OIDC_ISSUER: issuer, FCON_OIDC_CLIENT_ID: clientId, FCON_OIDC_CLIENT_SECRET: clientSecret } = env;
  if (issuer && !(clientId && clientSecret)) throw new Error("FCON_OIDC_ISSUER needs FCON_OIDC_CLIENT_ID and FCON_OIDC_CLIENT_SECRET.");
  return { host, port, baseUrl, database, demo, proxies: Number(env.FCON_PROXIES ?? 0), oidc: issuer ? { issuer: new URL(issuer), clientId: clientId!, clientSecret: clientSecret!, label: env.FCON_OIDC_LABEL ?? "Bezgelor" } : undefined };
}

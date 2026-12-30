export type GoAlertAuth =
  | { mode: "password"; username: string; password: string }
  | { mode: "token"; token: string };

export interface GoAlertConfig {
  baseUrl: string;
  auth: GoAlertAuth;
  readOnly: boolean;
  referer: string;
}

export class ConfigError extends Error {}

export const SESSION_COOKIE = "goalert_session.2";

export function tokenSetupSteps(baseUrl: string): string {
  return [
    `To get a session token (works with Google or any other sign-in):`,
    `  1. Open ${baseUrl} in Chrome and sign in.`,
    `  2. Open DevTools > Application > Cookies > ${baseUrl}.`,
    `  3. Copy the value of the "${SESSION_COOKIE}" cookie.`,
    `  4. Set GOALERT_TOKEN to that value and restart goalert-mcp.`,
    `Do not click "Log out" in GoAlert: that ends the session and the token stops working.`,
  ].join("\n");
}

// Accept what people paste: the bare value, "name=value", a "Bearer " prefix, or quotes.
export function normalizeToken(raw: string): string {
  let t = raw.trim().replace(/^bearer\s+/i, "");
  const cookie = t.match(/(?:^|;\s*)goalert_session(?:\.2)?=([^;]+)/);
  if (cookie) t = cookie[1]!;
  return t.trim().replace(/^["']|["']$/g, "");
}

export function loadConfig(env: NodeJS.ProcessEnv | Record<string, string | undefined>): GoAlertConfig {
  const rawBase = env.GOALERT_BASE_URL?.trim();
  if (!rawBase) throw new ConfigError("GOALERT_BASE_URL is required (e.g. https://goalert.example.com)");
  let url: URL;
  try {
    url = new URL(rawBase);
  } catch {
    throw new ConfigError(`GOALERT_BASE_URL is not a valid URL: ${rawBase}`);
  }
  // Keep any sub-path (e.g. reverse-proxy deploys at https://example.com/goalert/)
  // but strip a trailing slash so we can append "/api/graphql" cleanly.
  const baseUrl = `${url.protocol}//${url.host}${url.pathname}`.replace(/\/+$/, "");

  const username = env.GOALERT_USERNAME?.trim();
  const password = env.GOALERT_PASSWORD;
  const token = env.GOALERT_TOKEN ? normalizeToken(env.GOALERT_TOKEN) : undefined;

  const hasPassword = Boolean(username || password);
  const hasToken = Boolean(token);
  if (hasPassword && hasToken) {
    throw new ConfigError("Provide either GOALERT_USERNAME/GOALERT_PASSWORD or GOALERT_TOKEN, not both");
  }
  if (!hasPassword && !hasToken) {
    throw new ConfigError(
      [
        "No credentials. Choose one setup:",
        "  A. GoAlert username + password: set GOALERT_USERNAME and GOALERT_PASSWORD.",
        "  B. Sign in with Google (or other SSO): set GOALERT_TOKEN.",
        tokenSetupSteps(baseUrl),
      ].join("\n"),
    );
  }

  let auth: GoAlertAuth;
  if (hasToken) {
    auth = { mode: "token", token: token! };
  } else {
    if (!username) throw new ConfigError("GOALERT_USERNAME is required when using password auth");
    if (!password) throw new ConfigError("GOALERT_PASSWORD is required when using password auth");
    auth = { mode: "password", username, password };
  }

  return {
    baseUrl,
    auth,
    readOnly: /^(1|true|yes)$/i.test(env.GOALERT_READ_ONLY?.trim() ?? ""),
    referer: env.GOALERT_REFERER?.trim() || baseUrl,
  };
}

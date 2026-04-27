import { config, SCOPES, TESLA_AUTH_BASE, TESLA_FLEET_AUTH_BASE } from "./config";

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
};

export function buildAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: SCOPES.join(" "),
    state,
    prompt: "login",
  });
  return `${TESLA_AUTH_BASE}/authorize?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    audience: config.audience,
    redirect_uri: config.redirectUri,
  });
  const res = await fetch(`${TESLA_FLEET_AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Tesla token request failed (${res.status}): ${text.slice(0, 500)}`);
  }
  return (await res.json()) as TokenResponse;
}

type IdTokenClaims = { sub?: string; email?: string };

export function decodeIdToken(idToken: string | undefined): IdTokenClaims {
  if (!idToken) return {};
  const parts = idToken.split(".");
  if (parts.length !== 3) return {};
  try {
    const payload = Buffer.from(parts[1], "base64url").toString("utf8");
    return JSON.parse(payload) as IdTokenClaims;
  } catch {
    return {};
  }
}

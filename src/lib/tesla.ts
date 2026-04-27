import { config, SCOPES, TESLA_AUTH_BASE } from "./config";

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

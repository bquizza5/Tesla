import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { config, TESLA_FLEET_AUTH_BASE } from "@/lib/config";
import { constantTimeEqual } from "@/lib/crypto";
import { decodeIdToken, exchangeCodeForTokens } from "@/lib/tesla";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "tsb_state";

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

function htmlResponse(body: string, status: number, nonce: string, clearCookie: boolean): NextResponse {
  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  const res = new NextResponse(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Pragma": "no-cache",
      "Content-Security-Policy": csp,
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
  if (clearCookie) res.cookies.delete(STATE_COOKIE);
  return res;
}

function errorPage(message: string, status = 400): NextResponse {
  const nonce = randomBytes(16).toString("base64");
  const body = `<!doctype html><html><head><meta charset="utf-8"><title>Authorization failed</title>
<style>body{font-family:system-ui;background:#0e1116;color:#e6edf3;padding:3rem;max-width:640px;margin:0 auto}
.err{background:#161b22;border:1px solid #30363d;border-radius:12px;padding:1.5rem}
h1{margin-top:0}a{color:#58a6ff}</style></head>
<body><div class="err"><h1>Authorization failed</h1><p>${escapeHtml(message)}</p>
<p><a href="/">Try again</a></p></div></body></html>`;
  return htmlResponse(body, status, nonce, true);
}

function successPage(payload: object, email: string): NextResponse {
  const nonce = randomBytes(16).toString("base64");
  const json = JSON.stringify(payload, null, 2);
  const body = `<!doctype html><html><head><meta charset="utf-8"><title>Authorized</title>
<style>
  body{font-family:system-ui;background:#0e1116;color:#e6edf3;padding:2rem;max-width:760px;margin:0 auto;line-height:1.5}
  .ok{background:#161b22;border:1px solid #30363d;border-radius:12px;padding:1.5rem}
  h1{margin-top:0}
  .muted{color:#8b949e;font-size:.9rem}
  pre{background:#0a0d12;border:1px solid #30363d;border-radius:8px;padding:1rem;overflow:auto;font-size:.85rem;max-height:50vh}
  code{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,monospace}
  .row{display:flex;gap:.5rem;margin:1rem 0;flex-wrap:wrap}
  button{background:#1f6feb;color:#fff;border:0;padding:.6rem 1rem;border-radius:6px;font-weight:600;cursor:pointer;font-size:.9rem}
  button.secondary{background:#21262d;border:1px solid #30363d}
  button:hover{filter:brightness(1.1)}
  .warn{background:#3a1d1d;border:1px solid #5a2828;border-radius:8px;padding:.75rem 1rem;margin:1rem 0;font-size:.9rem}
</style></head>
<body><div class="ok">
<h1>Authorized as ${escapeHtml(email)}</h1>
<p class="muted">Save the credentials below to the home controller. They will not be shown again — re-run the OAuth flow if you lose them.</p>
<div class="warn"><strong>Single use:</strong> the refresh token rotates on every use. Whatever uses it next becomes the source of truth. Don't paste it into multiple places.</div>
<pre id="cred"><code>${escapeHtml(json)}</code></pre>
<div class="row">
  <button id="copy">Copy JSON</button>
  <button id="download" class="secondary">Download credentials.json</button>
</div>
<p class="muted">You can close this tab when finished. The site can be paused on Netlify until you need to re-authorize.</p>
</div>
<script nonce="${nonce}">
(function(){
  var json = document.getElementById('cred').textContent;
  document.getElementById('copy').addEventListener('click', function(){
    navigator.clipboard.writeText(json).then(function(){
      var b = document.getElementById('copy'); var t = b.textContent;
      b.textContent = 'Copied'; setTimeout(function(){ b.textContent = t; }, 1500);
    });
  });
  document.getElementById('download').addEventListener('click', function(){
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'credentials.json';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 0);
  });
})();
</script>
</body></html>`;
  return htmlResponse(body, 200, nonce, true);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const teslaError = searchParams.get("error");

  if (teslaError) return errorPage(`Tesla returned: ${teslaError}`);
  if (!code || !state) return errorPage("Missing code or state.");

  const cookieState = req.cookies.get(STATE_COOKIE)?.value;
  if (!cookieState || !constantTimeEqual(cookieState, state)) {
    return errorPage("State mismatch. The login link expired or was tampered with.");
  }

  let tokens;
  try {
    tokens = await exchangeCodeForTokens(code);
  } catch (e) {
    return errorPage(`Token exchange failed: ${(e as Error).message}`, 502);
  }

  const claims = decodeIdToken(tokens.id_token);
  const email = (claims.email ?? "").toLowerCase();

  if (!email) return errorPage("ID token did not contain an email claim.");
  if (!config.allowedEmails.includes(email)) {
    return errorPage(`Email ${email} is not authorized for this app.`, 403);
  }

  const payload = {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: tokens.refresh_token,
    audience: config.audience,
    scope: tokens.scope ?? "",
    token_endpoint: `${TESLA_FLEET_AUTH_BASE}/token`,
    issued_at: Math.floor(Date.now() / 1000),
    email,
  };

  return successPage(payload, email);
}

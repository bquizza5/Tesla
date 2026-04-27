import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { config, SCOPES, TESLA_FLEET_AUTH_BASE } from "@/lib/config";
import { constantTimeEqual } from "@/lib/crypto";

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

function successPage(code: string): NextResponse {
  const nonce = randomBytes(16).toString("base64");
  const tokenEndpoint = `${TESLA_FLEET_AUTH_BASE}/token`;
  const audienceNote = "https://fleet-api.prd.na.vn.cloud.tesla.com (NA) — match the region the vehicle is in.";

  const curl = `curl -X POST "${tokenEndpoint}" \\
  --data-urlencode "grant_type=authorization_code" \\
  --data-urlencode "client_id=${config.clientId}" \\
  --data-urlencode "client_secret=$TESLA_CLIENT_SECRET" \\
  --data-urlencode "code=${code}" \\
  --data-urlencode "audience=https://fleet-api.prd.na.vn.cloud.tesla.com" \\
  --data-urlencode "redirect_uri=${config.redirectUri}"`;

  const body = `<!doctype html><html><head><meta charset="utf-8"><title>Auth code ready</title>
<style>
  body{font-family:system-ui;background:#0e1116;color:#e6edf3;padding:2rem;max-width:820px;margin:0 auto;line-height:1.5}
  .ok{background:#161b22;border:1px solid #30363d;border-radius:12px;padding:1.5rem}
  h1{margin-top:0}h2{font-size:1rem;margin:1.5rem 0 .5rem;color:#8b949e;text-transform:uppercase;letter-spacing:.05em}
  .muted{color:#8b949e;font-size:.9rem}
  .warn{background:#3a2a1d;border:1px solid #5a4528;border-radius:8px;padding:.75rem 1rem;margin:1rem 0;font-size:.9rem}
  pre{background:#0a0d12;border:1px solid #30363d;border-radius:8px;padding:1rem;overflow:auto;font-size:.85rem;white-space:pre-wrap;word-break:break-all}
  code{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,monospace}
  .row{display:flex;gap:.5rem;margin:.75rem 0;flex-wrap:wrap}
  button{background:#1f6feb;color:#fff;border:0;padding:.5rem .9rem;border-radius:6px;font-weight:600;cursor:pointer;font-size:.85rem}
  button.secondary{background:#21262d;border:1px solid #30363d}
  button:hover{filter:brightness(1.1)}
  dl{display:grid;grid-template-columns:max-content 1fr;gap:.4rem 1rem;font-size:.9rem;margin:0}
  dt{color:#8b949e}dd{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,monospace;word-break:break-all}
</style></head>
<body><div class="ok">
<h1>Auth code ready</h1>
<div class="warn"><strong>Tesla auth codes expire in ~30 seconds.</strong> Run the curl on the NUC immediately. If it fails, click <a href="/" style="color:#ffb86c">Try again</a>.</div>

<h2>Auth code</h2>
<pre id="code"><code>${escapeHtml(code)}</code></pre>
<div class="row"><button id="copy-code">Copy code</button></div>

<h2>Exchange this on the NUC</h2>
<p class="muted">Set <code>TESLA_CLIENT_SECRET</code> in the NUC's environment first, then run:</p>
<pre id="curl"><code>${escapeHtml(curl)}</code></pre>
<div class="row">
  <button id="copy-curl">Copy curl</button>
  <button id="download" class="secondary">Download exchange.sh</button>
</div>

<h2>Reference</h2>
<dl>
  <dt>client_id</dt><dd>${escapeHtml(config.clientId)}</dd>
  <dt>redirect_uri</dt><dd>${escapeHtml(config.redirectUri)}</dd>
  <dt>scope</dt><dd>${escapeHtml(SCOPES.join(" "))}</dd>
  <dt>token_endpoint</dt><dd>${escapeHtml(tokenEndpoint)}</dd>
  <dt>audience</dt><dd>${escapeHtml(audienceNote)}</dd>
</dl>

<p class="muted" style="margin-top:1.5rem">After successful exchange, the NUC stores the returned <code>refresh_token</code>. The website never sees the tokens. You can pause Netlify now.</p>
</div>
<script nonce="${nonce}">
(function(){
  function copyEl(id, btnId){
    var t = document.getElementById(id).textContent;
    navigator.clipboard.writeText(t).then(function(){
      var b = document.getElementById(btnId); var orig = b.textContent;
      b.textContent = 'Copied'; setTimeout(function(){ b.textContent = orig; }, 1200);
    });
  }
  document.getElementById('copy-code').addEventListener('click', function(){ copyEl('code','copy-code'); });
  document.getElementById('copy-curl').addEventListener('click', function(){ copyEl('curl','copy-curl'); });
  document.getElementById('download').addEventListener('click', function(){
    var script = '#!/usr/bin/env bash\\nset -euo pipefail\\nif [ -z "\${TESLA_CLIENT_SECRET:-}" ]; then echo "TESLA_CLIENT_SECRET not set" >&2; exit 1; fi\\n' + document.getElementById('curl').textContent + '\\n';
    var blob = new Blob([script], { type: 'text/x-shellscript' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'exchange.sh';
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

  return successPage(code);
}

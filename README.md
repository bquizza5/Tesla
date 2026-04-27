# Tesla Solar Broker

Tiny Next.js site whose only job is to start the Tesla Fleet API OAuth
flow and hand the resulting **auth code** to a home solar controller (NUC)
once. The website never holds `client_secret` and never sees any tokens —
the NUC does the code-for-token exchange itself.

After the flow, the NUC holds `client_id`, `client_secret`, and the rotating
refresh token, and refreshes Tesla access tokens itself. **This site can be
paused on Netlify** between authorizations — bring it back up only when you
need to re-authorize.

## Architecture

```
Browser ──► /api/auth/login ──► auth.tesla.com ──► /redirect
                                                         │
                                            displays auth code + curl
                                                         │
                                              copy / paste → NUC
                                                         │
        NUC ──code + client_secret──► fleet-auth.prd.vn.cloud.tesla.com/token
        NUC ◄──── access_token + refresh_token ────
                                                         │
        NUC ──refresh_token──► /token (rotates on every call)
        NUC ◄── new access_token + new refresh_token ───
```

The website holds nothing secret. Only `client_id` and `redirect_uri` —
both non-sensitive.

## One-time setup

### 1. On developer.tesla.com

- App registered. Note `client_id` and `client_secret` — `client_secret`
  goes on the NUC only.
- **Allowed Origin**: your Netlify domain (e.g. `https://www.example.dev`).
- **Allowed Redirect URI**: `https://www.example.dev/redirect`.

### 2. Public key

Generate the partner key pair (the **private** key stays on the NUC for
vehicle command signing; the **public** key is hosted here):

```sh
openssl ecparam -name prime256v1 -genkey -noout -out tesla-private.pem
openssl ec -in tesla-private.pem -pubout -out com.tesla.3p.public-key.pem
```

Drop `com.tesla.3p.public-key.pem` into `public/.well-known/appspecific/`
and commit it. After it deploys, register the partner account once via
`POST /api/1/partner_accounts`.

> Tesla validates command signatures against the *registered* public key,
> not by re-fetching the URL on every command. But the URL must be reachable
> at registration time, so don't pause the site until you've registered the
> partner account.

### 3. Netlify env vars

In **Site settings → Environment variables**:

| Var | Value | Secret? |
|---|---|---|
| `TESLA_CLIENT_ID` | from developer.tesla.com | not really |
| `TESLA_REDIRECT_URI` | `https://www.example.dev/redirect` | no |

That's it. **`TESLA_CLIENT_SECRET` is intentionally not on Netlify** — it
lives on the NUC.

### 4. Netlify build settings

- **Base directory**: empty (root). Previously `portfolio/` — clear it.
- **Build command**: `npm run build`
- **Publish directory**: `.next`
- The `@netlify/plugin-nextjs` plugin is wired up in `netlify.toml`.

## Usage

### Initial authorization

1. On the NUC, set `TESLA_CLIENT_SECRET` in the home app's env (e.g.
   `/etc/tesla-broker/secrets.env`, mode 600).
2. Open `https://www.example.dev/` and click **Authorize with Tesla**.
3. Sign in with the Tesla account that owns the vehicle.
4. The success page shows the auth code and a pre-filled `curl` command.
   **Tesla auth codes expire in ~30 seconds** — be ready to paste it.
5. On the NUC, run the curl (or save `exchange.sh` and run it):

   ```sh
   curl -X POST "https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token" \
     --data-urlencode "grant_type=authorization_code" \
     --data-urlencode "client_id=<your client_id>" \
     --data-urlencode "client_secret=$TESLA_CLIENT_SECRET" \
     --data-urlencode "code=<from website>" \
     --data-urlencode "audience=https://fleet-api.prd.na.vn.cloud.tesla.com" \
     --data-urlencode "redirect_uri=https://www.example.dev/redirect"
   ```

6. Tesla returns JSON with `access_token`, `refresh_token`, `expires_in`,
   `id_token`. The NUC persists `refresh_token` (e.g.
   `/var/lib/tesla-broker/refresh_token`, mode 600).
7. **Pause the Netlify site.** It's no longer needed.

### Pausing the site on Netlify

Site settings → Build & deploy → Build settings → **Stop builds** *and*
Site settings → General → Site management → **Disable site**. Re-enable
when you need to re-authorize.

### NUC refresh flow (out of scope here)

```
POST https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token
grant_type=refresh_token
client_id=<from NUC config>
client_secret=<from NUC env>
refresh_token=<rotated value>
scope=openid offline_access vehicle_device_data vehicle_charging_cmds
```

Tesla returns a new access token (~8h) **and a new refresh token**. The NUC
must persist the new refresh token immediately, atomically replacing the
old one — Tesla refresh tokens are single-use.

### Re-authorization

You'll need to re-run the OAuth flow if:

- The refresh-token chain breaks (the NUC failed to persist a rotated token).
- The NUC is offline for more than 3 months — refresh tokens expire after
  3 months unused.
- You revoke the app from your Tesla account.

To re-auth: re-enable the Netlify site, repeat the flow, replace the
NUC's stored refresh token, pause the site again.

## Vehicle commands (out of scope here)

`set_charging_amps` requires command signing on 2021+ vehicles. The NUC
runs the Tesla HTTP Proxy locally with the private key from setup step 2
and sends signed commands through it. Lives in the home app repo.

## Local dev

```sh
npm install
cp .env.example .env.local   # only TESLA_CLIENT_ID and TESLA_REDIRECT_URI
npm run dev
```

## Security notes

- The website holds **no secrets**. Compromising Netlify yields nothing
  useful — `client_id` and `redirect_uri` are public values.
- The auth code displayed on `/redirect` is useless without `client_secret`,
  which is on the NUC. An attacker who somehow lands on that URL with their
  own Tesla session sees a code that nothing they have can exchange.
- Strict CSP on `/redirect` (nonce-gated inline script only).
- HSTS, `X-Robots-Tag: noindex`, `Cache-Control: no-store` on the auth-code
  page.
- OAuth `state` cookie is HttpOnly, SameSite=Lax, 10-min TTL, constant-time
  comparison on validation — prevents CSRF on the redirect.
- The trust boundary is now the **NUC**: keep it patched, off the public
  internet, and store `TESLA_CLIENT_SECRET` and the rotating refresh token
  in mode-600 files owned by the service user.

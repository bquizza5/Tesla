# Tesla Solar Broker

Tiny Next.js site whose only job is to run the Tesla Fleet API OAuth flow
and hand the resulting credentials to a home solar controller (NUC) once.

After the flow, the NUC holds `client_id`, `client_secret`, and the rotating
refresh token, and refreshes Tesla access tokens itself. **This site can be
paused on Netlify** between authorizations — bring it back up only when you
need to re-authorize.

## Architecture

```
Browser ──► /api/auth/login ──► auth.tesla.com ──► /redirect
                                                         │
                                            renders credentials.json
                                                         │
                                          Copy / Download → NUC
                                                         │
        NUC ──refresh_token──► fleet-auth.prd.vn.cloud.tesla.com/token
        NUC ◄─── new access_token + new refresh_token ───
```

The site itself stores nothing.

## One-time setup

### 1. On developer.tesla.com

- App registered. Note `client_id` and `client_secret`.
- **Allowed Origin**: your Netlify domain (e.g. `https://yourapp.netlify.app`).
- **Allowed Redirect URI**: `https://yourapp.netlify.app/redirect`.

### 2. Public key

Generate the partner key pair (the **private** key stays on the NUC for
vehicle command signing; the **public** key is hosted here):

```sh
openssl ecparam -name prime256v1 -genkey -noout -out tesla-private.pem
openssl ec -in tesla-private.pem -pubout -out com.tesla.3p.public-key.pem
```

Drop `com.tesla.3p.public-key.pem` into `public/.well-known/appspecific/`
and commit it. After it deploys, register the partner account once via
`POST /api/1/partner_accounts`. See Tesla's partner-endpoints docs.

> Note: Tesla validates command signatures against the *registered* public
> key, not by re-fetching the URL on every command. But the URL must be
> reachable at registration time, so don't pause the site until you've
> registered the partner account.

### 3. Netlify env vars

In **Site settings → Environment variables**:

| Var | Value |
|---|---|
| `TESLA_CLIENT_ID` | from developer.tesla.com |
| `TESLA_CLIENT_SECRET` | from developer.tesla.com |
| `TESLA_REDIRECT_URI` | `https://yourapp.netlify.app/redirect` |
| `TESLA_AUDIENCE` | `https://fleet-api.prd.na.vn.cloud.tesla.com` (NA) |
| `ALLOWED_TESLA_EMAILS` | your Tesla account email |

### 4. Netlify build settings

- **Base directory**: empty (root). Previously `portfolio/` — clear it.
- **Build command**: `npm run build`
- **Publish directory**: `.next`
- The `@netlify/plugin-nextjs` plugin is wired up in `netlify.toml`.

## Usage

### Initial authorization

1. Open `https://yourapp.netlify.app/` and click **Authorize with Tesla**.
2. Sign in with the Tesla account that owns the vehicle.
3. The success page shows a one-time JSON bundle:

   ```json
   {
     "client_id": "...",
     "client_secret": "...",
     "refresh_token": "...",
     "audience": "https://fleet-api.prd.na.vn.cloud.tesla.com",
     "scope": "openid offline_access vehicle_device_data vehicle_charging_cmds",
     "token_endpoint": "https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token",
     "issued_at": 1714000000,
     "email": "..."
   }
   ```

4. Click **Download credentials.json** (or **Copy JSON**) and move it onto
   the NUC at e.g. `/etc/tesla-broker/credentials.json` mode 600.
5. **Pause the Netlify site.** It's no longer needed.

### Pausing the site on Netlify

Site settings → Build & deploy → Build settings → **Stop builds** *and*
Site settings → General → Site management → **Disable site**. Re-enable
when you need to re-authorize.

### NUC refresh flow (out of scope here)

The home app reads `credentials.json` and POSTs to `token_endpoint` with:

```
grant_type=refresh_token
client_id=<from credentials>
client_secret=<from credentials>
refresh_token=<from credentials>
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

To re-auth: re-enable the Netlify site, repeat the flow, replace
`credentials.json` on the NUC, pause the site again.

## Vehicle commands (out of scope here)

`set_charging_amps` requires command signing on 2021+ vehicles. The NUC
runs the Tesla HTTP Proxy locally with the private key from setup step 2
and sends signed commands through it. Lives in the home app repo.

## Local dev

```sh
npm install
cp .env.example .env.local   # fill in values; redirect URI must match Tesla
npm run dev
```

## Security notes

- Site is stateless — no tokens at rest, no server-side credential storage.
- After the OAuth flow completes, `client_secret` and `refresh_token` exist
  only on the NUC and in your browser's tab (until you close it).
- Strict CSP on the success page; nonce-gated inline script for copy/download.
- HSTS, `noindex`/`X-Robots-Tag`, and `Cache-Control: no-store` on the
  credentials page.
- OAuth `state` cookie is HttpOnly, SameSite=Lax, scoped to `/api/auth`,
  10-min TTL, constant-time comparison on validation.
- Email allowlist on the callback prevents anyone else who hits the URL
  from claiming credentials with their own Tesla account.
- Threat note: someone who compromises your Netlify dashboard can read
  `client_secret` from env vars and bind a new refresh token to a Tesla
  account they control. Use a strong unique password + 2FA on Netlify.

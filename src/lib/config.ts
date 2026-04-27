function required(name: string): string {
  const v = process.env[name];
  if (!v || v.trim() === "") {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v;
}

export const config = {
  get clientId() {
    return required("TESLA_CLIENT_ID");
  },
  get redirectUri() {
    return required("TESLA_REDIRECT_URI");
  },
} as const;

export const TESLA_AUTH_BASE = "https://auth.tesla.com/oauth2/v3";
export const TESLA_FLEET_AUTH_BASE = "https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3";

export const SCOPES = [
  "openid",
  "offline_access",
  "vehicle_device_data",
  "vehicle_charging_cmds",
] as const;

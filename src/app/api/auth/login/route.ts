import { NextResponse } from "next/server";
import { randomToken } from "@/lib/crypto";
import { buildAuthorizeUrl } from "@/lib/tesla";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "tsb_state";
const STATE_TTL_SECONDS = 600;

export async function GET() {
  const state = randomToken(32);
  const url = buildAuthorizeUrl(state);

  const res = NextResponse.redirect(url, { status: 302 });
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: STATE_TTL_SECONDS,
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

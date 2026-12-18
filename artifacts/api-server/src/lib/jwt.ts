import jwt from "jsonwebtoken";
import type { CookieOptions } from "express";

const JWT_SECRET =
  process.env.JWT_SECRET ?? "chemaxis-jwt-dev-secret-change-in-prod";

const JWT_EXPIRY = "7d";

export const COOKIE_NAME = "auth_token";

export const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/",
};

export const CLEAR_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  path: "/",
};

export interface JWTPayload {
  userId: string;
  name: string;
  email: string;
}

export function signToken(payload: JWTPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

export function verifyToken(token: string): JWTPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JWTPayload;
  } catch {
    return null;
  }
}

// Google sign-in runs across two hosts: it starts and finishes on the frontend's
// domain (through its /api proxy, so the session cookie is first-party there; many
// browsers block third-party cookies) while Google calls back to the API's own host.
// `state` carries where to return to; the handoff token carries the signed-in user
// from the callback to the finish step. Both are bound to a nonce kept in a cookie on
// the domain that started the flow.
const STATE_AUDIENCE = "chemaxis-google-state";
const HANDOFF_AUDIENCE = "chemaxis-google-handoff";

export interface OAuthState { nonce: string; returnTo: string }

export function signOAuthState(state: OAuthState): string {
  return jwt.sign(state, JWT_SECRET, { expiresIn: "10m", audience: STATE_AUDIENCE });
}

export function verifyOAuthState(token: string): OAuthState | null {
  try {
    const { nonce, returnTo } = jwt.verify(token, JWT_SECRET, { audience: STATE_AUDIENCE }) as OAuthState;
    return typeof nonce === "string" && typeof returnTo === "string" ? { nonce, returnTo } : null;
  } catch {
    return null;
  }
}

export function signHandoffToken(payload: JWTPayload, nonce: string): string {
  const { userId, name, email } = payload;
  return jwt.sign({ userId, name, email, nonce }, JWT_SECRET, { expiresIn: "2m", audience: HANDOFF_AUDIENCE });
}

export function verifyHandoffToken(token: string): (JWTPayload & { nonce: string }) | null {
  try {
    const { userId, name, email, nonce } = jwt.verify(token, JWT_SECRET, { audience: HANDOFF_AUDIENCE }) as JWTPayload & { nonce: string };
    return { userId, name, email, nonce };
  } catch {
    return null;
  }
}

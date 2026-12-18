import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { User } from "@workspace/db";
import { signToken, signHandoffToken, verifyHandoffToken, signOAuthState, verifyOAuthState, COOKIE_NAME, COOKIE_OPTIONS, CLEAR_COOKIE_OPTIONS } from "../lib/jwt.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const BLOCKED_DOMAINS = new Set(["test.com","example.com","fake.com","noreply.com","mailinator.com","tempmail.com","guerrillamail.com","throwaway.email","yopmail.com","trashmail.com"]);

function validateEmail(email: string): string | null {
  if (!EMAIL_REGEX.test(email)) return "Please enter a valid email address";
  const domain = email.split("@")[1]?.toLowerCase();
  if (domain && BLOCKED_DOMAINS.has(domain)) return "Please use a real email address";
  return null;
}

router.post("/auth/register", async (req, res) => {
  const { name, email, password, company } = req.body;
  if (!name || !email || !password) {
    res.status(400).json({ error: "Name, email, and password are required" });
    return;
  }
  const emailErr = validateEmail(email);
  if (emailErr) { res.status(400).json({ error: emailErr }); return; }
  if (password.length < 8) { res.status(400).json({ error: "Password must be at least 8 characters" }); return; }
  try {
    const existing = await User.findOne({ email });
    if (existing) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash, company });
    const token = signToken({ userId: user._id.toString(), name: user.name, email: user.email });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);
    res.json({ id: user._id.toString(), name: user.name, email: user.email, company: user.company });
  } catch (err) {
    req.log.error({ err }, "Register error");
    res.status(500).json({ error: "Registration failed" });
  }
});

router.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }
  try {
    const user = await User.findOne({ email });
    if (!user || !user.get("passwordHash")) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const valid = await bcrypt.compare(password, user.get("passwordHash") as string);
    if (!valid) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const token = signToken({ userId: user._id.toString(), name: user.get("name"), email: user.get("email") });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);
    res.json({ id: user._id.toString(), name: user.get("name"), email: user.get("email"), company: user.get("company") });
  } catch (err) {
    req.log.error({ err }, "Login error");
    res.status(500).json({ error: "Login failed" });
  }
});

router.post("/auth/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, CLEAR_COOKIE_OPTIONS);
  res.json({ ok: true });
});

router.get("/auth/me", requireAuth, (req, res) => {
  const u = req.jwtUser!;
  res.json({ id: u.userId, name: u.name, email: u.email });
});

function getGoogleCallbackUrl(req: import("express").Request): string {
  if (process.env.GOOGLE_CALLBACK_URL) return process.env.GOOGLE_CALLBACK_URL;
  const replitDomain = process.env.REPLIT_DOMAINS?.split(",")[0];
  if (replitDomain) return `https://${replitDomain}/api/auth/google/callback`;
  const host = req.get("host") ?? "localhost:80";
  return `${req.protocol}://${host}/api/auth/google/callback`;
}

// The frontend and API can live on different domains (Vercel + Render), so every
// redirect at the end of the Google flow must go back to the frontend's origin, not
// to a relative path on the API host.
function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}

function configuredFrontendOrigins(): string[] {
  const list = [process.env.FRONTEND_URL, ...(process.env.ALLOWED_ORIGINS?.split(",") ?? [])];
  return list.map((o) => originOf(o?.trim())).filter((o): o is string => !!o);
}

// Pick where to send the user back to: the page that started sign-in when it is a known
// frontend (or, with nothing configured, any frontend that started the flow), otherwise
// FRONTEND_URL / the first allowed origin. Falls back to "" (same origin as the API).
function resolveFrontendOrigin(req: import("express").Request): string {
  const configured = configuredFrontendOrigins();
  const referer = originOf(req.get("referer"));
  const apiOrigin = `${req.protocol}://${req.get("host")}`;
  if (referer && referer !== apiOrigin) {
    if (configured.length === 0 || configured.includes(referer)) return referer;
  }
  return configured[0] ?? "";
}

const OAUTH_NONCE_COOKIE = "g_oauth_nonce";
const OAUTH_NONCE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/auth/google", maxAge: 10 * 60 * 1000 };

function takeNonceCookie(req: import("express").Request, res: import("express").Response): string | null {
  const nonce = req.cookies?.[OAUTH_NONCE_COOKIE];
  res.clearCookie(OAUTH_NONCE_COOKIE, { ...OAUTH_NONCE_OPTIONS, maxAge: undefined });
  return typeof nonce === "string" && nonce ? nonce : null;
}

router.get("/auth/google", (req, res) => {
  const frontend = resolveFrontendOrigin(req);
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) { res.redirect(`${frontend}/login?error=google_not_configured`); return; }
  const callbackUrl = getGoogleCallbackUrl(req);
  const nonce = randomBytes(16).toString("hex");
  res.cookie(OAUTH_NONCE_COOKIE, nonce, OAUTH_NONCE_OPTIONS);
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: callbackUrl,
    response_type: "code", scope: "openid email profile",
    access_type: "online", prompt: "select_account",
    state: signOAuthState({ nonce, returnTo: frontend }),
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

router.get("/auth/google/callback", async (req, res) => {
  const { code, error, state } = req.query as Record<string, string | undefined>;
  const saved = state ? verifyOAuthState(state) : null;
  const frontend = saved?.returnTo ?? resolveFrontendOrigin(req);
  const fail = (reason: string) => res.redirect(`${frontend}/login?error=${reason}`);

  if (error || !code) { fail("google_cancelled"); return; }
  if (!saved) {
    req.log.warn("Google OAuth state invalid or expired");
    fail("google_failed");
    return;
  }
  // When the flow started on this same host, check the nonce here; otherwise the
  // finish step on the frontend's domain checks it.
  if (!saved.returnTo) {
    const nonce = takeNonceCookie(req, res);
    if (nonce !== saved.nonce) { req.log.warn("Google OAuth nonce mismatch"); fail("google_failed"); return; }
  }
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) { fail("google_not_configured"); return; }
  try {
    const callbackUrl = getGoogleCallbackUrl(req);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: callbackUrl, grant_type: "authorization_code" }),
    });
    const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string; error_description?: string };
    if (!tokenData.access_token) {
      req.log.warn({ error: tokenData.error, description: tokenData.error_description }, "Google token exchange failed");
      fail("google_failed");
      return;
    }
    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const gUser = (await userInfoRes.json()) as { id: string; email: string; name: string; picture?: string };
    if (!gUser.email || !gUser.id) { fail("google_failed"); return; }
    let user = await User.findOne({ $or: [{ googleId: gUser.id }, { email: gUser.email }] });
    if (user) {
      if (!user.get("googleId")) {
        await User.findByIdAndUpdate(user._id, { googleId: gUser.id, avatarUrl: gUser.picture ?? null });
      }
    } else {
      user = await User.create({ name: gUser.name, email: gUser.email, googleId: gUser.id, avatarUrl: gUser.picture ?? null });
    }
    const payload = { userId: user._id.toString(), name: user.get("name") as string, email: user.get("email") as string };
    if (saved.returnTo) {
      // Finish on the frontend's domain (its /api proxy) so the session cookie is first-party there.
      res.redirect(`${saved.returnTo}/api/auth/google/finish?token=${encodeURIComponent(signHandoffToken(payload, saved.nonce))}`);
    } else {
      res.cookie(COOKIE_NAME, signToken(payload), COOKIE_OPTIONS);
      res.redirect("/dashboard");
    }
  } catch (err) {
    req.log.error({ err }, "Google OAuth callback error");
    fail("google_failed");
  }
});

router.get("/auth/google/finish", (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const handoff = token ? verifyHandoffToken(token) : null;
  const nonce = takeNonceCookie(req, res);
  if (!handoff || !nonce || handoff.nonce !== nonce) {
    req.log.warn("Google OAuth finish rejected");
    res.redirect("/login?error=google_failed");
    return;
  }
  const { userId, name, email } = handoff;
  res.cookie(COOKIE_NAME, signToken({ userId, name, email }), COOKIE_OPTIONS);
  res.redirect("/dashboard");
});

export default router;

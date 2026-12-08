import { timingSafeEqual } from "node:crypto";

// NEON Design — the studio's AI design department (a desktop program on the
// office PCs, with its own hub; Desktop\Projects\neon-design). The hub reads a
// client's style brief before designing and, when a project is finished,
// opens its page here as a DRAFT and uploads the renders and drawings.
//
// One shared secret, DESIGN_DEPT_KEY, sent as a bearer token. Without it set
// the routes stay shut rather than open — the same choice as CRON_SECRET.

export function designDeptAuthorised(request: Request) {
  const secret = process.env.DESIGN_DEPT_KEY;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const sent = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(sent);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The token in a brief link, or the token itself. */
export function briefTokenOf(value: unknown) {
  const text = typeof value === "string" ? value : "";
  const match = text.match(/\/brief\/([A-Za-z0-9_-]+)/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{8,}$/.test(text) ? text : null;
}

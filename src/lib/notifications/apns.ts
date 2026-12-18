import crypto from "crypto";
import http2 from "http2";
import type { PushPayload } from "@/lib/notifications/types";

// The second push transport, beside web push.
//
// Built on Node's own http2 and crypto rather than an APNs library, on purpose:
// the platform is deployed by rebuilding a container on a PC in the studio, and
// every dependency added here is one more thing that has to install correctly
// on a machine nobody is watching. APNs is one signed JWT and one HTTP/2 POST.
//
// Shaped to mirror push.ts exactly — `isApnsConfigured`, `sendApns`, and a pure
// `deviceOutcome` that decides what a result means for the row — so the engine
// can treat the two transports the same way and neither becomes the special one.

const PRODUCTION_HOST = "https://api.push.apple.com";
const SANDBOX_HOST = "https://api.sandbox.push.apple.com";

// Apple refuses a token older than an hour and refuses being handed a fresh one
// too often, so it is regenerated well inside both bounds.
const TOKEN_TTL_MS = 45 * 60 * 1000;

export type ApnsTarget = {
  token: string;
  bundleId: string;
  sandbox: boolean;
};

export type ApnsResult =
  | { ok: true; statusCode: number }
  | { ok: false; statusCode: number | null; error: string; gone: boolean };

type ApnsConfig = { keyId: string; teamId: string; privateKey: string };

function config(): ApnsConfig | null {
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;
  // The .p8 file's contents. Newlines survive an environment variable badly, so
  // a literal "\n" is accepted and turned back into one.
  const privateKey = process.env.APNS_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!keyId || !teamId || !privateKey) return null;
  return { keyId, teamId, privateKey };
}

/**
 * Whether APNs can send at all. False means nobody has set the three variables,
 * which is an ordinary state — the studio ran for months on web push alone —
 * and the engine simply skips this transport. It is never an error.
 */
export function isApnsConfigured(): boolean {
  return config() !== null;
}

let cachedToken: { value: string; madeAt: number } | null = null;

function authorizationToken(settings: ApnsConfig): string {
  if (cachedToken && Date.now() - cachedToken.madeAt < TOKEN_TTL_MS) {
    return cachedToken.value;
  }

  const header = { alg: "ES256", kid: settings.keyId };
  const claims = { iss: settings.teamId, iat: Math.floor(Date.now() / 1000) };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;

  // `ieee-p1363` is the raw r||s pair a JWT expects. Node's default for ECDSA is
  // DER, which Apple rejects with a 403 that reads like a wrong key — an hour
  // lost to looking at the key file rather than at the encoding.
  const signature = crypto.sign("sha256", Buffer.from(signingInput), {
    key: settings.privateKey,
    dsaEncoding: "ieee-p1363",
  });

  const value = `${signingInput}.${signature.toString("base64url")}`;
  cachedToken = { value, madeAt: Date.now() };
  return value;
}

function base64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

// One HTTP/2 session per gateway, kept open. Apple asks callers to reuse a
// connection rather than reconnect per notification, and a studio sending a few
// hundred a day would otherwise pay a TLS handshake for each one.
const sessions = new Map<string, http2.ClientHttp2Session>();

function sessionFor(host: string): http2.ClientHttp2Session {
  const existing = sessions.get(host);
  if (existing && !existing.closed && !existing.destroyed) return existing;

  const session = http2.connect(host);
  // A dead session must not be handed out again. Anything that ends it drops it
  // from the map, so the next send reconnects instead of writing into a socket
  // that is already gone — which would fail silently, the one failure mode that
  // matters most here.
  const forget = () => {
    if (sessions.get(host) === session) sessions.delete(host);
  };
  session.on("close", forget);
  session.on("error", forget);
  session.on("goaway", forget);

  sessions.set(host, session);
  return session;
}

export async function sendApns(target: ApnsTarget, payload: PushPayload): Promise<ApnsResult> {
  const settings = config();
  if (!settings) {
    return { ok: false, statusCode: null, error: "APNs is not configured", gone: false };
  }

  const host = target.sandbox ? SANDBOX_HOST : PRODUCTION_HOST;

  const body = JSON.stringify({
    aps: {
      alert: { title: payload.title, body: payload.body },
      // A kind with a sound of its own names the file; an iPhone that does not
      // have it plays its ordinary sound, so this is safe before the app does.
      sound: payload.sound ?? "default",
      "thread-id": payload.tag,
      ...(payload.badge !== undefined ? { badge: payload.badge } : {}),
    },
    // Everything the app needs to act on a tap, alongside the visible alert.
    url: payload.url,
    notificationId: payload.notificationId,
  });

  try {
    return await request(host, target, settings, body, {
      "apns-topic": target.bundleId,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 60 * 60 * 12),
      // Collapses an older notification of the same kind on the device rather
      // than stacking duplicates — web push does the same through `tag`. Apple
      // refuses the whole request if this exceeds 64 bytes, so it is cut rather
      // than allowed to fail the send over a long type name.
      "apns-collapse-id": payload.tag.slice(0, 64),
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      error: error instanceof Error ? error.message : String(error),
      gone: false,
    };
  }
}

/**
 * A call ringing a phone: a PushKit (VoIP) push, which wakes the app even when
 * it is closed so it can hand the call to CallKit — the iPhone's own ringing
 * screen. `data` is read by the app as it is; there is no alert.
 *
 * It expires with the ring: a phone that was off for a minute must not wake
 * up to ring for a call that is long over.
 */
export async function sendVoip(
  target: ApnsTarget,
  data: Record<string, unknown>,
  ringSeconds: number
): Promise<ApnsResult> {
  const settings = config();
  if (!settings) {
    return { ok: false, statusCode: null, error: "APNs is not configured", gone: false };
  }

  const host = target.sandbox ? SANDBOX_HOST : PRODUCTION_HOST;
  try {
    return await request(host, target, settings, JSON.stringify(data), {
      "apns-topic": `${target.bundleId}.voip`,
      "apns-push-type": "voip",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + ringSeconds),
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      error: error instanceof Error ? error.message : String(error),
      gone: false,
    };
  }
}

/**
 * A Push to Talk push (Apple's PushToTalk framework): wakes the phone's
 * walkie-talkie channel, and the system opens the audio for the app to play
 * what was said — locked, in another app, or with the app closed. Only a phone
 * whose owner joined the channel has such a token (lib/walkie.ts).
 *
 * Apple's terms: the push type is `pushtotalk`, the topic the bundle id with
 * `.voip-ptt`, priority 10, and it expires at once — a walkie-talkie heard ten
 * minutes late is not a walkie-talkie. "TopicDisallowed" in the answer means
 * the APNs key does not cover that topic.
 */
export async function sendPushToTalk(target: ApnsTarget, data: Record<string, unknown>): Promise<ApnsResult> {
  const settings = config();
  if (!settings) {
    return { ok: false, statusCode: null, error: "APNs is not configured", gone: false };
  }

  const host = target.sandbox ? SANDBOX_HOST : PRODUCTION_HOST;
  try {
    return await request(host, target, settings, JSON.stringify({ aps: {}, ...data }), {
      "apns-topic": `${target.bundleId}.voip-ptt`,
      "apns-push-type": "pushtotalk",
      "apns-priority": "10",
      "apns-expiration": "0",
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      error: error instanceof Error ? error.message : String(error),
      gone: false,
    };
  }
}

/**
 * A silent push: no banner and no sound. It wakes the app in the background
 * for a few seconds so it can do something without being opened — asking the
 * phone for a fresh position, for the manager's map (lib/staff-location.ts).
 * `data` sits beside `aps` and is the app's to read.
 *
 * Apple's terms for these: the push type is `background`, the priority 5 —
 * what Apple asks of a push with nothing to show — and the topic is the app's
 * own bundle id, the same token and topic as an alert, never the VoIP ones.
 * Apple also rations them per phone and may hold or drop one without saying
 * so, so nothing may depend on a particular one arriving: the caller asks
 * again later.
 *
 * It expires quickly. A phone that was off for an hour must not wake up to
 * answer a question asked an hour ago, perhaps after the working day is over.
 */
export async function sendBackground(
  target: ApnsTarget,
  data: Record<string, unknown>,
  expiresInSeconds = 600
): Promise<ApnsResult> {
  const settings = config();
  if (!settings) {
    return { ok: false, statusCode: null, error: "APNs is not configured", gone: false };
  }

  const host = target.sandbox ? SANDBOX_HOST : PRODUCTION_HOST;
  try {
    return await request(host, target, settings, JSON.stringify(backgroundBody(data)), {
      "apns-topic": target.bundleId,
      "apns-push-type": "background",
      "apns-priority": "5",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + expiresInSeconds),
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      error: error instanceof Error ? error.message : String(error),
      gone: false,
    };
  }
}

/** A silent push's body: `content-available` and nothing to show, with the app's own keys beside it. */
export function backgroundBody(data: Record<string, unknown>): Record<string, unknown> {
  return { aps: { "content-available": 1 }, ...data };
}

function request(
  host: string,
  target: ApnsTarget,
  settings: ApnsConfig,
  body: string,
  headers: Record<string, string>
): Promise<ApnsResult> {
  return new Promise((resolve) => {
    const stream = sessionFor(host).request({
      ":method": "POST",
      ":path": `/3/device/${target.token}`,
      authorization: `bearer ${authorizationToken(settings)}`,
      ...headers,
      "content-type": "application/json",
      "content-length": Buffer.byteLength(body),
    });

    let statusCode: number | null = null;
    let answer = "";

    // Never let one unanswered device hold up everybody else's notification.
    stream.setTimeout(10_000, () => {
      stream.close();
      resolve({ ok: false, statusCode: null, error: "APNs timed out", gone: false });
    });

    stream.on("response", (headers) => {
      statusCode = Number(headers[":status"]) || null;
    });
    stream.on("data", (chunk) => {
      answer += chunk;
    });
    stream.on("error", (error) => {
      resolve({ ok: false, statusCode, error: error.message, gone: false });
    });
    stream.on("end", () => {
      if (statusCode === 200) {
        resolve({ ok: true, statusCode });
        return;
      }

      const reason = readReason(answer);
      resolve({
        ok: false,
        statusCode,
        error: reason ?? `HTTP ${statusCode ?? "?"}`,
        gone: isGone(statusCode, reason),
      });
    });

    stream.end(body);
  });
}

function readReason(answer: string): string | null {
  try {
    const parsed = JSON.parse(answer) as { reason?: string };
    return typeof parsed.reason === "string" ? parsed.reason : null;
  } catch {
    return null;
  }
}

/**
 * Whether Apple is saying this device will never receive again, as opposed to
 * something that may work on the next try.
 *
 * The distinction is the whole point: retiring a token that was only
 * temporarily unreachable silently stops somebody's notifications for good,
 * and retrying one Apple has disowned wastes every send forever.
 *
 * `BadDeviceToken` deserves its name read carefully — it is also what a
 * production gateway answers for a sandbox token, which is why which gateway to
 * use is recorded on the row rather than configured globally.
 */
export function isGone(statusCode: number | null, reason: string | null): boolean {
  if (statusCode === 410) return true;
  if (statusCode !== 400) return false;
  return reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic";
}

/**
 * What a send result means for the device row. Pure, so the retirement policy
 * is testable without touching Apple — the same shape, and the same reasoning,
 * as `subscriptionOutcome` in push.ts.
 */
export function deviceOutcome(
  result: ApnsResult,
  failureCount: number,
  maxFailures = 10
): { active: boolean; failureCount: number; status: "SENT" | "FAILED" | "EXPIRED" } {
  if (result.ok) return { active: true, failureCount: 0, status: "SENT" };

  if (result.gone) return { active: false, failureCount, status: "EXPIRED" };

  const next = failureCount + 1;
  return { active: next < maxFailures, failureCount: next, status: "FAILED" };
}

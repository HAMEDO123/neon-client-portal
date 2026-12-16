// "Share the proposal secured" — one switch on a project's client link, asked
// for on 2026-12-15 so that a proposal can be read by the client and not
// carried off: no downloads, no share button, no print, and the client's own
// name across every screen.
//
// What it is honest about: a browser cannot refuse a screenshot, and neither
// can anything stop a second phone pointed at the screen. So the protection is
// in two halves. The page takes away every ordinary way of keeping a copy, and
// whatever copy is still made carries the name and phone of the person it was
// shared with, which is what makes passing it on a thing they answer for.
//
// Nothing here touches the database, so the rules can be tested on their own.

export type ClientVisibility = {
  showPricing: boolean;
  showDetailedPricing: boolean;
  showBoqQuantities: boolean;
  showBoqPrices: boolean;
  allowDownloads: boolean;
  watermarkEnabled: boolean;
  secureShare: boolean;
};

/// The settings form, read into what is saved. Secured is not a seventh
/// independent tick: it decides two of the others. Saving it that way means
/// every download route, the handover package and the WhatsApp send — all of
/// which already ask `allowDownloads` — refuse without knowing this exists.
export function visibilityFromForm(on: (name: string) => boolean): ClientVisibility {
  const secureShare = on("secureShare");
  return {
    showPricing: on("showPricing"),
    showDetailedPricing: on("showDetailedPricing"),
    showBoqQuantities: on("showBoqQuantities"),
    showBoqPrices: on("showBoqPrices"),
    allowDownloads: secureShare ? false : on("allowDownloads"),
    watermarkEnabled: secureShare ? true : on("watermarkEnabled"),
    secureShare,
  };
}

/// What the client's page may offer. The row is trusted for everything except
/// the one combination the form never saves, in case something else wrote it.
export function clientAccess(project: { allowDownloads: boolean; watermarkEnabled: boolean; secureShare: boolean }) {
  return {
    secured: project.secureShare,
    allowDownloads: project.allowDownloads && !project.secureShare,
    watermark: project.watermarkEnabled || project.secureShare,
  };
}

/// The line written across a secured page: who it was shared with and when
/// they had it open. Amman's date, since that is where the studio reads it.
export function secureLabel(project: { clientName: string; clientPhone: string | null }, now: Date): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(now);
  const parts = [project.clientName.trim(), (project.clientPhone ?? "").trim(), day, "NEON · CONFIDENTIAL"];
  return parts.filter(Boolean).join("  ·  ");
}

const xml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/// One tile of the page-wide watermark, as a CSS background. Drawn twice, dark
/// and light, a pixel apart: one of the two shows on any picture behind it.
export function watermarkTile(label: string): string {
  // The tile has to hold the whole slanted line, or its ends are cut off at
  // the tile's edge: sized from the line's length and the slant.
  const slant = 14;
  const rad = (slant * Math.PI) / 180;
  const length = label.length * 10.5;
  const width = Math.round(length * Math.cos(rad)) + 90;
  const height = Math.round(length * Math.sin(rad)) + 80;
  const text = xml(label);
  const line = (fill: string, dy: number) =>
    `<text x="${width / 2}" y="${height / 2 + dy}" text-anchor="middle" dominant-baseline="middle" font-family="-apple-system,Segoe UI,Arial,sans-serif" font-size="15" font-weight="600" letter-spacing="1" fill="${fill}">${text}</text>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<g transform="rotate(-${slant} ${width / 2} ${height / 2})">${line("rgba(0,0,0,0.20)", 1)}${line("rgba(255,255,255,0.26)", 0)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/// What a secured page can notice the client trying. Each is written to the
/// project's activity, so the manager sees it beside the views.
export const SECURE_ATTEMPTS = {
  print: "Tried to print the page",
  save: "Tried to save the page",
  capture: "Pressed the screenshot key",
  devtools: "Tried to open the page source",
  // From the client's iPhone app, where a secured proposal is drawn on a
  // surface captures leave out: the picture taken is blank, and this says it
  // was tried.
  screenshot: "Tried a screenshot in the app (blocked)",
  recording: "Started recording or mirroring the screen in the app (blocked)",
} as const;

export type SecureAttempt = keyof typeof SECURE_ATTEMPTS;

export function isSecureAttempt(kind: string): kind is SecureAttempt {
  return Object.prototype.hasOwnProperty.call(SECURE_ATTEMPTS, kind);
}

/// A PDF shown inside the page, with the browser's own save and print bar
/// asked away. Chromium honours it; where it is ignored the watermark still
/// lies over the frame.
export function securedPdfUrl(url: string): string {
  return url.includes("#") ? url : `${url}#toolbar=0&navpanes=0`;
}

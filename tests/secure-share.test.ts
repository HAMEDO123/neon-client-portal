import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SECURE_ATTEMPTS,
  clientAccess,
  isSecureAttempt,
  secureLabel,
  securedPdfUrl,
  visibilityFromForm,
  watermarkTile,
} from "../src/lib/secure-share";

// "Share the proposal secured": a client reads the work on the link and takes
// none of it away. What has to stay true is below.

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");
const ticked = (...names: string[]) => (name: string) => names.includes(name);

describe("saving a project as secured", () => {
  // Every download route, the handover package and the WhatsApp send ask
  // `allowDownloads` and nothing else. Secured has to be saved as that.
  it("turns downloads off and the watermark on, whatever else was ticked", () => {
    const saved = visibilityFromForm(ticked("secureShare", "allowDownloads", "showPricing"));
    assert.equal(saved.secureShare, true);
    assert.equal(saved.allowDownloads, false);
    assert.equal(saved.watermarkEnabled, true);
    assert.equal(saved.showPricing, true);
  });

  it("leaves the other ticks alone when it is off", () => {
    const saved = visibilityFromForm(ticked("allowDownloads"));
    assert.deepEqual(saved, {
      showPricing: false,
      showDetailedPricing: false,
      showBoqQuantities: false,
      showBoqPrices: false,
      allowDownloads: true,
      watermarkEnabled: false,
      secureShare: false,
    });
  });

  it("is what the settings action saves", () => {
    const action = read("src", "lib", "actions", "project-actions.ts");
    assert.match(action, /data: visibilityFromForm\(/);
  });

  it("is a tick on both the manager's and the team's settings", () => {
    for (const side of ["admin/(dashboard)", "employee/(portal)"]) {
      assert.match(read("src", "app", side, "projects", "[id]", "page.tsx"), /name="secureShare"/);
    }
  });
});

describe("a secured client page", () => {
  it("offers no downloads even if the row says otherwise", () => {
    const access = clientAccess({ allowDownloads: true, watermarkEnabled: false, secureShare: true });
    assert.deepEqual(access, { secured: true, allowDownloads: false, watermark: true });
  });

  it("is the ordinary page when the project is not secured", () => {
    const access = clientAccess({ allowDownloads: true, watermarkEnabled: false, secureShare: false });
    assert.deepEqual(access, { secured: false, allowDownloads: true, watermark: false });
  });

  // The page reads the project's own columns nowhere else, or a section added
  // later would hand out a download on a secured link.
  it("hands its sections the answer, never the project's columns", () => {
    const page = read("src", "app", "p", "[token]", "page.tsx");
    assert.doesNotMatch(page, /project\.allowDownloads|project\.watermarkEnabled/);
    assert.match(page, /access\.secured \? \(\s*<SecureShield/);
  });

  it("is written across with who it was shared with, and the day", () => {
    const label = secureLabel({ clientName: " Sami Haddad ", clientPhone: "0791234567" }, new Date("2026-12-15T22:30:00Z"));
    // 22:30 UTC is already the 16th in Amman.
    assert.equal(label, "Sami Haddad  ·  0791234567  ·  2026-12-16  ·  NEON · CONFIDENTIAL");
  });

  it("still names the client when there is no phone on file", () => {
    const label = secureLabel({ clientName: "سامي حداد", clientPhone: null }, new Date("2026-12-15T09:00:00Z"));
    assert.equal(label, "سامي حداد  ·  2026-12-15  ·  NEON · CONFIDENTIAL");
  });

  it("draws the name as a background a name cannot break out of", () => {
    const tile = watermarkTile(`A&B <"x">`);
    assert.match(tile, /^url\("data:image\/svg\+xml,/);
    const svg = decodeURIComponent(tile.slice('url("data:image/svg+xml,'.length, -2));
    assert.match(svg, /A&amp;B &lt;&quot;x&quot;&gt;/);
    assert.doesNotMatch(svg, /<"x">/);
  });

  it("opens a PDF without the browser's own save bar", () => {
    assert.equal(securedPdfUrl("https://files/x.pdf"), "https://files/x.pdf#toolbar=0&navpanes=0");
    assert.equal(securedPdfUrl("https://files/x.pdf#page=2"), "https://files/x.pdf#page=2");
  });
});

describe("what a secured page reports", () => {
  it("is one of a fixed few things, since the client's browser names it", () => {
    assert.ok(isSecureAttempt("print"));
    assert.ok(isSecureAttempt("capture"));
    assert.ok(!isSecureAttempt("toString"));
    assert.ok(!isSecureAttempt("anything else"));
    // The two the iPhone app reports (api/client/secure-attempt).
    assert.ok(isSecureAttempt("screenshot"));
    assert.ok(isSecureAttempt("recording"));
    assert.equal(Object.keys(SECURE_ATTEMPTS).length, 6);
  });

  it("is only written for a published, secured project", () => {
    const action = read("src", "lib", "actions", "secure-share-actions.ts");
    assert.match(action, /!project\.secureShare \|\| project\.publishState !== "PUBLISHED"/);
  });
});

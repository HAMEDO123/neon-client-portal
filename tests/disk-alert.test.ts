import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DISK_CRITICAL_BELOW, DISK_LOW_BELOW, diskAlertCopy, diskAlertKey, diskAlertLevel, diskAlertRecipients } from "../src/lib/disk-alert";

// On 2026-11-30 drive C filled and the site stopped. The phone is told first.

const GB = 1024 ** 3;

describe("the PC's disk alert", () => {
  it("turns at 30 GB and 10 GB free", () => {
    assert.equal(DISK_LOW_BELOW, 30 * GB);
    assert.equal(DISK_CRITICAL_BELOW, 10 * GB);
    assert.equal(diskAlertLevel(115 * GB), null);
    assert.equal(diskAlertLevel(30 * GB), null);
    assert.equal(diskAlertLevel(29.9 * GB), "low");
    assert.equal(diskAlertLevel(9.9 * GB), "critical");
    assert.equal(diskAlertLevel(0), "critical");
    assert.equal(diskAlertLevel(Number.NaN), null);
  });

  it("says low once a day and critical every three hours", () => {
    assert.equal(diskAlertKey("low", "2026-12-01", 9), "disk-low:2026-12-01");
    assert.equal(diskAlertKey("low", "2026-12-01", 22), "disk-low:2026-12-01");
    assert.equal(diskAlertKey("critical", "2026-12-01", 9), diskAlertKey("critical", "2026-12-01", 11));
    assert.notEqual(diskAlertKey("critical", "2026-12-01", 11), diskAlertKey("critical", "2026-12-01", 12));
  });

  it("says how much is left of how much", () => {
    const low = diskAlertCopy("low", 25 * GB, 931 * GB);
    assert.match(low.message, /25 GB free of 931 GB/);
    const critical = diskAlertCopy("critical", 4.26 * GB, 931 * GB);
    assert.match(critical.message, /4\.3 GB free/);
    assert.match(critical.title, /almost full/);
  });

  it("goes to the manager and whoever the setting names, once each", () => {
    assert.deepEqual(diskAlertRecipients("hamed", '["salem"]'), ["hamed", "salem"]);
    assert.deepEqual(diskAlertRecipients("hamed", '["salem","hamed",""]'), ["hamed", "salem"]);
    assert.deepEqual(diskAlertRecipients("hamed", "not json"), ["hamed"]);
    assert.deepEqual(diskAlertRecipients(null, '["salem"]'), ["salem"]);
    assert.deepEqual(diskAlertRecipients(null, null), []);
  });

  it("shows on the home screen of whoever it goes to", () => {
    const home = readFileSync("src/app/employee/(portal)/page.tsx", "utf8");
    assert.match(home, /watchesDisk\(employee\.id\)/);
    assert.match(home, /<PcDiskCard /);
  });

  it("runs on the scheduled pass", () => {
    const route = readFileSync("src/app/api/cron/notifications/route.ts", "utf8");
    assert.match(route, /runDiskAlert\(/);
  });
});

"use client";

import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, HardDrive, Loader } from "lucide-react";
import { currentSubscription, enablePush, pushSupported } from "@/lib/push-client";
import { shownError } from "@/lib/refusal";
import { diskAlertLevel } from "@/lib/disk-alert";
import { cn } from "@/lib/utils";

// The PC's disk on the home screen of whoever the disk alert goes to
// (2026-12-01: Salem). The space left on drive C, plus a button that turns on
// the alert in this browser, since the push already goes to the phone. On
// 2026-11-30 the drive filled and the site stopped.

type PushState = "checking" | "on" | "off" | "blocked" | "unsupported";

const GB = 1024 ** 3;
const gb = (bytes: number) => `${(bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0)} GB`;

export function PcDiskCard({ free, total, publicKey }: { free: number; total: number; publicKey: string }) {
  const level = diskAlertLevel(free);
  const used = total > 0 ? Math.min(100, Math.max(0, ((total - free) / total) * 100)) : 0;
  const [push, setPush] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!publicKey || !pushSupported()) return "unsupported" as const;
      if (Notification.permission === "denied") return "blocked" as const;
      return (await currentSubscription()) ? ("on" as const) : ("off" as const);
    })()
      .then(setPush)
      .catch(() => setPush("unsupported"));
  }, [publicKey]);

  async function turnOn() {
    setBusy(true);
    setError(null);
    try {
      await enablePush(publicKey);
      setPush("on");
    } catch (caught) {
      setError(shownError(caught, "Alerts could not be turned on in this browser."));
      if (typeof Notification !== "undefined" && Notification.permission === "denied") setPush("blocked");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="The PC's disk" className="glass rounded-2xl p-4">
      <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
        <HardDrive size={16} strokeWidth={2} />
        The PC&apos;s disk
      </h2>

      <p className="mt-2 flex items-baseline gap-2">
        <span
          className={cn(
            "text-2xl font-semibold tabular-nums",
            level === "critical" ? "text-pink-strong" : level === "low" ? "text-orange-strong" : "text-ink"
          )}
        >
          {gb(free)}
        </span>
        <span className="text-xs text-ink/55">free of {gb(total)} on drive C</span>
      </p>

      <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/10" role="presentation">
        <div
          className={cn("h-full rounded-full", level === "critical" ? "bg-pink-strong" : level === "low" ? "bg-orange-500" : "bg-ink/45")}
          style={{ width: `${used}%` }}
        />
      </div>

      <p className={cn("mt-2 text-xs", level ? "font-medium text-pink-strong" : "text-ink/55")}>
        {level === "critical"
          ? "Almost full. When it fills, the site stops. Free some space now."
          : level === "low"
            ? "Getting full. Free some space before it fills and the site stops."
            : "Fine. You're alerted when it drops under 30 GB."}
      </p>

      <div className="mt-3 border-t border-ink/8 pt-3 text-xs">
        {push === "on" && (
          <p className="inline-flex items-center gap-1.5 text-emerald-700">
            <CheckCircle2 size={14} strokeWidth={2} /> Alerts on this computer are on.
          </p>
        )}
        {push === "off" && (
          <button
            type="button"
            onClick={turnOn}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 font-medium text-paper disabled:opacity-60"
          >
            {busy ? <Loader size={14} className="animate-spin" /> : <BellRing size={14} strokeWidth={2} />}
            Get alerts on this computer
          </button>
        )}
        {push === "blocked" && (
          <p className="text-ink/60">
            Notifications are blocked in this browser. Allow them for this site (the icon left of the address), then reload.
          </p>
        )}
        {push === "unsupported" && <p className="text-ink/55">This browser can&apos;t show alerts. The alert still comes to your phone.</p>}
        {error && <p className="mt-1.5 text-pink-strong">{error}</p>}
      </div>
    </section>
  );
}

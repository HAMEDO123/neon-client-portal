"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/client-i18n";
import { reportSecureAttempt } from "@/lib/actions/secure-share-actions";
import { watermarkTile, type SecureAttempt } from "@/lib/secure-share";

// A secured client link (lib/secure-share.ts). Two things live here: the
// context the rest of the page asks "is this secured?", and the shield itself,
// which is everything a page can do about being copied.

const SecureContext = createContext(false);

export function useSecured(): boolean {
  return useContext(SecureContext);
}

export function SecureProvider({ secured, children }: { secured: boolean; children: React.ReactNode }) {
  return <SecureContext.Provider value={secured}>{children}</SecureContext.Provider>;
}

// Typing into the feedback box must still work; everything else is not for
// selecting, dragging out or long-pressing to save.
const SHIELD_CSS = `
.client-page, .client-page * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.client-page input, .client-page textarea { -webkit-user-select: text; user-select: text; }
.client-page img { -webkit-user-drag: none; }
@media print { body { display: none !important; } }
`;

export function SecureShield({ token, label }: { token: string; label: string }) {
  const { t } = useI18n();
  const [covered, setCovered] = useState(false);
  const tile = useMemo(() => watermarkTile(label), [label]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cover = () => {
      clearTimeout(timer);
      setCovered(true);
    };
    const uncover = (after = 350) => {
      clearTimeout(timer);
      timer = setTimeout(() => setCovered(false), after);
    };
    const report = (kind: SecureAttempt) => {
      reportSecureAttempt(token, kind).catch(() => {});
    };
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");

    const stop = (e: Event) => e.preventDefault();
    const onCopy = (e: Event) => {
      if (!typing(e.target)) e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      // The system's own capture shortcuts (⌘⇧3/4/5, Win+Shift+S) never reach a
      // page as a whole chord, but the two keys they start with do. Dark while
      // both are held: the capture that follows is of a covered page.
      if (e.metaKey && e.shiftKey) cover();
      if (mod && key === "p") {
        e.preventDefault();
        report("print");
      } else if (mod && key === "s") {
        e.preventDefault();
        report("save");
      } else if (
        e.key === "F12" ||
        (mod && key === "u") ||
        (mod && e.shiftKey && ["i", "j", "c"].includes(key)) ||
        (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(key))
      ) {
        e.preventDefault();
        report("devtools");
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        // Too late to stop the capture; the clipboard copy of it can go.
        cover();
        navigator.clipboard?.writeText("").catch(() => {});
        report("capture");
        uncover(1500);
        return;
      }
      if (!(e.metaKey && e.shiftKey) && document.hasFocus()) uncover(1200);
    };
    // A key-up the system swallowed would leave the page dark for good.
    const onPointer = (e: PointerEvent) => {
      if (!(e.metaKey && e.shiftKey) && document.hasFocus() && !document.hidden) uncover(0);
    };

    const onBlur = () => {
      // A PDF opened inside the page takes the focus with it, and that is the
      // client reading, not leaving.
      setTimeout(() => {
        if (document.activeElement instanceof HTMLIFrameElement) return;
        cover();
      }, 0);
    };
    const onFocus = () => uncover();
    const onVisibility = () => (document.hidden ? cover() : uncover());
    const onBeforePrint = () => {
      cover();
      report("print");
    };
    const onAfterPrint = () => uncover();

    document.addEventListener("contextmenu", stop);
    document.addEventListener("dragstart", stop);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("pointermove", onPointer);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("contextmenu", stop);
      document.removeEventListener("dragstart", stop);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [token]);

  return (
    <>
      <style>{SHIELD_CSS}</style>
      {/* Above the lightbox and the document viewer (z-70), so a render opened
          full screen and a PDF in its frame are under the name too. */}
      <div
        aria-hidden
        data-secure-watermark
        className="pointer-events-none fixed inset-0 z-[90]"
        style={{ backgroundImage: tile, backgroundRepeat: "repeat" }}
      />
      {covered && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-black px-8 text-center">
          <ShieldCheck size={28} className="text-white/70" />
          <p className="text-base font-semibold text-white">{t("Protected content")}</p>
          <p className="max-w-sm text-sm text-white/60">
            {t("This proposal is shared with you privately by NEON. Return to this window to keep reading.")}
          </p>
        </div>
      )}
    </>
  );
}

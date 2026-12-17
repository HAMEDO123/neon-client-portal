"use client";

import { useState, useTransition } from "react";
import { CalendarCheck, CheckCircle2, Loader2, PhoneCall, PhoneMissed, PhoneOff } from "lucide-react";
import { submitClientCall } from "@/lib/actions/my-assigned-actions";
import { CALL_FIELDS } from "@/lib/client-calls";
import { whileBusy } from "@/lib/busy";
import { shownError } from "@/lib/refusal";
import { cn } from "@/lib/utils";
import { ProofPicker, useProofFiles } from "@/components/employee/proof-picker";

// Handing in a client call (lib/client-calls.ts): a screenshot of the call, then
// "did you book a visit?" — no opens a box for why, yes opens the day, the time
// and the place, and Confirm sends it. Booked makes the site visit at once.
//
// Its own form rather than a switch inside CompletionForm, because its action
// answers instead of throwing: "that time clashes with another appointment" is
// the sentence that matters most here, and a thrown one never reaches the page.

type Outcome = "BOOKED" | "NOT_BOOKED" | "NO_ANSWER";

export function ClientCallForm({ taskId, resent = false }: { taskId: string; resent?: boolean }) {
  const files = useProofFiles();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reason, setReason] = useState("");
  const [visitAt, setVisitAt] = useState("");
  const [place, setPlace] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const some = files.picked.length > 0;
  const ready =
    some &&
    (outcome === "NO_ANSWER"
      ? true
      : outcome === "NOT_BOOKED"
        ? reason.trim() !== ""
        : outcome === "BOOKED"
          ? visitAt !== "" && place.trim() !== ""
          : false);

  function missing(): string | null {
    if (!some) return "Add the screenshot of the call first.";
    if (!outcome) return "Say whether you booked a visit.";
    if (outcome === "NOT_BOOKED" && !reason.trim()) return "Write why no visit was booked.";
    if (outcome === "BOOKED" && !visitAt) return "Pick the day and time of the visit.";
    if (outcome === "BOOKED" && !place.trim()) return "Write where the visit is.";
    return null;
  }

  function send(formData: FormData) {
    const problem = missing();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    formData.set(CALL_FIELDS.outcome, outcome ?? "");
    formData.set(CALL_FIELDS.reason, outcome === "NOT_BOOKED" || outcome === "NO_ANSWER" ? reason : "");
    formData.set(CALL_FIELDS.visitAt, outcome === "BOOKED" ? visitAt : "");
    formData.set(CALL_FIELDS.place, outcome === "BOOKED" ? place : "");
    start(async () => {
      try {
        await whileBusy(async () => {
          await files.fill(formData);
          const answer = await submitClientCall(taskId, formData);
          if (!answer.ok) throw new Error(answer.error);
        });
        files.clear();
      } catch (cause) {
        setError(shownError(cause, "Could not send it. Try again."));
      }
    });
  }

  return (
    <form action={send} className="glass rounded-2xl p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-ink/40">
        {resent ? "Called again? Send it again" : "After the call"}
      </h2>
      <p className="mt-1 text-xs text-ink/50">A screenshot of the call, then whether you booked a visit.</p>
      <p dir="rtl" className="mt-1 text-xs font-medium text-ink/70">
        آخر مكالمة الساعة 7 المسا — أي تسليم بعدها مرفوض. إذا ما رد، اختار «ما رد» والتاسك بيترحّل لبكرا.
      </p>

      <ProofPicker files={files} disabled={pending} pasteHint />

      <fieldset className="mt-4" disabled={pending}>
        <legend className="text-sm font-semibold text-ink">Did you book a visit?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Choice on={outcome === "BOOKED"} onClick={() => setOutcome("BOOKED")} icon={CalendarCheck} tone="yes">
            Yes, booked
          </Choice>
          <Choice on={outcome === "NOT_BOOKED"} onClick={() => setOutcome("NOT_BOOKED")} icon={PhoneOff} tone="no">
            No
          </Choice>
          <Choice on={outcome === "NO_ANSWER"} onClick={() => setOutcome("NO_ANSWER")} icon={PhoneMissed} tone="no">
            No answer
          </Choice>
        </div>

        {outcome === "NO_ANSWER" && (
          <p className="mt-3 text-xs text-ink/60">
            Not sent for review: the call moves to your next working day, and you ring again.
          </p>
        )}

        {outcome === "NOT_BOOKED" && (
          <label className="mt-3 block">
            <span className="text-xs font-medium text-ink/60">Why not?</span>
            <textarea
              dir="auto"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="What the client said"
              className="mt-1 w-full rounded-lg border border-ink/12 bg-white/70 px-3 py-2 text-sm outline-none focus:border-cyan-strong"
            />
          </label>
        )}

        {outcome === "BOOKED" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-medium text-ink/60">Day and time of the visit</span>
              <input
                type="datetime-local"
                value={visitAt}
                onChange={(event) => setVisitAt(event.target.value)}
                className="mt-1 w-full rounded-lg border border-ink/12 bg-white/70 px-3 py-2 text-sm outline-none focus:border-cyan-strong"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-ink/60">Where</span>
              <input
                dir="auto"
                value={place}
                onChange={(event) => setPlace(event.target.value)}
                maxLength={300}
                placeholder="Area, street, building"
                className="mt-1 w-full rounded-lg border border-ink/12 bg-white/70 px-3 py-2 text-sm outline-none focus:border-cyan-strong"
              />
            </label>
            <p className="text-xs text-ink/50 sm:col-span-2">
              Confirm puts the visit under your Site visits on that day, and in the WhatsApp desk&apos;s appointments.
            </p>
          </div>
        )}
      </fieldset>

      <textarea
        name="note"
        rows={2}
        placeholder="Anything the manager should know (optional)"
        className="mt-3 w-full rounded-lg border border-ink/12 bg-white/70 px-3 py-2 text-sm outline-none focus:border-cyan-strong"
      />

      {(error || files.problem) && <p className="mt-2 text-xs font-medium text-pink-strong">{error ?? files.problem}</p>}

      <button
        type="submit"
        disabled={pending}
        className={cn(
          "mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors",
          ready ? "bg-emerald-600 text-white" : "bg-ink/8 text-ink/40"
        )}
      >
        {pending ? <Loader2 size={16} className="animate-spin" strokeWidth={2.5} /> : <CheckCircle2 size={16} strokeWidth={2.25} />}
        {pending ? "Sending…" : outcome === "BOOKED" ? "Confirm" : outcome === "NO_ANSWER" ? "Move to tomorrow" : "Send for review"}
      </button>
    </form>
  );
}

function Choice({
  on,
  onClick,
  icon: Icon,
  tone,
  children,
}: {
  on: boolean;
  onClick: () => void;
  icon: typeof PhoneCall;
  tone: "yes" | "no";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors",
        on
          ? tone === "yes"
            ? "border-emerald-600 bg-emerald-600 text-white"
            : "border-pink-strong bg-pink-strong text-white"
          : "border-ink/12 bg-white/70 text-ink hover:bg-white"
      )}
    >
      <Icon size={16} strokeWidth={2.25} />
      {children}
    </button>
  );
}

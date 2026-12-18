"use client";

import { useActionState, useState, useTransition } from "react";
import { BellRing, Loader2, Send } from "lucide-react";
import {
  sendClientNotice,
  setClientAutoNotices,
  type ClientNoticeResult,
} from "@/lib/actions/client-notice-actions";
import { BODY_LIMIT, TITLE_LIMIT } from "@/lib/client-notices";
import { cn } from "@/lib/utils";

// Writing a notification to clients, with the phone's own preview beside it,
// and the switch for the ones the platform sends by itself.

type ProjectChoice = { id: string; name: string; clientName: string; phones: number };

export function ClientNoticeComposer({ projects, phones }: { projects: ProjectChoice[]; phones: number }) {
  const [state, send, sending] = useActionState<ClientNoticeResult, FormData>(sendClientNotice, null);
  const [audience, setAudience] = useState("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const chosen = projects.find((project) => project.id === audience);
  const reach =
    audience === "all"
      ? `${projects.length} published project${projects.length === 1 ? "" : "s"} · ${phones} phone${phones === 1 ? "" : "s"} with the app`
      : chosen
        ? `${chosen.clientName} · ${chosen.phones} phone${chosen.phones === 1 ? "" : "s"} with the app`
        : "";

  return (
    <section className="glass rounded-2xl p-6">
      <h3 className="text-base font-semibold text-ink">Send a notification</h3>
      <p className="mt-0.5 text-sm text-ink/55">
        It rings on the client&apos;s phone and stays in the app&apos;s inbox. Write it in the language your clients read.
      </p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form action={send} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-ink">Who it is for</span>
            <select
              name="audience"
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink"
            >
              <option value="all">Every client</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name} — {project.clientName}
                </option>
              ))}
            </select>
            <span className="text-xs text-ink/50">{reach}</span>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="flex items-baseline justify-between font-medium text-ink">
              Title
              <Count used={title.length} limit={TITLE_LIMIT} />
            </span>
            <input
              name="title"
              dir="auto"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Eid Mubarak from NEON"
              className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="flex items-baseline justify-between font-medium text-ink">
              Message
              <Count used={body.length} limit={BODY_LIMIT} />
            </span>
            <textarea
              name="body"
              dir="auto"
              rows={4}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What you want your client to know."
              className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink"
            />
          </label>

          {audience === "all" && (
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" name="confirmAll" className="mt-1" />
              <span>Send to every client. It cannot be taken back once it is sent.</span>
            </label>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2 text-sm font-semibold text-bg disabled:opacity-60"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Send
            </button>
            {state && <span className={cn("text-sm", state.ok ? "text-emerald-700" : "text-red-700")}>{state.message}</span>}
          </div>
        </form>

        {/* As it lands on a lock screen. */}
        <div className="self-start rounded-3xl bg-ink p-4">
          <div className="text-center text-[11px] uppercase tracking-[0.18em] text-bg/50">On the phone</div>
          <div className="mt-3 flex items-start gap-3 rounded-2xl bg-bg/95 p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink text-[9px] font-semibold tracking-widest text-bg">
              NEON
            </div>
            <div className="min-w-0 flex-1" dir="auto">
              <div className="truncate text-sm font-semibold text-ink">{title.trim() || "Title"}</div>
              <div className="mt-0.5 line-clamp-4 whitespace-pre-line text-sm text-ink/70">
                {body.trim() || "Your message."}
              </div>
            </div>
            <span className="shrink-0 text-[11px] text-ink/40">now</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Count({ used, limit }: { used: number; limit: number }) {
  return (
    <span className={cn("text-xs font-normal", used > limit ? "text-red-700" : "text-ink/40")}>
      {used} / {limit}
    </span>
  );
}

export function ClientAutoNotices({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ClientNoticeResult>(null);

  function flip() {
    start(async () => setResult(await setClientAutoNotices(!on)));
  }

  return (
    <section className="glass rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BellRing size={16} strokeWidth={1.75} /> Automatic notifications
          </h3>
          <p className="mt-0.5 text-sm text-ink/55">
            Sent by the platform when something a client is waiting for arrives: a design to approve, a message from the
            studio, new photos, drawings or a document (once a day each), and the project moving to another stage. In
            the app&apos;s language, English or Arabic.
          </p>
        </div>
        <button
          type="button"
          onClick={flip}
          disabled={pending}
          aria-pressed={on}
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-60",
            on ? "bg-ink text-bg" : "border border-ink/15 text-ink"
          )}
        >
          {pending && <Loader2 size={14} className="animate-spin" />}
          {on ? "On — turn off" : "Off — turn on"}
        </button>
      </div>
      {result && !result.ok && <p className="mt-3 text-sm text-red-700">{result.message}</p>}
    </section>
  );
}

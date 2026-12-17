"use client";

import { useState, useTransition } from "react";
import { saveLeadCheckAnswer } from "@/lib/actions/lead-check-actions";
import {
  LEAD_CHECK_STATUSES,
  STATUS_LABEL,
  telHref,
  waHref,
  type LeadCheck,
  type LeadCheckAnswer,
  type LeadCheckLead,
  type LeadCheckStatus,
} from "@/lib/lead-check";

const TONE: Record<LeadCheckStatus, string> = {
  reached: "bg-emerald-600 text-white border-emerald-600",
  booked: "bg-emerald-800 text-white border-emerald-800",
  no_answer: "bg-amber-500 text-white border-amber-500",
  not_interested: "bg-stone-500 text-white border-stone-500",
  wrong: "bg-rose-600 text-white border-rose-600",
};

export function LeadCheckForm({ token, list }: { token: string; list: LeadCheck }) {
  const [answers, setAnswers] = useState<Record<string, LeadCheckAnswer>>(list.answers);
  const done = list.leads.filter((l) => answers[l.id]).length;
  return (
    <main dir="rtl" className="mx-auto min-h-dvh max-w-2xl px-4 py-6" style={{ fontFamily: "var(--font-arabic), var(--font-sans)" }}>
      <header className="mb-5">
        <p className="text-sm tracking-widest text-ink/60">NEON.</p>
        <h1 className="mt-1 text-2xl font-semibold text-ink">{list.title}</h1>
        {list.intro && <p className="mt-2 whitespace-pre-line text-[15px] leading-7 text-ink/80">{list.intro}</p>}
        <p className="mt-3 text-sm font-medium text-ink/70">
          خلصت {done} من {list.leads.length}
        </p>
      </header>
      <ol className="space-y-4">
        {list.leads.map((lead, i) => (
          <LeadRow
            key={lead.id}
            n={i + 1}
            token={token}
            lead={lead}
            answer={answers[lead.id]}
            onSaved={(a) => setAnswers((prev) => ({ ...prev, [lead.id]: a }))}
          />
        ))}
      </ol>
      <p className="mt-8 text-center text-xs text-ink/50">كل جواب بينحفظ لحاله أول ما تكبس «احفظ».</p>
    </main>
  );
}

function LeadRow({
  n,
  token,
  lead,
  answer,
  onSaved,
}: {
  n: number;
  token: string;
  lead: LeadCheckLead;
  answer?: LeadCheckAnswer;
  onSaved: (a: LeadCheckAnswer) => void;
}) {
  const [status, setStatus] = useState<LeadCheckStatus | null>(answer?.status ?? null);
  const [note, setNote] = useState(answer?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(answer?.at ?? null);
  const [pending, start] = useTransition();
  const dirty = status !== (answer?.status ?? null) || note !== (answer?.note ?? "");

  function save() {
    if (!status) {
      setError("اختار شو صار مع الزبون.");
      return;
    }
    setError(null);
    start(async () => {
      const res = await saveLeadCheckAnswer(token, lead.id, status, note);
      if (res.ok) {
        onSaved(res.answer);
        setSavedAt(res.answer.at);
      } else setError(res.error);
    });
  }

  return (
    <li className={`glass rounded-2xl p-4 ${answer ? "ring-2 ring-emerald-500/50" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-ink">
            {n}. {lead.name} {answer && <span className="text-emerald-600">✓</span>}
          </p>
          {lead.project && <p className="mt-1 text-[15px] leading-6 text-ink/75">{lead.project}</p>}
        </div>
      </div>
      {lead.phone && (
        <div className="mt-3 flex flex-wrap gap-2" dir="ltr">
          <a href={telHref(lead.phone)} className="rounded-full border border-ink/20 px-4 py-2 text-sm font-medium text-ink">
            📞 {lead.phone}
          </a>
          <a href={waHref(lead.phone)} target="_blank" rel="noreferrer" className="rounded-full border border-emerald-600/40 px-4 py-2 text-sm font-medium text-emerald-700">
            واتساب
          </a>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {LEAD_CHECK_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`rounded-full border px-3 py-1.5 text-sm ${status === s ? TONE[s] : "border-ink/20 text-ink/80"}`}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="شو صار؟ (موعد، سعر، بدو يفكر…)"
        className="mt-3 w-full rounded-xl border border-ink/15 bg-white/70 p-3 text-[15px] text-ink"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending || !dirty}
          className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {pending ? "عم يحفظ…" : "احفظ"}
        </button>
        {error && <span className="text-sm text-rose-600">{error}</span>}
        {!error && savedAt && !dirty && <span className="text-sm text-emerald-700">انحفظ</span>}
      </div>
    </li>
  );
}

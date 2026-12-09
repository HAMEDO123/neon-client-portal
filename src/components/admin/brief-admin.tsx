"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { createBrief, type BriefResult } from "@/lib/actions/brief-actions";
import { SPACE_LABELS, SPACE_TYPES, type SpaceType } from "@/lib/brief-bank";

// The studio's side of the style brief: making one, and the link to send.
// The manager and the whole team both use it (components/brief/brief-pages.tsx).

/** A project the brief can belong to, with what picking it fills in. */
export type BriefProject = { id: string; name: string; clientName: string; clientPhone: string | null; spaceType: SpaceType | null };

/**
 * `base` is the portal the new brief opens in: the manager's or the team's.
 * The project comes first: picking one fills in its client's name and phone and,
 * where the project says, the kind of place (lib/brief.ts guessSpaceType). Each
 * stays editable after.
 */
export function NewBriefForm({ projects, base = "/admin" }: { projects: BriefProject[]; base?: "/admin" | "/employee" }) {
  const router = useRouter();
  const [projectId, setProjectId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [spaceType, setSpaceType] = useState<SpaceType>(SPACE_TYPES[0]);
  const [state, save, saving] = useActionState<BriefResult, FormData>(async (before, form) => {
    const result = await createBrief(before, form);
    if (result?.ok && result.id) router.push(`${base}/briefs/${result.id}`);
    return result;
  }, null);

  function pickProject(id: string) {
    setProjectId(id);
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    setClientName(project.clientName);
    setClientPhone(project.clientPhone ?? "");
    if (project.spaceType) setSpaceType(project.spaceType);
  }

  return (
    <form action={save} className="glass flex flex-col gap-4 rounded-2xl p-6">
      <div>
        <h3 className="text-base font-semibold text-ink">New brief</h3>
        <p className="mt-0.5 text-sm text-ink/55">Pick the project and the rest fills in — or write it yourself for a client with no project yet.</p>
      </div>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-ink">Project</span>
        <select name="projectId" value={projectId} onChange={(e) => pickProject(e.target.value)} className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink">
          <option value="">— No project yet —</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.clientName && p.clientName !== p.name ? ` · ${p.clientName}` : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">Client name</span>
          <input name="clientName" required value={clientName} onChange={(e) => setClientName(e.target.value)} className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">Phone (for WhatsApp)</span>
          <input name="clientPhone" dir="ltr" placeholder="0791234567" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="rounded-xl border border-ink/10 bg-white px-3 py-2 text-ink" />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1.5 font-medium text-ink">Kind of place</legend>
        <div className="flex flex-wrap gap-2">
          {SPACE_TYPES.map((type) => (
            <label key={type} className="cursor-pointer">
              <input type="radio" name="spaceType" value={type} checked={spaceType === type} onChange={() => setSpaceType(type)} className="peer sr-only" />
              <span className="inline-block rounded-full border border-ink/15 px-4 py-2 font-medium text-ink/70 peer-checked:border-ink peer-checked:bg-ink peer-checked:text-bg">
                {SPACE_LABELS[type].en} · {SPACE_LABELS[type].ar}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-3">
        <button disabled={saving} className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg disabled:opacity-60">
          {saving && <Loader2 size={14} className="animate-spin" />}
          Make the link
        </button>
        {state && !state.ok && <span className="text-sm text-pink">{state.message}</span>}
      </div>
    </form>
  );
}

export function BriefLink({ url, whatsapp }: { url: string; whatsapp: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy the link:", url);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code dir="ltr" className="min-w-0 flex-1 truncate rounded-xl border border-ink/10 bg-white px-3 py-2 text-sm text-ink">
        {url}
      </code>
      <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg">
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Copied" : "Copy"}
      </button>
      <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink">
        <MessageCircle size={14} /> WhatsApp
      </a>
      <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink">
        <ExternalLink size={14} /> Open
      </a>
    </div>
  );
}

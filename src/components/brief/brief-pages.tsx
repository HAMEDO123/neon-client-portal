import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { SPACE_LABELS } from "@/lib/brief-bank";
import { BRIEF_PATH, directionOf, guessSpaceType, photosOf, photoSrc, progressOf, readAnswers, spaceTypeOf, type BriefAnswers } from "@/lib/brief";
import { whatsappLink } from "@/lib/portfolio";
import { deleteBrief, linkBrief } from "@/lib/actions/brief-actions";
import { BriefLink, NewBriefForm } from "@/components/admin/brief-admin";
import { cleanBoard, lovedCount, readBoard } from "@/lib/brief-board";

// The style brief screens (lib/brief.ts), shown to the manager at /admin/briefs
// and to the whole team at /employee/briefs. One copy, so the two cannot drift:
// `base` is the portal the links stay inside, and deleting a brief is the
// manager's alone.

export type BriefPortal = "/admin" | "/employee";

function briefUrl(token: string) {
  const base = (process.env.PUBLIC_APP_URL ?? "https://clients.neonjo.com").replace(/\/$/, "");
  return `${base}${BRIEF_PATH}/${token}`;
}

/** Every brief, newest first, with the form for a new one. */
export async function BriefList({ base }: { base: BriefPortal }) {
  const [briefs, projects] = await Promise.all([
    prisma.styleBrief.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, clientName: true, spaceType: true, answers: true, openedAt: true, submittedAt: true, createdAt: true, project: { select: { name: true } } },
    }),
    prisma.project.findMany({
      where: { publishState: { not: "ARCHIVED" } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, clientName: true, clientPhone: true, projectType: true, portfolioCategory: true },
    }),
  ]);
  // What picking a project fills in: its client and, where the project says, the kind of place.
  const choices = projects.map((p) => ({ id: p.id, name: p.name, clientName: p.clientName, clientPhone: p.clientPhone, spaceType: guessSpaceType(p) }));

  return (
    <div className="wide-page flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Style briefs</h1>
        <p className="mt-1 text-sm text-ink/55">
          A link you send a client before design starts. They pick pictures and options — style, colours, materials, furniture — and you
          see which way they lean. The questions change with the kind of place.
        </p>
      </div>

      <NewBriefForm projects={choices} base={base} />

      <section className="glass rounded-2xl p-6">
        <h3 className="text-base font-semibold text-ink">Sent ({briefs.length})</h3>
        {briefs.length === 0 ? (
          <p className="mt-2 text-sm text-ink/55">None yet.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {briefs.map((b) => {
              const type = spaceTypeOf(b.spaceType);
              const { done, total } = progressOf(type, (b.answers ?? {}) as BriefAnswers);
              const state = b.submittedAt ? "Finished" : b.openedAt ? `In progress · ${done}/${total}` : "Not opened yet";
              return (
                <li key={b.id}>
                  <Link href={`${base}/briefs/${b.id}`} className="flex items-center gap-3 rounded-xl border border-ink/8 bg-white/60 p-3 hover:bg-white">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">{b.clientName}</div>
                      <div className="truncate text-xs text-ink/50">
                        {SPACE_LABELS[type].en}
                        {b.project ? ` · ${b.project.name}` : ""} · {b.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                      </div>
                    </div>
                    <span
                      className={
                        b.submittedAt
                          ? "rounded-full bg-clay/15 px-3 py-1 text-xs font-semibold text-clay-deep"
                          : "rounded-full bg-ink/5 px-3 py-1 text-xs font-medium text-ink/60"
                      }
                    >
                      {state}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One client's brief: the link to send, the direction, their board and every answer. */
/** Which of the brief's two links a brief's page is showing. */
export type BriefView = "questions" | "references";

export async function BriefDetail({ id, base, canDelete, view = "questions" }: { id: string; base: BriefPortal; canDelete: boolean; view?: BriefView }) {
  const [brief, projects] = await Promise.all([
    prisma.styleBrief.findUnique({ where: { id }, include: { project: { select: { id: true, name: true } } } }),
    prisma.project.findMany({ where: { publishState: { not: "ARCHIVED" } }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true } }),
  ]);
  if (!brief) notFound();

  const type = spaceTypeOf(brief.spaceType);
  const answers = (brief.answers ?? {}) as BriefAnswers;
  const url = briefUrl(brief.token);
  const message = `أهلا ${brief.clientName} 👋\nقبل ما نبلش تصميم ${SPACE_LABELS[type].ar}، بدنا نتعرف على ذوقك. افتح الرابط واختار الصور اللي بتشبهك (حوالي 5 دقايق):\n${url}\n\nNEON Interior Design`;
  const whatsapp = whatsappLink(brief.clientPhone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`;
  const { done, total } = progressOf(type, answers);
  const direction = directionOf(type, answers);
  const groups = readAnswers(type, answers);
  const board = groups.flatMap((g) => g.items.flatMap((item) => item.chosen.filter((c) => c.image).map((c) => ({ ...c, question: item.question.en }))));
  // The client's own pictures go on the board too, after the ones they picked.
  for (const url of photosOf(answers)) board.push({ id: url, en: "Their own picture", ar: "صورة من العميل", image: photoSrc(url), question: "Added by the client" });

  // The design-reference board, a page of its own on the same token
  // (src/app/brief/[token]/references/route.ts).
  const refsUrl = `${url}/references`;
  const refsMessage = `أهلا ${brief.clientName} 👋
هاي لوحة صور مرجعية من NEON. اضغط «أعجبني» على التصاميم اللي بتحبها، وجرّب تغيّر ألوانها إذا حبيت. اختياراتك بتوصلنا تلقائياً:
${refsUrl}

NEON Interior Design`;
  const refsWhatsapp = whatsappLink(brief.clientPhone, refsMessage) ?? `https://wa.me/?text=${encodeURIComponent(refsMessage)}`;
  const boardState = cleanBoard((brief.board as { state?: unknown } | null)?.state);
  const boardRooms = readBoard(boardState);

  return (
    <div className="wide-page flex flex-col gap-6">
      <Link href={`${base}/briefs`} className="inline-flex items-center gap-1.5 text-sm text-ink/55 hover:text-ink">
        <ArrowLeft size={14} /> Style briefs
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">{brief.clientName}</h1>
          <p className="mt-1 text-sm text-ink/55">
            {SPACE_LABELS[type].en} ·{" "}
            {brief.submittedAt
              ? `Finished ${brief.submittedAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Amman" })}`
              : brief.openedAt
                ? "In progress"
                : "Not opened yet"}{" "}
            · {done} of {total} answered
          </p>
        </div>
        <div className="flex items-center gap-1">
        {/* The whole brief as a PDF to keep (lib/brief-pdf.ts). A plain link: a route, not an action. */}
        <a
          href={`${base}/briefs/${brief.id}/brief.pdf`}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg"
        >
          <FileDown size={14} /> Download PDF
        </a>
        {/* Deleting a client's answers stays the manager's (brief-actions.ts). */}
        {canDelete && (
          <form action={deleteBrief.bind(null, brief.id)}>
            <button className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-ink/50 hover:bg-ink/5 hover:text-pink-strong">
              <Trash2 size={14} /> Delete
            </button>
          </form>
        )}
        </div>
      </div>

      {/* The brief's two links, each with its own answers (2026-12-10: "separate the two links' output"). */}
      <nav className="flex flex-wrap gap-2" aria-label="Brief parts">
        {[
          { key: "questions" as const, label: "Questionnaire", note: `${done} of ${total} answered` },
          { key: "references" as const, label: "Design references", note: brief.boardAt ? `${lovedCount(boardState)} loved` : "Not opened yet" },
        ].map((tab) => (
          <Link
            key={tab.key}
            href={tab.key === "questions" ? `${base}/briefs/${brief.id}` : `${base}/briefs/${brief.id}?view=references`}
            aria-current={view === tab.key ? "page" : undefined}
            className={
              view === tab.key
                ? "flex flex-col rounded-2xl bg-ink px-5 py-2.5 text-bg"
                : "flex flex-col rounded-2xl border border-ink/10 bg-white/60 px-5 py-2.5 text-ink hover:bg-white"
            }
          >
            <span className="text-sm font-semibold">{tab.label}</span>
            <span className={view === tab.key ? "text-xs opacity-75" : "text-xs text-ink/55"}>{tab.note}</span>
          </Link>
        ))}
      </nav>

      {view === "references" ? (
      <section className="glass flex flex-col gap-4 rounded-2xl p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-ink">Design references</h3>
            <span className="text-sm text-ink/55">
              {brief.boardAt
                ? `${lovedCount(boardState)} loved · updated ${brief.boardAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Amman" })}`
                : "Not opened yet"}
            </span>
          </div>
          <p className="text-sm text-ink/55">A separate link: 72 reference pictures. The client loves the looks they like and can try new colours on them.</p>
          <BriefLink url={refsUrl} whatsapp={refsWhatsapp} />
          {boardRooms.map((room) => (
            <div key={room.key} className="flex flex-col gap-3 border-t border-ink/5 pt-4">
              <h4 className="text-sm font-semibold text-ink">{room.name}</h4>
              {room.loved.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                  {room.loved.map((ref) => (
                    <figure key={ref.n} className="flex flex-col gap-2">
                      <a href={ref.image} target="_blank" rel="noreferrer" className="relative aspect-[4/3] overflow-hidden rounded-xl bg-ink/5">
                        <Image src={ref.image} alt={ref.caption} fill unoptimized className="object-cover" />
                        <span className="absolute start-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">No. {String(ref.n).padStart(2, "0")}</span>
                      </a>
                      {ref.colours.length > 0 && (
                        <figcaption className="flex flex-wrap gap-1.5">
                          {ref.colours.map((c) => (
                            <span key={c.piece} className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/70 py-0.5 pe-2 ps-0.5 text-xs text-ink" title={c.palette ?? undefined}>
                              <span className="h-4 w-4 rounded-full ring-1 ring-ink/15" style={{ background: c.hex }} />
                              {c.piece}: {c.name ?? c.hex.toUpperCase()}
                            </span>
                          ))}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              )}
              {room.note && (
                <p className="whitespace-pre-wrap rounded-xl bg-ink/[0.03] px-3 py-2 text-sm text-ink" dir="auto">
                  {room.note}
                </p>
              )}
            </div>
          ))}
        </section>
      ) : (
        <>
      <section className="glass flex flex-col gap-4 rounded-2xl p-6">
            <h3 className="text-base font-semibold text-ink">The link to send</h3>
            <BriefLink url={url} whatsapp={whatsapp} />
            <form action={linkBrief.bind(null, brief.id)} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink/60">Project:</span>
              <select name="projectId" defaultValue={brief.projectId ?? ""} className="rounded-xl border border-ink/10 bg-white px-3 py-1.5 text-ink">
                <option value="">— None —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button className="rounded-full border border-ink/15 px-3 py-1.5 font-medium text-ink">Save</button>
              {brief.project && (
                <Link href={`${base}/projects/${brief.project.id}`} className="text-clay-deep underline">
                  Open {brief.project.name}
                </Link>
              )}
            </form>
          </section>
    
          {direction.length > 0 && (
            <section className="glass rounded-2xl p-6">
              <h3 className="text-base font-semibold text-ink">Design direction</h3>
              <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {direction.map((line) => (
                  <div key={line.label} className="flex gap-3 text-sm">
                    <dt className="w-20 shrink-0 text-ink/50">{line.label}</dt>
                    <dd className="font-medium text-ink">{line.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
    
          {board.length > 0 && (
            <section className="glass rounded-2xl p-6">
              <h3 className="text-base font-semibold text-ink">Their board ({board.length})</h3>
              <div className="mt-4 columns-2 gap-3 sm:columns-3 lg:columns-5">
                {board.map((c, i) => (
                  <figure key={`${c.question}-${c.id}`} className="relative mb-3 break-inside-avoid overflow-hidden rounded-xl bg-ink/5">
                    <div className={i % 3 === 1 ? "relative aspect-[3/5]" : "relative aspect-[3/4]"}>
                      <Image src={c.image!} alt={c.en} fill unoptimized className="object-cover" />
                    </div>
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-8 text-xs text-white">
                      <span className="block opacity-75">{c.question}</span>
                      <span className="font-semibold">{c.en}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}
    
          {groups.map(({ section, items }) => (
            <section key={section.id} className="glass rounded-2xl p-6">
              <h3 className="text-base font-semibold text-ink">{section.en}</h3>
              <ul className="mt-3 flex flex-col divide-y divide-ink/5">
                {items.map(({ question, chosen, text, photos }) => (
                  <li key={question.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                    <span className="w-56 shrink-0 text-sm text-ink/55">{question.en}</span>
                    <div className="flex flex-1 flex-wrap gap-2">
                      {photos.length > 0 && (
                        <div className="flex w-full flex-wrap gap-2">
                          {photos.map((url) => (
                            <a key={url} href={photoSrc(url, 1600)} target="_blank" rel="noreferrer" className="relative h-24 w-20 overflow-hidden rounded-lg bg-ink/5">
                              <Image src={photoSrc(url, 320)} alt="" fill unoptimized className="object-cover" />
                            </a>
                          ))}
                        </div>
                      )}
                      {text ? (
                        <p className="whitespace-pre-wrap text-sm text-ink" dir="auto">
                          {text}
                        </p>
                      ) : chosen.length === 0 && photos.length === 0 ? (
                        <span className="text-sm text-ink/35">—</span>
                      ) : (
                        chosen.map((c) => (
                          <span key={c.id} className="inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 py-1 pe-3 ps-1 text-sm text-ink">
                            {c.image ? (
                              <span className="relative h-7 w-7 overflow-hidden rounded-full bg-ink/5">
                                <Image src={c.image} alt="" fill unoptimized className="object-cover" />
                              </span>
                            ) : c.swatch ? (
                              <span className="h-7 w-7 rounded-full" style={{ background: `conic-gradient(${c.swatch.map((s, i, all) => `${s} ${(i / all.length) * 360}deg ${((i + 1) / all.length) * 360}deg`).join(", ")})` }} />
                            ) : (
                              <span className="ms-2" />
                            )}
                            {c.en}
                          </span>
                        ))
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

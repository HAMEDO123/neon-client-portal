import Link from "next/link";
import { prisma } from "@/lib/db";
import { SPACE_LABELS } from "@/lib/brief-bank";
import { progressOf, spaceTypeOf, type BriefAnswers } from "@/lib/brief";
import { NewBriefForm } from "@/components/admin/brief-admin";

// The client style briefs (lib/brief.ts): make one, send its link, read what
// the client picked.

export const metadata = { title: "Style briefs" };

export default async function BriefsPage() {
  const [briefs, projects] = await Promise.all([
    prisma.styleBrief.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, clientName: true, spaceType: true, answers: true, openedAt: true, submittedAt: true, createdAt: true, project: { select: { name: true } } },
    }),
    prisma.project.findMany({ where: { publishState: { not: "ARCHIVED" } }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true } }),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Style briefs</h1>
        <p className="mt-1 text-sm text-ink/55">
          A link you send a client before design starts. They pick pictures and options — style, colours, materials, furniture — and you
          see which way they lean. The questions change with the kind of place.
        </p>
      </div>

      <NewBriefForm projects={projects} />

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
                  <Link href={`/admin/briefs/${b.id}`} className="flex items-center gap-3 rounded-xl border border-ink/8 bg-white/60 p-3 hover:bg-white">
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

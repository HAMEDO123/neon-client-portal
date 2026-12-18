import { prisma } from "@/lib/db";
import { getSetting, getTimezone } from "@/lib/settings";
import { CLIENT_NOTICES_AUTO, autoNoticesOn } from "@/lib/client-notices";
import { clientAppReach, noticeHistory } from "@/lib/client-notice-store";
import { isApnsConfigured } from "@/lib/notifications/apns";
import { ClientAutoNotices, ClientNoticeComposer } from "@/components/admin/client-notice-composer";

// Notifications to clients' phones (lib/client-notices.ts): send one, switch
// the automatic ones, and see what went out and whether it was read.

export const metadata = { title: "Client notifications" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  STUDIO: "From you",
  MESSAGE: "Message",
  APPROVAL: "Approval",
  PHOTOS: "Photos",
  DRAWING: "Drawings",
  DOCUMENT: "Document",
  STAGE: "Stage",
};

export default async function ClientNotificationsPage() {
  const [projects, devices, reach, history, auto, timeZone] = await Promise.all([
    prisma.project.findMany({
      where: { publishState: "PUBLISHED" },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, clientName: true },
    }),
    prisma.clientDevice.groupBy({ by: ["projectId"], where: { active: true }, _count: { _all: true } }),
    clientAppReach(),
    noticeHistory(),
    getSetting(CLIENT_NOTICES_AUTO),
    getTimezone(),
  ]);

  const phonesOf = new Map(devices.map((row) => [row.projectId, row._count._all]));
  const choices = projects.map((project) => ({ ...project, phones: phonesOf.get(project.id) ?? 0 }));
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Client notifications</h1>
        <p className="mt-1 text-sm text-ink/55">
          What reaches your clients&apos; phones through the NEON Client app. {reach.phones} phone
          {reach.phones === 1 ? "" : "s"} on {reach.projects} project{reach.projects === 1 ? "" : "s"} can be rung now;
          a client who has the app with notifications off still finds everything in the app&apos;s inbox.
        </p>
      </div>

      {!isApnsConfigured() && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          This server has no Apple push key (APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY), so notifications are kept in
          the app&apos;s inbox and no phone rings.
        </p>
      )}

      <ClientNoticeComposer projects={choices} phones={reach.phones} />
      <ClientAutoNotices on={autoNoticesOn(auto)} />

      <section className="glass rounded-2xl p-6">
        <h3 className="text-base font-semibold text-ink">Sent lately</h3>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-ink/55">Nothing has been sent yet.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {history.map((row) => (
              <li key={row.key} className="rounded-xl border border-ink/8 bg-white/60 p-3">
                <div className="text-sm font-semibold text-ink" dir="auto">
                  {row.title}
                </div>
                <p className="mt-0.5 whitespace-pre-line text-sm text-ink/70" dir="auto">
                  {row.body}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/55">
                  <span className="font-semibold text-clay">{KIND_LABEL[row.kind] ?? row.kind}</span>
                  <span>{when.format(row.createdAt)}</span>
                  <span>{row.projectName ?? `${row.projects} clients`}</span>
                  <span>
                    Rang on {row.reached} phone{row.reached === 1 ? "" : "s"}
                  </span>
                  <span>
                    {row.projects === 1
                      ? row.read === 1
                        ? "Read"
                        : "Not read yet"
                      : `Read by ${row.read} of ${row.projects}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { getSetting, getTimezone } from "@/lib/settings";
import { todayKey } from "@/lib/time";
import { deviceOutcome, isApnsConfigured, sendApns } from "@/lib/notifications/apns";
import {
  CLIENT_NOTICES_AUTO,
  autoNoticesOn,
  approvalNotice,
  documentNotice,
  drawingNotice,
  inLanguage,
  messageNotice,
  photosNotice,
  stageNotice,
  studioNotice,
  type NoticeDraft,
} from "@/lib/client-notices";
import { clientMaySee } from "@/lib/pricing-files";

// Notifications to clients, kept and sent (the rules are lib/client-notices.ts).
//
// One row per project per notification: the app's inbox is read from these, so
// a client who had notifications off — or installs the app next week — still
// finds what the studio said. The push is the same row said out loud to every
// phone signed in to the project.
//
// Not "use server": every export of one of those is a public endpoint, and
// "send every client a notification" must never be one.

// ---------- Phones ----------

/** A phone saying it holds the app for this project. The token moves with the phone. */
export async function registerClientDevice(
  projectId: string,
  device: { token: string; bundleId: string; sandbox: boolean; language: "en" | "ar"; appVersion: string | null }
) {
  const data = {
    projectId,
    bundleId: device.bundleId,
    sandbox: device.sandbox,
    language: device.language,
    appVersion: device.appVersion,
    active: true,
    failureCount: 0,
    lastUsedAt: new Date(),
  };
  await prisma.clientDevice.upsert({
    where: { token: device.token },
    create: { token: device.token, ...data },
    update: data,
  });
}

/** A phone signing out. Scoped by the project, so a token alone retires nothing. */
export async function retireClientDevice(projectId: string, token: string) {
  await prisma.clientDevice.updateMany({ where: { projectId, token }, data: { active: false } });
}

/** Every phone of a project: its link was replaced, so its apps are signed out. */
export async function retireProjectDevices(projectId: string) {
  await prisma.clientDevice.updateMany({ where: { projectId, active: true }, data: { active: false } });
}

// ---------- Sending ----------

export type Sent = { noticeId: string; phones: number; reached: number };

/**
 * Says one thing to one project's client: a line in their inbox and a push to
 * each of their phones. Null when there was nothing to say — the project is
 * not published (its client cannot open it), or this was already said.
 */
export async function notifyClient(
  projectId: string,
  draft: NoticeDraft,
  options: { broadcastId?: string } = {}
): Promise<Sent | null> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { publishState: true } });
  if (!project || project.publishState !== "PUBLISHED") return null;

  let notice;
  try {
    notice = await prisma.clientNotice.create({
      data: {
        projectId,
        kind: draft.kind,
        title: draft.title,
        body: draft.body,
        titleAr: draft.titleAr,
        bodyAr: draft.bodyAr,
        section: draft.section,
        dedupeKey: draft.dedupeKey,
        broadcastId: options.broadcastId ?? null,
      },
    });
  } catch (error) {
    // The unique key did its job: this was said already.
    if (isUniqueClash(error)) return null;
    throw error;
  }

  const [devices, unread] = await Promise.all([
    prisma.clientDevice.findMany({ where: { projectId, active: true } }),
    prisma.clientNotice.count({ where: { projectId, readAt: null } }),
  ]);
  // No Apple key on this server: it is in the inbox, and no phone rings.
  if (!isApnsConfigured()) return { noticeId: notice.id, phones: devices.length, reached: 0 };

  let reached = 0;
  await Promise.all(
    devices.map(async (device) => {
      const words = inLanguage(notice, device.language);
      const result = await sendApns(
        { token: device.token, bundleId: device.bundleId, sandbox: device.sandbox },
        {
          title: words.title,
          body: words.body,
          // The app reads this as the section to open (PushRouter.swift).
          url: notice.section ?? "",
          // Its own id: two messages must not replace each other on the lock screen.
          tag: `client-${notice.id}`,
          notificationId: notice.id,
          badge: unread,
        }
      );
      const outcome = deviceOutcome(result, device.failureCount);
      if (result.ok) reached += 1;
      else console.error("[client-notice]", notice.id, result.statusCode, result.error);
      await prisma.clientDevice
        .update({
          where: { id: device.id },
          data: {
            active: outcome.active,
            failureCount: outcome.failureCount,
            ...(result.ok ? { lastUsedAt: new Date() } : {}),
          },
        })
        .catch(() => undefined);
    })
  );

  if (reached > 0) {
    await prisma.clientNotice.update({ where: { id: notice.id }, data: { reached } });
  }
  return { noticeId: notice.id, phones: devices.length, reached };
}

function isUniqueClash(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/**
 * One of the automatic ones, from an action that has just changed a project.
 * Never throws and never sends while the studio has them switched off: a
 * notification failing must not fail the upload it was about.
 */
export async function autoNotify(projectId: string, draft: NoticeDraft | null): Promise<void> {
  if (!draft) return;
  try {
    if (!autoNoticesOn(await getSetting(CLIENT_NOTICES_AUTO))) return;
    await notifyClient(projectId, draft);
  } catch (error) {
    console.error("[client-notice] automatic", draft.kind, error);
  }
}

/** Today in the studio's calendar, for the "once a day" keys. */
export async function noticeDay(): Promise<string> {
  return todayKey(await getTimezone());
}

// What the project actions call, each after its own answer has gone back
// (`after()`), so an upload is never slower for the notification it causes.

/** Photos or drawings were added: once a day per project, however many. */
export async function clientGotFiles(projectId: string, what: "photos" | "drawing"): Promise<void> {
  try {
    const day = await noticeDay();
    await autoNotify(projectId, what === "photos" ? photosNotice(projectId, day) : drawingNotice(projectId, day));
  } catch (error) {
    console.error("[client-notice]", what, error);
  }
}

/**
 * A document was added. Not said for one the client cannot open — a pricing
 * file while pricing is hidden — because a notification about it would tell
 * them the price exists.
 */
export async function clientGotDocument(projectId: string, category: string): Promise<void> {
  try {
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { showPricing: true } });
    if (!project || !clientMaySee({ category }, project)) return;
    await autoNotify(projectId, documentNotice(projectId, await noticeDay()));
  } catch (error) {
    console.error("[client-notice] document", error);
  }
}

export async function clientAskedToApprove(projectId: string, itemLabel: string): Promise<void> {
  await autoNotify(projectId, approvalNotice(itemLabel));
}

export async function clientWrittenTo(projectId: string, message: string): Promise<void> {
  await autoNotify(projectId, messageNotice(message));
}

export async function clientStageMoved(projectId: string, stage: string): Promise<void> {
  try {
    await autoNotify(projectId, stageNotice(projectId, stage, await noticeDay()));
  } catch (error) {
    console.error("[client-notice] stage", error);
  }
}

/**
 * What the manager typed, to one project or to every published one.
 * `projects` is how many inboxes it went into; `reached` how many phones
 * Apple accepted it for.
 */
export async function sendStudioNotice(input: {
  projectId: string | null;
  title: string;
  body: string;
}): Promise<{ projects: number; phones: number; reached: number }> {
  const targets = await prisma.project.findMany({
    where: { publishState: "PUBLISHED", ...(input.projectId ? { id: input.projectId } : {}) },
    select: { id: true },
  });
  const broadcastId = randomUUID();
  const draft = studioNotice(input.title, input.body);

  const total = { projects: 0, phones: 0, reached: 0 };
  // A few at a time: Apple's connection is shared, and a hundred projects at
  // once is a hundred database connections.
  for (let start = 0; start < targets.length; start += 8) {
    const results = await Promise.all(
      targets.slice(start, start + 8).map((project) =>
        notifyClient(project.id, draft, { broadcastId }).catch((error) => {
          console.error("[client-notice] studio", project.id, error);
          return null;
        })
      )
    );
    for (const sent of results) {
      if (!sent) continue;
      total.projects += 1;
      total.phones += sent.phones;
      total.reached += sent.reached;
    }
  }
  return total;
}

// ---------- The client's inbox ----------

export async function unreadNotices(projectId: string): Promise<number> {
  return prisma.clientNotice.count({ where: { projectId, readAt: null } });
}

export async function clientInbox(projectId: string) {
  const [rows, unread] = await Promise.all([
    prisma.clientNotice.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, take: 60 }),
    unreadNotices(projectId),
  ]);
  return {
    unread,
    notices: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      body: row.body,
      titleAr: row.titleAr,
      bodyAr: row.bodyAr,
      section: row.section,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    })),
  };
}

/** Marks a project's notifications read: the ones named, or all of them. */
export async function markNoticesRead(projectId: string, ids: string[] | null): Promise<number> {
  await prisma.clientNotice.updateMany({
    where: { projectId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  return unreadNotices(projectId);
}

// ---------- The manager's screen ----------

/** How many phones hold the app, and for how many projects. */
export async function clientAppReach() {
  const devices = await prisma.clientDevice.findMany({
    where: { active: true, project: { publishState: "PUBLISHED" } },
    select: { projectId: true },
  });
  return { phones: devices.length, projects: new Set(devices.map((device) => device.projectId)).size };
}

export type NoticeHistoryRow = {
  key: string;
  kind: string;
  title: string;
  body: string;
  createdAt: Date;
  /** The project's name when it went to one; null when it went to many. */
  projectName: string | null;
  projects: number;
  reached: number;
  read: number;
};

/** What was sent lately, one line per sending — a broadcast is one line. */
export async function noticeHistory(limit = 40): Promise<NoticeHistoryRow[]> {
  const rows = await prisma.clientNotice.findMany({
    orderBy: { createdAt: "desc" },
    take: 600,
    select: {
      id: true,
      kind: true,
      title: true,
      body: true,
      createdAt: true,
      broadcastId: true,
      reached: true,
      readAt: true,
      project: { select: { name: true } },
    },
  });

  const lines = new Map<string, NoticeHistoryRow>();
  for (const row of rows) {
    const key = row.broadcastId ?? row.id;
    const line = lines.get(key);
    if (line) {
      line.projects += 1;
      line.reached += row.reached;
      line.read += row.readAt ? 1 : 0;
      line.projectName = null;
      continue;
    }
    if (lines.size >= limit) continue;
    lines.set(key, {
      key,
      kind: row.kind,
      title: row.title,
      body: row.body,
      createdAt: row.createdAt,
      projectName: row.project.name,
      projects: 1,
      reached: row.reached,
      read: row.readAt ? 1 : 0,
    });
  }
  return [...lines.values()];
}

import { prisma } from "@/lib/db";
import { boardSummary, phoneKey, type BoardSummary } from "@/lib/desk-projects";

// Every project, with its client and where it stands, for the WhatsApp desk
// (lib/desk-projects.ts says why). Read only. Nothing here is the client's
// link or code: the desk needs to recognise a client, not to open their page.

export type DeskProject = {
  id: string;
  name: string;
  clientName: string;
  clientPhone: string | null;
  /** last nine digits of the phone, for matching (null when there is none) */
  phoneKey: string | null;
  projectType: string | null;
  location: string | null;
  area: string | null;
  publishState: string;
  pipelineStatus: string;
  createdAt: string;
  board: BoardSummary;
  /** what the client's page already has on it */
  renders: number;
  drawings: number;
  documents: number;
  /** the next visit written down for this project, if any (ISO) */
  nextVisit: string | null;
};

export async function deskProjects(now = new Date()): Promise<DeskProject[]> {
  const [steps, projects] = await Promise.all([
    prisma.processTask.findMany({ select: { id: true, name: true, order: true, section: { select: { order: true } } } }),
    prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, clientName: true, clientPhone: true, projectType: true, location: true, area: true,
        publishState: true, pipelineStatus: true, createdAt: true,
        taskEntries: { select: { taskId: true, state: true, excludedFromProgress: true } },
        siteVisits: { where: { state: "PLANNED", scheduledAt: { gte: now } }, orderBy: { scheduledAt: "asc" }, take: 1, select: { scheduledAt: true } },
        _count: { select: { drawings: true, documents: true } },
        spaces: { select: { _count: { select: { images: true } } } },
      },
    }),
  ]);
  const boardSteps = steps.map((s) => ({ id: s.id, name: s.name, order: s.order, sectionOrder: s.section?.order ?? -1 }));
  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    clientName: p.clientName,
    clientPhone: p.clientPhone,
    phoneKey: phoneKey(p.clientPhone),
    projectType: p.projectType,
    location: p.location,
    area: p.area,
    publishState: p.publishState,
    pipelineStatus: p.pipelineStatus,
    createdAt: p.createdAt.toISOString(),
    board: boardSummary(boardSteps, p.taskEntries),
    renders: p.spaces.reduce((n, s) => n + s._count.images, 0),
    drawings: p._count.drawings,
    documents: p._count.documents,
    nextVisit: p.siteVisits[0]?.scheduledAt?.toISOString() ?? null,
  }));
}

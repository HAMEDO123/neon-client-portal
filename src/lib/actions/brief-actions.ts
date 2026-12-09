"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/admin-guard";
import { notifyAdmin } from "@/lib/admin-notifications";
import { isSpaceType, SPACE_LABELS } from "@/lib/brief-bank";
import { cleanAnswers, keepPhotos, MAX_PHOTOS, PHOTOS_KEY, photosOf, progressOf, spaceTypeOf, type BriefAnswers } from "@/lib/brief";
import { deleteFile, saveFile } from "@/lib/storage";
import { shownError } from "@/lib/refusal";

// The client style brief (lib/brief.ts). The manager or anyone on the team
// (requireStaff, decided 2026-12-09) writes a brief down and sends its link;
// deleting one, and with it the client's answers, stays the manager's; the client answers through the link, which is the whole of
// their credential — the same arrangement as a project's /p/<token>. So the two
// client actions take the token and nothing else, and find nothing without it.

export type BriefResult = { ok: boolean; message: string; id?: string } | null;

const text = (form: FormData, name: string, most: number) => String(form.get(name) ?? "").trim().slice(0, most);

function newToken(name: string) {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return [slug || "brief", crypto.randomBytes(5).toString("hex")].join("-");
}

/** A new brief for a client: who, which kind of place, and optionally the project it belongs to. */
export async function createBrief(_before: BriefResult, form: FormData): Promise<BriefResult> {
  try {
    await requireStaff();
  } catch {
    return { ok: false, message: "Sign in again to make a brief." };
  }
  const projectId = text(form, "projectId", 40) || null;
  // Picking a project fills the form in the browser; this covers a form sent
  // before that ran, so a brief tied to a project always has its client.
  const project = projectId
    ? await prisma.project.findUnique({ where: { id: projectId }, select: { clientName: true, clientPhone: true } })
    : null;
  if (projectId && !project) return { ok: false, message: "That project is gone. Pick another." };
  const clientName = text(form, "clientName", 120) || project?.clientName.trim().slice(0, 120) || "";
  const clientPhone = text(form, "clientPhone", 40) || project?.clientPhone?.trim().slice(0, 40) || null;
  const spaceType = text(form, "spaceType", 20);
  if (!clientName) return { ok: false, message: "Write the client's name." };
  if (!isSpaceType(spaceType)) return { ok: false, message: "Choose the kind of place." };

  const brief = await prisma.styleBrief.create({
    data: { token: newToken(clientName), clientName, clientPhone, spaceType, projectId },
    select: { id: true },
  });
  revalidatePath("/admin/briefs");
  revalidatePath("/employee/briefs");
  return { ok: true, message: "Brief made. Send the link to the client.", id: brief.id };
}

/** Tie a brief to a project, or untie it. */
export async function linkBrief(id: string, form: FormData) {
  await requireStaff();
  const projectId = String(form.get("projectId") ?? "") || null;
  await prisma.styleBrief.update({ where: { id }, data: { projectId } });
  revalidatePath(`/admin/briefs/${id}`);
  revalidatePath("/admin/briefs");
  revalidatePath(`/employee/briefs/${id}`);
  revalidatePath("/employee/briefs");
}

export async function deleteBrief(id: string) {
  await requireAdmin();
  await prisma.styleBrief.delete({ where: { id } }).catch(() => null);
  revalidatePath("/admin/briefs");
}

/**
 * The client's answers so far, saved as they go so a closed tab loses nothing.
 * Open on purpose: scoped by the token in its own `where`.
 */
export async function saveBriefAnswers(token: string, raw: unknown, step: number): Promise<{ ok: boolean }> {
  const brief = await prisma.styleBrief.findUnique({ where: { token }, select: { id: true, spaceType: true, openedAt: true, answers: true } });
  if (!brief) return { ok: false };
  const answers = keepPhotos(cleanAnswers(spaceTypeOf(brief.spaceType), raw), brief.answers);
  await prisma.styleBrief.update({
    where: { token },
    data: {
      answers,
      step: Number.isFinite(step) ? Math.max(0, Math.min(200, Math.floor(step))) : 0,
      openedAt: brief.openedAt ?? new Date(),
    },
  });
  return { ok: true };
}

/** The client says they are done; the manager is told. Open on purpose: scoped by the token. */
export async function submitBrief(token: string, raw: unknown): Promise<{ ok: boolean }> {
  const brief = await prisma.styleBrief.findUnique({ where: { token } });
  if (!brief) return { ok: false };
  const type = spaceTypeOf(brief.spaceType);
  const answers: BriefAnswers = keepPhotos(cleanAnswers(type, raw), brief.answers);
  const now = new Date();
  await prisma.styleBrief.update({
    where: { token },
    data: { answers, submittedAt: now, openedAt: brief.openedAt ?? now },
  });
  const { done, total } = progressOf(type, answers);
  await notifyAdmin({
    type: "BRIEF",
    title: `${brief.clientName} finished their style brief`,
    message: `${SPACE_LABELS[type].en} · ${done} of ${total} questions answered.`,
    url: `/admin/briefs/${brief.id}`,
    dedupeKey: `BRIEF:${brief.id}:${now.toISOString().slice(0, 16)}`,
  });
  revalidatePath("/admin/briefs");
  revalidatePath(`/admin/briefs/${brief.id}`);
  revalidatePath("/employee/briefs");
  revalidatePath(`/employee/briefs/${brief.id}`);
  return { ok: true };
}

export type BriefPhotos = { ok: boolean; photos?: string[]; message?: string };

/**
 * A picture the client adds on the Pinterest question (asked for 2026-12-09).
 * Open on purpose: scoped by the token in its own `where`, like the answers.
 * At most MAX_PHOTOS, images only (saveFile re-encodes and size-checks them).
 */
export async function addBriefPhoto(token: string, form: FormData): Promise<BriefPhotos> {
  const brief = await prisma.styleBrief.findUnique({ where: { token }, select: { id: true, answers: true } });
  if (!brief) return { ok: false };
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "No picture was chosen." };
  if (photosOf(brief.answers).length >= MAX_PHOTOS) return { ok: false, message: `Up to ${MAX_PHOTOS} pictures.` };

  let url: string;
  try {
    url = (await saveFile(file, `briefs/${brief.id}`, "image")).url;
  } catch (cause) {
    return { ok: false, message: shownError(cause, "That picture could not be saved. Try another one.") };
  }
  // Read again: the answers may have been saved while the picture uploaded.
  const fresh = await prisma.styleBrief.findUnique({ where: { token }, select: { answers: true } });
  const answers = (fresh?.answers ?? {}) as BriefAnswers;
  const photos = [...photosOf(answers), url].slice(0, MAX_PHOTOS);
  await prisma.styleBrief.update({ where: { token }, data: { answers: { ...answers, [PHOTOS_KEY]: photos } } });
  revalidatePath(`/admin/briefs/${brief.id}`);
  revalidatePath(`/employee/briefs/${brief.id}`);
  return { ok: true, photos };
}

/** The client takes back one of their pictures. Open on purpose: scoped by the token. */
export async function removeBriefPhoto(token: string, url: string): Promise<BriefPhotos> {
  const brief = await prisma.styleBrief.findUnique({ where: { token }, select: { id: true, answers: true } });
  if (!brief) return { ok: false };
  const answers = (brief.answers ?? {}) as BriefAnswers;
  const have = photosOf(answers);
  if (!have.includes(url)) return { ok: true, photos: have };
  const photos = have.filter((p) => p !== url);
  await prisma.styleBrief.update({ where: { token }, data: { answers: { ...answers, [PHOTOS_KEY]: photos } } });
  await deleteFile(url).catch(() => null);
  revalidatePath(`/admin/briefs/${brief.id}`);
  revalidatePath(`/employee/briefs/${brief.id}`);
  return { ok: true, photos };
}

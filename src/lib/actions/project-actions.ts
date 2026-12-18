"use server";

import { visibilityFromForm } from "@/lib/secure-share";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { addOnPublish } from "@/lib/portfolio-store";
import { PORTFOLIO_PATH } from "@/lib/portfolio";
import { prisma } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/admin-guard";
import { refreshProject, refreshProjectLists } from "@/lib/project-paths";
import { deleteFile, saveFile } from "@/lib/storage";
import { generateProjectToken } from "@/lib/tokens";
import { generateAccessCode } from "@/lib/client-codes";
import { regenerateAccessCode } from "@/lib/client-access";
import { logActivity } from "@/lib/activity";
import { getTimezone } from "@/lib/settings";
import { dayKeyToDate, todayKey } from "@/lib/time";
import type { PipelineStatus, ProjectStage, PublishState } from "@/generated/prisma/enums";
import { after } from "next/server";
import { clientStageMoved, retireProjectDevices } from "@/lib/client-notice-store";

// Two guards in this file, on purpose.
//
// The team works a project the same way the manager does — editing it,
// publishing it, sending the client their link — so those carry `requireStaff`.
// **Creating and deleting a project do not.** `deleteProject` takes the project
// and every file it holds out of storage for good: the cover, every render,
// every drawing, document, material and piece of furniture. That button is not
// on the project screen at all, so nobody asked for it to be shared, and an
// accidental tap should never be able to reach it.
function refresh(id?: string) {
  refreshProjectLists();
  if (id) refreshProject(id, { layout: true });
}

function optionalDate(value: FormDataEntryValue | null) {
  const str = String(value ?? "");
  return str ? new Date(str) : null;
}

/**
 * Who sold this project and the day it counts for. No seller means no sale, so
 * the date goes with it; a seller with no date counts for today.
 */
async function saleFields(formData: FormData) {
  const soldById = String(formData.get("soldById") ?? "").trim() || null;
  if (!soldById) return { soldById: null, soldOn: null };

  const day = String(formData.get("soldOn") ?? "").trim() || todayKey(await getTimezone());
  return { soldById, soldOn: dayKeyToDate(day) };
}

/**
 * Starts a project.
 *
 * `requireStaff`, like the eleven tabs of a project itself. It was the
 * manager's alone until now for one recorded reason — "it is not on the
 * project screen, so nobody asked for it to be shared" — and the studio has
 * now asked. Deleting one stays the manager's: that takes the project and
 * every file it holds out of storage for good, which is a different kind of
 * act from starting one.
 *
 * The form says which portal it was sent from, because an employee landing on
 * `/admin/projects/<id>` would be turned away by a page they cannot open. A
 * hidden field rather than a bound argument: a form action is handed its
 * FormData first, so binding cannot put anything before it.
 */
export async function createProject(formData: FormData) {
  await requireStaff();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Project name is required.");

  const project = await prisma.project.create({
    data: {
      name,
      token: generateProjectToken(name),
      // The code for the client app, made with the link rather than later: a
      // project the manager cannot hand over is a project half created.
      accessCode: generateAccessCode(),
      clientName: String(formData.get("clientName") ?? ""),
      clientEmail: String(formData.get("clientEmail") ?? "") || null,
      clientPhone: String(formData.get("clientPhone") ?? "") || null,
      location: String(formData.get("location") ?? "") || null,
      area: String(formData.get("area") ?? "") || null,
      projectType: String(formData.get("projectType") ?? "") || null,
      description: String(formData.get("description") ?? "") || null,
      deliveryDate: optionalDate(formData.get("deliveryDate")),
    },
  });

  refresh();
  const portal = formData.get("portal") === "employee" ? "employee" : "admin";
  redirect(`/${portal}/projects/${project.id}`);
}

export async function updateProjectOverview(id: string, formData: FormData) {
  await requireStaff();
  const existing = await prisma.project.findUniqueOrThrow({ where: { id } });
  const coverFile = formData.get("coverImage");
  const removeCover = formData.get("removeCoverImage") === "on";

  let coverImageUrl = existing.coverImageUrl;
  if (coverFile instanceof File && coverFile.size > 0) {
    await deleteFile(existing.coverImageUrl);
    const saved = await saveFile(coverFile, `projects/${id}/cover`, "image");
    coverImageUrl = saved.url;
  } else if (removeCover) {
    await deleteFile(existing.coverImageUrl);
    coverImageUrl = null;
  }

  await prisma.project.update({
    where: { id },
    data: {
      name: String(formData.get("name") ?? existing.name),
      clientName: String(formData.get("clientName") ?? existing.clientName),
      clientEmail: String(formData.get("clientEmail") ?? "") || null,
      clientPhone: String(formData.get("clientPhone") ?? "") || null,
      location: String(formData.get("location") ?? "") || null,
      area: String(formData.get("area") ?? "") || null,
      projectType: String(formData.get("projectType") ?? "") || null,
      description: String(formData.get("description") ?? "") || null,
      deliveryDate: optionalDate(formData.get("deliveryDate")),
      coverImageUrl,
      pipelineStatus: String(formData.get("pipelineStatus") ?? existing.pipelineStatus) as PipelineStatus,
      currentStage: String(formData.get("currentStage") ?? existing.currentStage) as ProjectStage,
      completionPercent: Number(formData.get("completionPercent") ?? existing.completionPercent),
      ...(await saleFields(formData)),
    },
  });

  // The client's app is told when the project moves to another stage.
  const stage = String(formData.get("currentStage") ?? existing.currentStage);
  if (stage !== existing.currentStage) after(() => clientStageMoved(id, stage));

  refresh(id);
}

export async function updateProjectSettings(id: string, formData: FormData) {
  await requireStaff();
  await prisma.project.update({
    where: { id },
    data: visibilityFromForm((name) => formData.get(name) === "on"),
  });
  refresh(id);
}

export async function setPublishState(id: string, state: PublishState) {
  await requireStaff();
  await prisma.project.update({ where: { id }, data: { publishState: state } });
  // Published is on the public portfolio too, the first time (lib/portfolio.ts).
  // The project is published either way: a portfolio that could not be written
  // to is no reason to refuse that.
  if (state === "PUBLISHED") {
    try {
      if (await addOnPublish(id)) {
        revalidatePath(PORTFOLIO_PATH, "layout");
        revalidatePath("/admin/portfolio");
      }
    } catch (cause) {
      console.error("[portfolio] could not add a published project", id, cause);
    }
  }
  refresh(id);
}

export async function logClientNotification(id: string, type: "sent_to_client" | "sent_update") {
  await requireStaff();
  await logActivity(id, type);
}

export async function regenerateProjectLink(id: string) {
  await requireStaff();
  const project = await prisma.project.findUniqueOrThrow({ where: { id } });
  await prisma.project.update({ where: { id }, data: { token: generateProjectToken(project.name) } });
  // The old link signed the client's app in; phones holding it are signed out,
  // so they are not sent notifications for a project they can no longer open.
  await retireProjectDevices(id);
  refresh(id);
}

/**
 * A new code for the client app, which stops the old one working.
 *
 * `requireStaff`, like `regenerateProjectLink` directly above: it is the same
 * act on the same project, in the other shape the credential comes in.
 */
export async function regenerateProjectCode(id: string) {
  await requireStaff();
  const code = await regenerateAccessCode(id);
  refresh(id);
  return code;
}

export async function deleteProject(id: string) {
  await requireAdmin();
  const project = await prisma.project.findUnique({
    where: { id },
    include: { spaces: { include: { images: true } }, drawings: true, documents: true, materials: true, furniture: true },
  });
  if (!project) return;

  await deleteFile(project.coverImageUrl);
  for (const space of project.spaces) {
    for (const image of space.images) {
      await deleteFile(image.imageUrl);
      await deleteFile(image.beforeImageUrl);
    }
  }
  for (const d of project.drawings) await deleteFile(d.fileUrl);
  for (const d of project.documents) await deleteFile(d.fileUrl);
  for (const m of project.materials) await deleteFile(m.imageUrl);
  for (const f of project.furniture) await deleteFile(f.imageUrl);

  await prisma.project.delete({ where: { id } });
  refresh();
  redirect("/admin");
}

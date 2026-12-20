"use server";

import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/admin-guard";
import { deleteFile, saveFile } from "@/lib/storage";
import { refreshProject } from "@/lib/project-paths";
import { after } from "next/server";
import { clientGotFiles } from "@/lib/client-notice-store";
import { fillCoverIfEmpty } from "@/lib/project-cover";

function refresh(projectId: string) {
  refreshProject(projectId, { tab: "gallery" });
}

// A cover is the address of one of the gallery's photos. Deleting that photo
// deletes the file, so a cover still pointing at it draws a broken picture
// (Apartment - Interior Design, 2026-12-19): move it to the gallery's first
// remaining photo, or clear it when none is left.
async function keepCoverAlive(projectId: string, removed: (string | null)[]) {
  const urls = removed.filter((u): u is string => Boolean(u));
  if (!urls.length) return;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { coverImageUrl: true } });
  if (!project?.coverImageUrl || !urls.includes(project.coverImageUrl)) return;
  const next = await prisma.galleryImage.findFirst({
    where: { space: { projectId }, imageUrl: { notIn: urls } },
    orderBy: [{ space: { order: "asc" } }, { order: "asc" }, { createdAt: "asc" }],
    select: { imageUrl: true },
  });
  await prisma.project.update({ where: { id: projectId }, data: { coverImageUrl: next?.imageUrl ?? null } });
}

export async function createSpace(projectId: string, formData: FormData) {
  await requireStaff();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const count = await prisma.gallerySpace.count({ where: { projectId } });
  await prisma.gallerySpace.create({ data: { projectId, name, order: count } });
  refresh(projectId);
}

export async function deleteSpace(projectId: string, id: string) {
  await requireStaff();
  const space = await prisma.gallerySpace.findUnique({ where: { id }, include: { images: true } });
  if (space) {
    for (const image of space.images) {
      await deleteFile(image.imageUrl);
      await deleteFile(image.beforeImageUrl);
    }
  }
  await prisma.gallerySpace.delete({ where: { id } });
  await keepCoverAlive(projectId, space?.images.map((i) => i.imageUrl) ?? []);
  refresh(projectId);
}

export async function addImage(projectId: string, spaceId: string, formData: FormData) {
  await requireStaff();
  const files = formData.getAll("image").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) throw new Error("Select at least one image to upload.");

  const caption = String(formData.get("caption") ?? "") || null;
  const isBeforeAfter = formData.get("isBeforeAfter") === "on";
  const beforeFile = formData.get("beforeImage");
  const compress = formData.get("compress") === "on";

  let count = await prisma.galleryImage.count({ where: { spaceId } });

  if (isBeforeAfter) {
    // Before/after pairing only makes sense for a single "after" image at a time.
    const saved = await saveFile(files[0], `projects/${projectId}/gallery`, "image", compress);
    let beforeImageUrl: string | null = null;
    if (beforeFile instanceof File && beforeFile.size > 0) {
      beforeImageUrl = (await saveFile(beforeFile, `projects/${projectId}/gallery`, "image", compress)).url;
    }
    await prisma.galleryImage.create({
      data: {
        spaceId,
        imageUrl: saved.url,
        caption,
        isBeforeAfter: !!beforeImageUrl,
        beforeImageUrl,
        order: count,
      },
    });
  } else {
    for (const file of files) {
      const saved = await saveFile(file, `projects/${projectId}/gallery`, "image", compress);
      await prisma.galleryImage.create({
        data: { spaceId, imageUrl: saved.url, caption, order: count },
      });
      count += 1;
    }
  }

  await fillCoverIfEmpty(projectId);
  // The client's app is told: once a day per project, however many photos.
  after(() => clientGotFiles(projectId, "photos"));
  refresh(projectId);
}

export async function deleteImage(projectId: string, id: string) {
  await requireStaff();
  const image = await prisma.galleryImage.findUnique({ where: { id } });
  if (image) {
    await deleteFile(image.imageUrl);
    await deleteFile(image.beforeImageUrl);
  }
  await prisma.galleryImage.delete({ where: { id } });
  await keepCoverAlive(projectId, [image?.imageUrl ?? null]);
  refresh(projectId);
}

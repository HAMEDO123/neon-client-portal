"use server";

import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/admin-guard";
import { deleteFile, saveFile } from "@/lib/storage";
import { refreshProject } from "@/lib/project-paths";
import { Refusal } from "@/lib/refusal";
import { after } from "next/server";
import { clientGotDocument } from "@/lib/client-notice-store";

function refresh(projectId: string) {
  refreshProject(projectId, { tab: "documents" });
  // A document filed under "BOQ" is a BOQ file, and the BOQ tab lists those
  // (lib/boq-files.ts) — so adding or removing one here changes that screen too.
  refreshProject(projectId, { tab: "boq" });
  // And the Pricing tab's: a document filed under "Pricing" is its file.
  refreshProject(projectId, { tab: "pricing" });
}

export async function createDocument(projectId: string, formData: FormData) {
  await requireStaff();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Refusal("Select a file to upload.");

  const saved = await saveFile(file, `projects/${projectId}/documents`, "document");
  const count = await prisma.document.count({ where: { projectId } });

  const category = String(formData.get("category") ?? "Other");
  await prisma.document.create({
    data: {
      projectId,
      category,
      title: String(formData.get("title") ?? "Untitled Document"),
      version: String(formData.get("version") ?? "") || null,
      fileUrl: saved.url,
      fileType: saved.fileType,
      fileSize: saved.fileSize,
      order: count,
    },
  });
  after(() => clientGotDocument(projectId, category));
  refresh(projectId);
}

export async function deleteDocument(projectId: string, id: string) {
  await requireStaff();
  const existing = await prisma.document.findUnique({ where: { id } });
  if (existing) await deleteFile(existing.fileUrl);
  await prisma.document.delete({ where: { id } });
  refresh(projectId);
}

import { prisma } from "@/lib/db";

/**
 * A project with no cover takes its first gallery photo as one, by itself
 * (2026-12-20, the owner: «خلي يحط cover photo تلقائي للprojects»). Called
 * after any photo is added; a cover somebody chose is never replaced, since
 * the write only lands while the cover is still empty.
 */
export async function fillCoverIfEmpty(projectId: string) {
  const first = await prisma.galleryImage.findFirst({
    where: { space: { projectId } },
    orderBy: [{ space: { order: "asc" } }, { order: "asc" }, { createdAt: "asc" }],
    select: { imageUrl: true },
  });
  if (!first) return;
  await prisma.project.updateMany({
    where: { id: projectId, OR: [{ coverImageUrl: null }, { coverImageUrl: "" }] },
    data: { coverImageUrl: first.imageUrl },
  });
}

-- CreateEnum
CREATE TYPE "ClientCallOutcome" AS ENUM ('BOOKED', 'NOT_BOOKED');

-- CreateTable
CREATE TABLE "ClientCall" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "deskChatId" TEXT NOT NULL,
    "clientName" TEXT,
    "clientPhone" TEXT NOT NULL,
    "outcome" "ClientCallOutcome",
    "reason" TEXT,
    "visitAt" TIMESTAMP(3),
    "visitPlace" TEXT,
    "answeredAt" TIMESTAMP(3),
    "siteVisitId" TEXT,
    "deskNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientCall_taskId_key" ON "ClientCall"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientCall_siteVisitId_key" ON "ClientCall"("siteVisitId");

-- CreateIndex
CREATE INDEX "ClientCall_deskChatId_createdAt_idx" ON "ClientCall"("deskChatId", "createdAt");

-- AddForeignKey
ALTER TABLE "ClientCall" ADD CONSTRAINT "ClientCall_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "AssignedTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCall" ADD CONSTRAINT "ClientCall_siteVisitId_fkey" FOREIGN KEY ("siteVisitId") REFERENCES "SiteVisit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

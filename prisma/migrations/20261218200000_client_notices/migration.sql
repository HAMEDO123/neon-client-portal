-- CreateEnum
CREATE TYPE "ClientNoticeKind" AS ENUM ('STUDIO', 'MESSAGE', 'APPROVAL', 'PHOTOS', 'DRAWING', 'DOCUMENT', 'STAGE');

-- CreateTable
CREATE TABLE "ClientDevice" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "bundleId" TEXT NOT NULL,
    "sandbox" BOOLEAN NOT NULL DEFAULT false,
    "language" TEXT NOT NULL DEFAULT 'en',
    "appVersion" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "ClientDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientNotice" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "ClientNoticeKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "titleAr" TEXT,
    "bodyAr" TEXT,
    "section" TEXT,
    "broadcastId" TEXT,
    "dedupeKey" TEXT,
    "reached" INTEGER NOT NULL DEFAULT 0,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientDevice_token_key" ON "ClientDevice"("token");

-- CreateIndex
CREATE INDEX "ClientDevice_projectId_active_idx" ON "ClientDevice"("projectId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "ClientNotice_dedupeKey_key" ON "ClientNotice"("dedupeKey");

-- CreateIndex
CREATE INDEX "ClientNotice_projectId_createdAt_idx" ON "ClientNotice"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientNotice_broadcastId_idx" ON "ClientNotice"("broadcastId");

-- AddForeignKey
ALTER TABLE "ClientDevice" ADD CONSTRAINT "ClientDevice_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientNotice" ADD CONSTRAINT "ClientNotice_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

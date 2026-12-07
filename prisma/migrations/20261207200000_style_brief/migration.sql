-- The client's style brief (lib/brief.ts).
ALTER TYPE "AdminNotificationType" ADD VALUE 'BRIEF';

-- CreateTable
CREATE TABLE "StyleBrief" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "clientPhone" TEXT,
    "spaceType" TEXT NOT NULL,
    "projectId" TEXT,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "step" INTEGER NOT NULL DEFAULT 0,
    "openedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StyleBrief_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StyleBrief_token_key" ON "StyleBrief"("token");

-- CreateIndex
CREATE INDEX "StyleBrief_createdAt_idx" ON "StyleBrief"("createdAt");

-- AddForeignKey
ALTER TABLE "StyleBrief" ADD CONSTRAINT "StyleBrief_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

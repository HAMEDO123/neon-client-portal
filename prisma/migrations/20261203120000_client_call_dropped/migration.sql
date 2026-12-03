-- CreateTable
CREATE TABLE "ClientCallDropped" (
    "id" TEXT NOT NULL,
    "deskChatId" TEXT NOT NULL,
    "confirm" BOOLEAN NOT NULL DEFAULT false,
    "clientName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientCallDropped_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientCallDropped_deskChatId_confirm_key" ON "ClientCallDropped"("deskChatId", "confirm");

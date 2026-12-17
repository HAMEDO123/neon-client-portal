-- The monthly plan: one row per job per day, released on its day as an
-- AssignedTask; a plan job is sent back by itself when its proof is short.
CREATE TABLE "PlanTask" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "acceptance" TEXT,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "estimateHours" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanTask_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlanTask_day_idx" ON "PlanTask"("day");
CREATE INDEX "PlanTask_employeeId_day_idx" ON "PlanTask"("employeeId", "day");

ALTER TABLE "PlanTask" ADD CONSTRAINT "PlanTask_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AssignedTask" ADD COLUMN "planTaskId" TEXT;
CREATE UNIQUE INDEX "AssignedTask_planTaskId_key" ON "AssignedTask"("planTaskId");
ALTER TABLE "AssignedTask" ADD CONSTRAINT "AssignedTask_planTaskId_fkey" FOREIGN KEY ("planTaskId") REFERENCES "PlanTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

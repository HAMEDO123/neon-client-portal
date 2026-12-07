-- Wael's day runs eight hours from an early clock-in (owner, 2026-12-07).
ALTER TABLE "Employee" ADD COLUMN "dayFromArrival" BOOLEAN NOT NULL DEFAULT false;

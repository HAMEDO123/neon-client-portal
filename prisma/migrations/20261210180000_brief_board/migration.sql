-- The design-reference board, saved beside the style brief.
ALTER TABLE "StyleBrief" ADD COLUMN "board" JSONB;
ALTER TABLE "StyleBrief" ADD COLUMN "boardAt" TIMESTAMP(3);

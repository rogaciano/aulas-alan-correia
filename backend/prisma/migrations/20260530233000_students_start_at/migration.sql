-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "startAt" TIMESTAMP(3);

-- Backfill
UPDATE "Student"
SET "startAt" = "createdAt"
WHERE "startAt" IS NULL;

-- Default for new rows
ALTER TABLE "Student" ALTER COLUMN "startAt" SET DEFAULT CURRENT_TIMESTAMP;

-- Enforce not null
ALTER TABLE "Student" ALTER COLUMN "startAt" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Student_startAt_idx" ON "Student"("startAt");

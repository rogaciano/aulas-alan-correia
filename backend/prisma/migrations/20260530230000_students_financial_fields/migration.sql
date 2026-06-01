-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "monthlyFeeCents" INTEGER;
ALTER TABLE "Student" ADD COLUMN     "nextDueAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Student_isActive_idx" ON "Student"("isActive");

-- CreateIndex
CREATE INDEX "Student_nextDueAt_idx" ON "Student"("nextDueAt");


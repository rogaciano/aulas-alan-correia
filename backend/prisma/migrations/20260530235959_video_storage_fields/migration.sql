ALTER TABLE "Video" ADD COLUMN "storagePath" TEXT;
ALTER TABLE "Video" ADD COLUMN "originalFilename" TEXT;
ALTER TABLE "Video" ADD COLUMN "mimeType" TEXT;
ALTER TABLE "Video" ADD COLUMN "sizeBytes" INTEGER;
ALTER TABLE "Video" ADD COLUMN "uploadedByUserId" UUID;

CREATE INDEX "Video_uploadedByUserId_idx" ON "Video"("uploadedByUserId");

ALTER TABLE "Video"
ADD CONSTRAINT "Video_uploadedByUserId_fkey"
FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;


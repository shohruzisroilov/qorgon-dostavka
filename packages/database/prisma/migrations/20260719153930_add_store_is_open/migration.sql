-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "isOpen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "openedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Store_neighborhoodId_status_isOpen_idx" ON "Store"("neighborhoodId", "status", "isOpen");

-- DropIndex
DROP INDEX "Monitor_status_idx";

-- DropIndex
DROP INDEX "Monitor_userId_idx";

-- AlterTable
ALTER TABLE "Monitor" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Monitor_active_toCheckOn_idx" ON "Monitor"("active", "toCheckOn");

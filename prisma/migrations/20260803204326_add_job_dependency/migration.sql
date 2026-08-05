-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "dependsOnJobId" TEXT;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_dependsOnJobId_fkey" FOREIGN KEY ("dependsOnJobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

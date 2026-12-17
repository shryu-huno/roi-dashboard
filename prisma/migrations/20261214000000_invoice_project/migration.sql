-- 청구를 프로젝트에 귀속한다(비우면 지금처럼 발행일자로).
-- 영업 관리를 먼저 적용한 DB(로컬)에는 이미 있으므로 있으면 건너뛴다.
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "projectId" TEXT;
CREATE INDEX IF NOT EXISTS "Invoice_projectId_idx" ON "Invoice"("projectId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_projectId_fkey' AND conrelid = '"Invoice"'::regclass) THEN
    ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 프로젝트가 겹치는 주에는 프로젝트마다 한 건씩 쓴다. 빈 값 = 프로젝트를 나누지 않은 기록(지금까지의 기록).
-- 참조 키를 두지 않는다: 프로젝트를 지워도 일지는 남아야 하고, 유일 조건이 NULL 없이 그대로 동작한다.
ALTER TABLE "WeeklyShare" ADD COLUMN IF NOT EXISTS "projectId" TEXT NOT NULL DEFAULT '';
DROP INDEX IF EXISTS "WeeklyShare_weekStart_clientId_createdById_key";
CREATE UNIQUE INDEX IF NOT EXISTS "WeeklyShare_weekStart_clientId_createdById_projectId_key"
  ON "WeeklyShare"("weekStart", "clientId", "createdById", "projectId");

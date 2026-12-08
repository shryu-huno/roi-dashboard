-- 주간 공유 고정메모(ClientFixedNote): 고객사마다 자유 글 1건. 바뀔 때만 고쳐 쓴다.
--
-- 권한(RLS)은 WeeklyShare와 맞춘다.
--  · 읽기: 그 고객사를 볼 수 있는 사람(app_can_see_client).
--  · 쓰기: 그 고객사의 담당자(app_can_write_weekly_share). 작성자 제한이 없어 공동 담당자 누구나 같은 글을 고친다.
--  · DELETE 정책 없음(비우려면 빈 글로 저장). 고객사 삭제 시에는 FK CASCADE로 함께 지워진다.
-- 신규 빈 테이블이라 백필 없음. GRANT는 supabase-roi-app-role.sql의 ALTER DEFAULT PRIVILEGES가 자동 부여.

CREATE TABLE "ClientFixedNote" (
  "id"          TEXT NOT NULL,
  "clientId"    TEXT NOT NULL,
  "content"     TEXT NOT NULL DEFAULT '',
  "updatedById" TEXT,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  "version"     INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "ClientFixedNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientFixedNote_clientId_key" ON "ClientFixedNote"("clientId");
ALTER TABLE "ClientFixedNote" ADD CONSTRAINT "ClientFixedNote_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientFixedNote" ADD CONSTRAINT "ClientFixedNote_updatedById_fkey"
  FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ClientFixedNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClientFixedNote" FORCE ROW LEVEL SECURITY;
CREATE POLICY clientfixednote_select ON "ClientFixedNote" FOR SELECT
  USING (app_can_see_client("ClientFixedNote"."clientId"));
CREATE POLICY clientfixednote_insert ON "ClientFixedNote" FOR INSERT
  WITH CHECK (
    app_can_write_weekly_share("ClientFixedNote"."clientId")
    AND "ClientFixedNote"."updatedById" = current_setting('app.user_id', true)
  );
CREATE POLICY clientfixednote_update ON "ClientFixedNote" FOR UPDATE
  USING (app_can_write_weekly_share("ClientFixedNote"."clientId"))
  WITH CHECK (
    app_can_write_weekly_share("ClientFixedNote"."clientId")
    AND "ClientFixedNote"."updatedById" = current_setting('app.user_id', true)
  );

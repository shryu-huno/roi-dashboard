-- 프로젝트 지정을 시작하기 전의 청구를 발행일자 기준으로 그 고객사의 프로젝트에 귀속한다.
-- 순서: 계약기간에 드는 것(겹치면 시작이 늦은 것) → 발행 전에 끝난 것 중 가장 늦게 끝난 것 → 가장 먼저 시작하는 것.
-- 프로젝트가 없는 고객사의 청구는 비워 둔다. 한 문장이라야 권한 설정(set_config)이 함께 적용된다.
DO $$
BEGIN
  PERFORM set_config('app.user_role', 'SUPER_ADMIN', true), set_config('app.user_id', 'migration', true);
  UPDATE "Invoice" i SET "projectId" = (
    SELECT p."id" FROM "Project" p
    WHERE p."clientId" = i."clientId" AND p."deletedAt" IS NULL
    ORDER BY
      CASE
        WHEN (p."contractStart" IS NULL OR p."contractStart"::date <= i."issueDate"::date)
         AND (p."contractEnd" IS NULL OR p."contractEnd"::date >= i."issueDate"::date) THEN 0
        WHEN p."contractStart" IS NULL OR p."contractStart"::date <= i."issueDate"::date THEN 1
        ELSE 2
      END,
      CASE WHEN p."contractEnd"::date < i."issueDate"::date THEN p."contractEnd" END DESC NULLS LAST,
      CASE WHEN p."contractStart"::date <= i."issueDate"::date THEN p."contractStart" END DESC NULLS LAST,
      p."contractStart" ASC,
      p."createdAt" DESC
    LIMIT 1
  )
  WHERE i."projectId" IS NULL;
END $$;

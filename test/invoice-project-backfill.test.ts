import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { withRLS } from "@/lib/rls";
import { createClient } from "@/lib/data/clients";
import { createProject } from "@/lib/data/projects";

const ADMIN = { userId: "seed-admin", role: "SUPER_ADMIN" as const };
const sql = () => readFileSync("prisma/migrations/20261214000001_invoice_project_backfill/migration.sql", "utf8");
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("도입 전 청구를 계약기간으로 프로젝트에 귀속", () => {
  beforeEach(async () => {
    await withRLS(ADMIN, async (tx) => { await tx.invoice.deleteMany(); await tx.client.deleteMany(); });
  });

  it("기간에 드는 것 → 겹치면 시작이 늦은 것 → 끝난 뒤 발행은 직전 것 → 시작 전 발행은 첫 것, 이미 지정한 것은 그대로", async () => {
    const c = (await createClient(ADMIN, { name: "A사" })).id;
    const mk = async (name: string, start: string, end: string) =>
      (await createProject(ADMIN, c, { name, contractStart: d(start), contractEnd: d(end), pmIds: [] })).id;
    const first = await mk("25", "2025-01-01", "2025-12-31");
    const main = await mk("26", "2026-01-01", "2026-12-31");
    const extra = await mk("추가", "2026-06-01", "2026-09-30");
    const bare = (await createClient(ADMIN, { name: "프로젝트 없음" })).id;
    const inv = (note: string, issue: string, clientId = c, projectId: string | null = null) =>
      withRLS(ADMIN, (tx) => tx.invoice.create({ data: { clientId, projectId, amount: 1, issueDate: d(issue), note } }));
    await inv("안", "2025-03-10");
    await inv("마지막 날", "2025-12-31");
    await inv("겹침", "2026-07-10");
    await inv("끝난 뒤", "2027-02-01");
    await inv("시작 전", "2024-11-01");
    await inv("지정됨", "2025-03-10", c, main);
    await inv("없음", "2026-03-10", bare);

    await prisma.$executeRawUnsafe(sql()); // 마이그레이션은 사용자 컨텍스트 없이 실행된다

    const rows = await withRLS(ADMIN, (tx) => tx.invoice.findMany());
    expect(Object.fromEntries(rows.map((r) => [r.note, r.projectId]))).toEqual({
      "안": first, "마지막 날": first, "겹침": extra, "끝난 뒤": main, "시작 전": first, "지정됨": main, "없음": null,
    });
  });
});

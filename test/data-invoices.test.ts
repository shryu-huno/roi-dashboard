import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { withRLS } from "@/lib/rls";
import { listInvoices, createInvoice, updateInvoice, deleteInvoice, markInvoicePaid, listProjectOptions } from "@/lib/data/invoices";
import { mkClient } from "./factories";

const ADMIN = { userId: "seed-admin", role: "SUPER_ADMIN" as const };

async function reset() {
  await withRLS(ADMIN, async (tx) => {
    await tx.invoice.deleteMany();
    await tx.client.deleteMany();
  });
  await prisma.user.deleteMany();
}

describe("invoices data layer", () => {
  let pmA: string, pmB: string, clientA: string, clientB: string;
  beforeEach(async () => {
    await reset();
    pmA = (await prisma.user.create({ data: { email: "pma@huno.kr", name: "PM A", role: "PM", status: "ACTIVE" } })).id;
    pmB = (await prisma.user.create({ data: { email: "pmb@huno.kr", name: "PM B", role: "PM", status: "ACTIVE" } })).id;
    clientA = (await mkClient(ADMIN, { name: "A사", pmIds: [pmA] })).id;
    clientB = (await mkClient(ADMIN, { name: "B사", pmIds: [pmB] })).id;
    await withRLS(ADMIN, (tx) => tx.client.update({ where: { id: clientA }, data: { businessType: "휴노" } }));
  });

  it("createInvoice + listInvoices returns an enriched row (client·사업자구분·담당PM)", async () => {
    await createInvoice(ADMIN, { clientId: clientA, amount: 33000, issueDate: new Date("2026-03-10"), note: "3월분" });
    const rows = await listInvoices(ADMIN);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      clientName: "A사",
      businessType: "휴노",
      pmLabel: "PM A",
      amount: 33000,
      note: "3월분",
      paidDate: null,
    });
  });

  it("updateInvoice는 입금일자를 고치거나(null이면 미입금) 안 주면 그대로 둔다", async () => {
    const input = { clientId: clientA, amount: 10000, issueDate: new Date("2026-03-10") };
    await createInvoice(ADMIN, input);
    const id = (await listInvoices(ADMIN))[0].id;
    await markInvoicePaid(ADMIN, id, new Date("2026-04-01"));
    const paid = async () => (await listInvoices(ADMIN))[0].paidDate;

    await updateInvoice(ADMIN, id, input);
    expect(await paid()).toEqual(new Date("2026-04-01"));
    await updateInvoice(ADMIN, id, { ...input, paidDate: new Date("2026-04-05") });
    expect(await paid()).toEqual(new Date("2026-04-05"));
    await updateInvoice(ADMIN, id, { ...input, paidDate: null });
    expect(await paid()).toBeNull();
  });

  it("markInvoicePaid records the deposit date", async () => {
    await createInvoice(ADMIN, { clientId: clientA, amount: 10000, issueDate: new Date("2026-03-10") });
    const id = (await listInvoices(ADMIN))[0].id;
    const res = await markInvoicePaid(ADMIN, id, new Date("2026-04-01"));
    expect(res.ok).toBe(true);
    const row = (await listInvoices(ADMIN))[0];
    expect(row.paidDate?.toISOString().slice(0, 10)).toBe("2026-04-01");
  });

  it("updateInvoice changes amount/note in place", async () => {
    await createInvoice(ADMIN, { clientId: clientA, amount: 10000, issueDate: new Date("2026-03-10"), note: "old" });
    const id = (await listInvoices(ADMIN))[0].id;
    await updateInvoice(ADMIN, id, { clientId: clientA, amount: 44000, issueDate: new Date("2026-03-10"), note: "new" });
    const row = (await listInvoices(ADMIN))[0];
    expect(row).toMatchObject({ amount: 44000, note: "new" });
  });

  it("deleteInvoice removes the row", async () => {
    await createInvoice(ADMIN, { clientId: clientA, amount: 10000, issueDate: new Date("2026-03-10") });
    const id = (await listInvoices(ADMIN))[0].id;
    await deleteInvoice(ADMIN, id);
    expect(await listInvoices(ADMIN)).toHaveLength(0);
  });

  it("PM A cannot see PM B's invoice (RLS)", async () => {
    await createInvoice(ADMIN, { clientId: clientB, amount: 9000, issueDate: new Date("2026-03-10") });
    const rows = await listInvoices({ userId: pmA, role: "PM" });
    expect(rows).toHaveLength(0);
  });

  it("PM A cannot create an invoice on PM B's client (WITH CHECK → ok:false)", async () => {
    const res = await createInvoice({ userId: pmA, role: "PM" }, { clientId: clientB, amount: 1000, issueDate: new Date("2026-03-10") });
    expect(res.ok).toBe(false);
    expect(await listInvoices(ADMIN)).toHaveLength(0);
  });
});

describe("청구에 프로젝트 지정", () => {
  let pm: string, clientA: string, clientB: string, projA: string, projB: string;
  beforeEach(async () => {
    await reset();
    pm = (await prisma.user.create({ data: { email: "pmp@huno.kr", name: "PM P", role: "PM", status: "ACTIVE" } })).id;
    clientA = (await mkClient(ADMIN, { name: "A사", pmIds: [pm] })).id;
    clientB = (await mkClient(ADMIN, { name: "B사", pmIds: [pm] })).id;
    projA = (await withRLS(ADMIN, (tx) => tx.project.findFirstOrThrow({ where: { clientId: clientA } }))).id;
    projB = (await withRLS(ADMIN, (tx) => tx.project.findFirstOrThrow({ where: { clientId: clientB } }))).id;
  });
  const base = { amount: 1000, issueDate: new Date("2026-03-10") };

  it("프로젝트를 골라 저장하면 목록에 프로젝트 이름이 나온다", async () => {
    await withRLS(ADMIN, (tx) => tx.project.update({ where: { id: projA }, data: { name: "2026 EAP" } }));
    expect(await createInvoice(ADMIN, { clientId: clientA, projectId: projA, ...base })).toEqual({ ok: true });
    const [row] = await listInvoices(ADMIN);
    expect(row).toMatchObject({ projectId: projA, projectLabel: "2026 EAP" });
  });

  it("고르지 않으면 비워 둔다(발행일자로 계약기간에 귀속)", async () => {
    await createInvoice(ADMIN, { clientId: clientA, ...base });
    expect((await listInvoices(ADMIN))[0]).toMatchObject({ projectId: null, projectLabel: null });
  });

  it("다른 고객사의 프로젝트는 저장하지 않는다", async () => {
    const r = await createInvoice(ADMIN, { clientId: clientA, projectId: projB, ...base });
    expect(r.ok).toBe(false);
    expect(await listInvoices(ADMIN)).toHaveLength(0);
  });

  it("고칠 때도 같은 고객사 프로젝트만 되고, 안 주면 그대로, null이면 지운다", async () => {
    await createInvoice(ADMIN, { clientId: clientA, projectId: projA, ...base });
    const id = (await listInvoices(ADMIN))[0].id;
    expect((await updateInvoice(ADMIN, id, { clientId: clientA, projectId: projB, ...base })).ok).toBe(false);
    await updateInvoice(ADMIN, id, { clientId: clientA, ...base, amount: 2000 });
    expect((await listInvoices(ADMIN))[0].projectId).toBe(projA);
    await updateInvoice(ADMIN, id, { clientId: clientA, projectId: null, ...base });
    expect((await listInvoices(ADMIN))[0].projectId).toBeNull();
    // 고객사를 바꾸면 이전 프로젝트는 맞지 않아 거부
    await updateInvoice(ADMIN, id, { clientId: clientA, projectId: projA, ...base });
    expect((await updateInvoice(ADMIN, id, { clientId: clientB, projectId: projA, ...base })).ok).toBe(false);
  });

  it("고객사 프로젝트 선택지는 보관되지 않은 프로젝트만 최근 계약 순으로", async () => {
    await withRLS(ADMIN, (tx) => tx.project.create({ data: { clientId: clientA, name: "보관됨", deletedAt: new Date() } }));
    const opts = await listProjectOptions(ADMIN, [clientA, clientB]);
    expect(opts[clientA].map((p) => p.id)).toEqual([projA]);
    expect(opts[clientB].map((p) => p.id)).toEqual([projB]);
  });
});

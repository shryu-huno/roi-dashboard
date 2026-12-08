import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { withRLS, type RlsContext } from "@/lib/rls";
import { loadFixedNotes, saveFixedNote } from "@/lib/data/fixed-note";
import { fixedNoteSchema } from "@/lib/validation/schemas";
import { mkClient } from "./factories";

const ROOT: RlsContext = { userId: "seed-admin", role: "SUPER_ADMIN" };

let pmA: string, pmB: string, adminId: string;
let c1: string, c2: string;
let ctxA: RlsContext, ctxB: RlsContext, ctxC: RlsContext, ctxLeader: RlsContext, ctxAdminT1: RlsContext, ctxAdminT2: RlsContext;
let ctxSuper: RlsContext, ctxSettle: RlsContext;

const rowOf = (clientId: string) => withRLS(ROOT, (tx) => tx.clientFixedNote.findUnique({ where: { clientId } }));
const save = (ctx: RlsContext, content: string, version: number | null = null, clientId = c1) =>
  saveFixedNote(ctx, { clientId, content, version });

beforeEach(async () => {
  await withRLS(ROOT, async (tx) => {
    await tx.$executeRawUnsafe('TRUNCATE TABLE "WeeklyShare", "WeeklyOtherWork", "ClientFixedNote"');
    await tx.monthlyPerformance.deleteMany();
    await tx.task.deleteMany();
    await tx.client.deleteMany();
    await tx.team.deleteMany();
  });
  await prisma.user.deleteMany();
  const teamT1 = (await withRLS(ROOT, (tx) => tx.team.create({ data: { name: "T1" } }))).id;
  const teamT2 = (await withRLS(ROOT, (tx) => tx.team.create({ data: { name: "T2" } }))).id;
  const mk = (email: string, role: "PM" | "ADMIN" | "PART_LEADER" | "SUPER_ADMIN" | "SETTLEMENT", extra: object = {}) =>
    prisma.user.create({ data: { email, name: email.split("@")[0], role, status: "ACTIVE", ...extra } }).then((u) => u.id);
  const leader = await mk("leader@huno.kr", "PART_LEADER", { teamId: teamT1 });
  pmA = await mk("pma@huno.kr", "PM", { teamId: teamT1, partLeaderId: leader });
  pmB = await mk("pmb@huno.kr", "PM", { teamId: teamT1 });
  const pmC = await mk("pmc@huno.kr", "PM", { teamId: teamT2 });
  adminId = await mk("admt1@huno.kr", "ADMIN", { teamId: teamT1 });
  const adminT2 = await mk("admt2@huno.kr", "ADMIN", { teamId: teamT2 });
  ctxA = { userId: pmA, role: "PM", teamId: teamT1 };
  ctxB = { userId: pmB, role: "PM", teamId: teamT1 };
  ctxC = { userId: pmC, role: "PM", teamId: teamT2 };
  ctxLeader = { userId: leader, role: "PART_LEADER", teamId: teamT1 };
  ctxAdminT1 = { userId: adminId, role: "ADMIN", teamId: teamT1 };
  ctxAdminT2 = { userId: adminT2, role: "ADMIN", teamId: teamT2 };
  ctxSuper = { userId: await mk("super@huno.kr", "SUPER_ADMIN"), role: "SUPER_ADMIN" };
  ctxSettle = { userId: await mk("settle@huno.kr", "SETTLEMENT"), role: "SETTLEMENT" };
  // C1은 PM A·B 공동 담당, C2는 PM C 담당.
  c1 = (await mkClient(ROOT, { name: "C1", pmIds: [pmA, pmB] })).id;
  c2 = (await mkClient(ROOT, { name: "C2", pmIds: [pmC] })).id;
});

describe("saveFixedNote — 저장", () => {
  it("담당 PM이 처음 저장하면 version 1이고 앞뒤 공백만 지우며 줄바꿈은 유지한다", async () => {
    const res = await save(ctxA, "  첫 줄\n둘째 줄  ");
    expect(res).toMatchObject({ ok: true, note: { content: "첫 줄\n둘째 줄", version: 1, updatedByName: "pma" } });
    expect((await rowOf(c1))!.updatedById).toBe(pmA);
  });

  it("공동 담당 PM도 같은 글 하나를 고치고 version이 오른다", async () => {
    await save(ctxA, "처음");
    const res = await save(ctxB, "B가 수정", 1);
    expect(res).toMatchObject({ ok: true, note: { content: "B가 수정", version: 2, updatedByName: "pmb" } });
    expect(await withRLS(ROOT, (tx) => tx.clientFixedNote.count())).toBe(1);
  });

  it("내용이 같으면 version과 최종 수정자를 바꾸지 않는다", async () => {
    await save(ctxA, "처음");
    const res = await save(ctxB, "처음", 1);
    expect(res).toMatchObject({ ok: true, note: { version: 1, updatedByName: "pma" } });
  });

  it("새 글이 비어 있으면 만들지 않고, 있던 글을 비우면 빈 글로 남는다", async () => {
    expect(await save(ctxA, "   ")).toEqual({ ok: true, note: null });
    expect(await rowOf(c1)).toBeNull();
    await save(ctxA, "처음");
    expect(await save(ctxA, "", 1)).toMatchObject({ ok: true, note: { content: "", version: 2 } });
  });
});

describe("saveFixedNote — 동시 수정", () => {
  it("낡은 version으로 저장하면 덮어쓰지 않고 먼저 저장된 글을 알려 준다", async () => {
    await save(ctxA, "처음");
    await save(ctxB, "B가 먼저", 1);
    const res = await save(ctxA, "A가 나중", 1);
    expect(res).toMatchObject({ ok: false, reason: "CONFLICT", note: { content: "B가 먼저", version: 2, updatedByName: "pmb" } });
    expect((await rowOf(c1))!.content).toBe("B가 먼저");
  });

  it("글이 없을 때 열어 둔 화면(version null)도 그 사이 생긴 글을 덮어쓰지 않는다", async () => {
    await save(ctxB, "B가 먼저");
    expect(await save(ctxA, "A가 나중")).toMatchObject({ ok: false, reason: "CONFLICT", note: { content: "B가 먼저" } });
  });
});

describe("권한", () => {
  it("담당이 아니면 PM·관리자·정산담당 모두 저장할 수 없다", async () => {
    for (const ctx of [ctxC, ctxLeader, ctxAdminT1, ctxSuper, ctxSettle]) {
      expect(await save(ctx, "몰래")).toEqual({ ok: false, reason: "NOT_ASSIGNED" });
    }
    expect(await rowOf(c1)).toBeNull();
  });

  it("관리자도 담당자로 배정돼 있으면 저장할 수 있다", async () => {
    await withRLS(ROOT, (tx) => tx.clientManager.create({ data: { clientId: c1, userId: adminId } }));
    expect(await save(ctxAdminT1, "관리자 작성")).toMatchObject({ ok: true, note: { version: 1 } });
  });

  it("DB(RLS)도 담당이 아닌 사람의 입력·수정을 막는다", async () => {
    await expect(
      withRLS(ctxSuper, (tx) => tx.clientFixedNote.create({ data: { clientId: c1, content: "x", updatedById: ctxSuper.userId } })),
    ).rejects.toThrow();
    await save(ctxA, "처음");
    const { count } = await withRLS(ctxC, (tx) => tx.clientFixedNote.updateMany({ where: { clientId: c1 }, data: { content: "x" } }));
    expect(count).toBe(0);
  });

  it("읽기는 그 고객사를 볼 수 있는 사람만", async () => {
    await save(ctxA, "공유 글");
    for (const ctx of [ctxA, ctxB, ctxLeader, ctxAdminT1, ctxSuper, ctxSettle]) {
      expect((await loadFixedNotes(ctx, [c1])).notes[c1]?.content).toBe("공유 글");
    }
    for (const ctx of [ctxC, ctxAdminT2]) expect((await loadFixedNotes(ctx, [c1])).notes).toEqual({});
  });

  it("쓸 수 있는 고객사 목록은 본인이 담당자인 곳뿐이다", async () => {
    expect((await loadFixedNotes(ctxA, [c1, c2])).writableIds).toEqual([c1]);
    expect((await loadFixedNotes(ctxSuper, [c1, c2])).writableIds).toEqual([]);
  });
});

describe("삭제", () => {
  it("고객사를 지우면 글도 지워지고, 수정한 계정을 지우면 글은 남는다", async () => {
    await save(ctxA, "처음");
    await prisma.user.delete({ where: { id: pmA } });
    expect((await rowOf(c1))!).toMatchObject({ content: "처음", updatedById: null });
    await withRLS(ROOT, (tx) => tx.client.delete({ where: { id: c1 } }));
    expect(await rowOf(c1)).toBeNull();
  });
});

describe("fixedNoteSchema", () => {
  it("고객사 id와 version(없으면 null)을 요구한다", () => {
    expect(fixedNoteSchema.safeParse({ clientId: "c", content: "", version: null }).success).toBe(true);
    expect(fixedNoteSchema.safeParse({ clientId: "", content: "", version: null }).success).toBe(false);
    expect(fixedNoteSchema.safeParse({ clientId: "c", content: "x", version: 0 }).success).toBe(false);
  });
});

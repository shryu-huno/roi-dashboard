import type { Prisma } from "@prisma/client";
import { withRLS, type RlsContext } from "@/lib/rls";
import { canWriteWeeklyShare } from "@/lib/auth/rbac";

// 주간 공유 고정메모: 고객사당 1건의 자유 글. 주차 일지와 따로 저장한다.

export type FixedNoteView = {
  content: string;
  version: number;
  updatedByName: string | null;
  updatedAt: string;
};

export type FixedNoteInput = {
  clientId: string;
  content: string;
  version: number | null; // 화면이 불러온 시점의 version. 글이 없었으면 null
};

export type FixedNoteResult =
  | { ok: true; note: FixedNoteView | null }
  | { ok: false; reason: "NOT_ASSIGNED" }
  | { ok: false; reason: "CONFLICT"; note: FixedNoteView }; // note = 먼저 저장된 글

const include = { updatedBy: { select: { name: true, email: true } } } as const;

function toView(r: Prisma.ClientFixedNoteGetPayload<{ include: typeof include }>): FixedNoteView {
  return {
    content: r.content,
    version: r.version,
    updatedByName: r.updatedBy ? r.updatedBy.name ?? r.updatedBy.email : null,
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** 고객사들의 고정메모와, 그중 보는 사람이 고칠 수 있는(담당) 고객사. 읽기 범위는 RLS가 정한다. */
export function loadFixedNotes(
  ctx: RlsContext,
  clientIds: string[],
): Promise<{ notes: Record<string, FixedNoteView>; writableIds: string[] }> {
  return withRLS(ctx, async (tx) => {
    const rows = await tx.clientFixedNote.findMany({ where: { clientId: { in: clientIds } }, include });
    const assigned = canWriteWeeklyShare(ctx.role)
      ? await tx.clientManager.findMany({ where: { userId: ctx.userId, clientId: { in: clientIds } }, select: { clientId: true } })
      : [];
    return {
      notes: Object.fromEntries(rows.map((r) => [r.clientId, toView(r)])),
      writableIds: assigned.map((a) => a.clientId),
    };
  });
}

/**
 * 고정메모 저장. 담당자만 쓸 수 있고(DB RLS도 막는다), 그 사이 누가 먼저 고쳤으면 덮어쓰지 않는다.
 * 내용이 같으면 아무것도 바꾸지 않는다. 앞뒤 공백은 지우고 줄바꿈은 유지한다.
 */
export function saveFixedNote(ctx: RlsContext, input: FixedNoteInput): Promise<FixedNoteResult> {
  return withRLS(ctx, async (tx) => {
    const { clientId, version } = input;
    const assigned =
      canWriteWeeklyShare(ctx.role) &&
      !!(await tx.clientManager.findFirst({ where: { userId: ctx.userId, clientId }, select: { clientId: true } }));
    if (!assigned) return { ok: false, reason: "NOT_ASSIGNED" };

    const content = input.content.trim();
    const find = () => tx.clientFixedNote.findUnique({ where: { clientId }, include });
    const existing = await find();

    if (!existing) {
      if (!content) return { ok: true, note: null };
      // 다른 사람이 그 사이 먼저 만들었으면 삽입이 건너뛰어져 count=0 → 충돌.
      const { count } = await tx.clientFixedNote.createMany({
        data: [{ clientId, content, updatedById: ctx.userId }],
        skipDuplicates: true,
      });
      const note = toView((await find())!);
      return count === 1 ? { ok: true, note } : { ok: false, reason: "CONFLICT", note };
    }

    if (existing.content === content) return { ok: true, note: toView(existing) };
    // version 조건이 안 맞으면(낡은 화면·동시 저장) 한 줄도 고치지 않는다.
    const { count } = await tx.clientFixedNote.updateMany({
      where: { clientId, version: version ?? 0 },
      data: { content, updatedById: ctx.userId, version: { increment: 1 } },
    });
    const note = toView((await find())!);
    return count === 1 ? { ok: true, note } : { ok: false, reason: "CONFLICT", note };
  });
}

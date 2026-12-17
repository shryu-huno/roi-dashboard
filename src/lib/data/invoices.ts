import { withRLS, type RlsContext } from "@/lib/rls";
import { prisma } from "@/lib/db";
import type { ActionState } from "@/lib/action-state";
import { projectOptions, type ProjectOption } from "@/lib/project-pick";
import { kstToday } from "@/lib/week";

export type InvoiceInput = {
  clientId: string;
  amount: number; // VAT 포함(gross)
  issueDate: Date;
  note?: string | null;
  paidDate?: Date | null; // 수정할 때만. undefined면 그대로, null이면 입금 취소(미입금)
  projectId?: string | null; // 귀속 프로젝트. 같은 고객사 것만. 수정할 때 undefined면 그대로, null이면 지움(발행일자로 귀속)
};

const PROJECT_MISMATCH = "고객사에 속하지 않는 프로젝트예요.";

// 프로젝트가 그 고객사의 보관되지 않은 프로젝트인지 확인한다.
async function projectBelongs(tx: Parameters<Parameters<typeof withRLS>[1]>[0], clientId: string, projectId: string) {
  return !!(await tx.project.findFirst({ where: { id: projectId, clientId, deletedAt: null }, select: { id: true } }));
}

export type { ProjectOption };

// 고객사별 프로젝트 선택지(보관 제외). 첫 번째가 기본 선택(가장 최근에 시작한 것). 청구 입력 화면이 쓴다.
export async function listProjectOptions(ctx: RlsContext, clientIds: string[]): Promise<Record<string, ProjectOption[]>> {
  const rows = clientIds.length
    ? await withRLS(ctx, (tx) =>
        tx.project.findMany({
          where: { clientId: { in: clientIds }, deletedAt: null },
          select: { id: true, clientId: true, name: true, contractStart: true, contractEnd: true, createdAt: true },
        }),
      )
    : [];
  const today = kstToday();
  return Object.fromEntries(clientIds.map((id) => [id, projectOptions(rows.filter((r) => r.clientId === id), today)]));
}

// 청구 리스트 한 행. 입력값 + 고객사에서 파생한 사업자 구분·담당 PM.
export type InvoiceRow = {
  id: string;
  clientId: string;
  clientName: string;
  businessType: string | null;
  pmLabel: string; // 담당 PM(쉼표 결합), 없으면 "미배정"
  amount: number;
  issueDate: Date;
  note: string | null;
  paidDate: Date | null;
  projectId: string | null;
  projectLabel: string | null; // 지정한 프로젝트가 없으면 null
};

// 접근 가능한 전체 청구를 최신순(등록순)으로. 담당 PM 이름은 getClientSummaries와 동일하게
// 전역 prisma.user로 해결한다(User는 roi_app 전면 허용 정책이라 조회 가능).
export async function listInvoices(ctx: RlsContext): Promise<InvoiceRow[]> {
  const invoices = await withRLS(ctx, (tx) =>
    tx.invoice.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        client: { select: { name: true, businessType: true, managers: { select: { userId: true } } } },
        project: { select: { name: true } },
      },
    }),
  );

  const pmIds = [...new Set(invoices.flatMap((iv) => iv.client.managers.map((m) => m.userId)))];
  const users = pmIds.length ? await prisma.user.findMany({ where: { id: { in: pmIds } } }) : [];
  const labelById = new Map(users.map((u) => [u.id, u.name ?? u.email]));

  return invoices.map((iv) => {
    const labels = iv.client.managers
      .map((m) => labelById.get(m.userId) ?? "(알 수 없음)")
      .sort((a, b) => a.localeCompare(b, "ko"));
    return {
      id: iv.id,
      clientId: iv.clientId,
      clientName: iv.client.name,
      businessType: iv.client.businessType,
      pmLabel: labels.length ? labels.join(", ") : "미배정",
      amount: iv.amount,
      issueDate: iv.issueDate,
      note: iv.note,
      paidDate: iv.paidDate,
      projectId: iv.projectId,
      projectLabel: iv.project?.name ?? null,
    };
  });
}

export async function createInvoice(ctx: RlsContext, input: InvoiceInput): Promise<ActionState> {
  // 배정되지 않은 고객사면 WITH CHECK(app_can_see_client) 위반으로 INSERT가 막힌다.
  try {
    const mismatch = await withRLS(ctx, async (tx) => {
      if (input.projectId && !(await projectBelongs(tx, input.clientId, input.projectId))) return true;
      await tx.invoice.create({
        data: { clientId: input.clientId, amount: input.amount, issueDate: input.issueDate, note: input.note ?? null, projectId: input.projectId ?? null },
      });
      return false;
    });
    if (mismatch) return { ok: false, error: PROJECT_MISMATCH };
  } catch {
    return { ok: false, error: "청구를 저장할 수 없거나 권한이 없어요." };
  }
  return { ok: true };
}

export async function updateInvoice(ctx: RlsContext, id: string, input: InvoiceInput): Promise<ActionState> {
  const result = await withRLS(ctx, async (tx) => {
    if (input.projectId && !(await projectBelongs(tx, input.clientId, input.projectId))) return "MISMATCH" as const;
    // 프로젝트를 안 보냈는데 고객사가 바뀌면 이전 고객사의 프로젝트는 지운다
    const moved = input.projectId === undefined && !!(await tx.invoice.findFirst({ where: { id, NOT: { clientId: input.clientId } }, select: { id: true } }));
    return tx.invoice.updateMany({
      where: { id },
      data: {
        clientId: input.clientId, amount: input.amount, issueDate: input.issueDate, note: input.note ?? null, paidDate: input.paidDate,
        // 고객사가 바뀌었는데 프로젝트를 안 보내면 이전 고객사 프로젝트가 남지 않게 지운다
        ...(input.projectId !== undefined ? { projectId: input.projectId } : moved ? { projectId: null } : {}),
      },
    });
  });
  if (result === "MISMATCH") return { ok: false, error: PROJECT_MISMATCH };
  if (result.count === 0) return { ok: false, error: "청구를 찾을 수 없거나 권한이 없어요." };
  return { ok: true };
}

export async function deleteInvoice(ctx: RlsContext, id: string): Promise<ActionState> {
  const result = await withRLS(ctx, (tx) => tx.invoice.deleteMany({ where: { id } }));
  if (result.count === 0) return { ok: false, error: "청구를 찾을 수 없거나 권한이 없어요." };
  return { ok: true };
}

// 입금 확인: 입금일자를 기록한다. RLS로 접근 불가면 count 0 → ok:false.
export async function markInvoicePaid(ctx: RlsContext, id: string, paidDate: Date): Promise<ActionState> {
  const result = await withRLS(ctx, (tx) => tx.invoice.updateMany({ where: { id }, data: { paidDate } }));
  if (result.count === 0) return { ok: false, error: "청구를 찾을 수 없거나 권한이 없어요." };
  return { ok: true };
}

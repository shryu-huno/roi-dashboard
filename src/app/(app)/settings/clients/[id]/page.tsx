import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { pmCandidateScope } from "@/lib/auth/pm-scope";
import { getRlsContext } from "@/lib/context";
import { getClient } from "@/lib/data/clients";
import { listProjects } from "@/lib/data/projects";
import { listClientMemos } from "@/lib/data/clientMemos";
import { prisma } from "@/lib/db";
import { EditClientForm } from "./EditClientForm";
import { NewProjectForm } from "./NewProjectForm";
import { ProjectCard } from "./ProjectCard";
import { ClientMemoSection } from "./ClientMemoSection";
import { ManualButton } from "../ManualButton";
import { deriveProjectName } from "@/lib/clients/summary-view";
import { effectiveClientStatus, effectiveProjectStatus } from "@/lib/clients/status";
import { formatDateTime } from "@/lib/format";

function toDateInput(d: Date | null): string {
  return d ? d.toISOString().slice(0, 10) : "";
}

export default async function SettingsClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRole("PM");
  const isPm = user.role === "PM";
  const ctx = getRlsContext(user);
  const client = await getClient(ctx, id);
  if (!client) notFound();
  const [projects, memos, pms] = await Promise.all([
    listProjects(ctx, id),
    listClientMemos(ctx, id),
    // 담당 PM 후보: PM·팀 관리자·파트장 중 활성 사용자. 팀에 소속된 최고관리자도 후보에 포함한다
    // (전체 접근은 유지하되 특정 팀의 PM 역할을 겸하는 예외 계정). 팀 관리자는 자기 팀, 파트장은
    // 자기 소속 PM만 후보로 노출한다(ClientManager/ProjectManager RLS WITH CHECK의 스코프 제약에 더한 서버측 방어).
    prisma.user.findMany({
      where: {
        status: "ACTIVE",
        OR: [
          { role: { in: ["PM", "ADMIN", "PART_LEADER"] } },
          { role: "SUPER_ADMIN", teamId: { not: null } },
        ],
        ...pmCandidateScope(user),
      },
      orderBy: { name: "asc" },
    }),
  ]);
  const pmOptions = pms
    .map((p) => ({ id: p.id, label: p.name ?? p.email }))
    .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  // 고객사 담당 PM(ClientManager)을 새 프로젝트 폼의 기본 선택값으로 사용한다.
  const clientPmIds = client.managers.map((m) => m.userId);

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-xl font-semibold">{client.name} — 프로젝트 설정</h1>
        <ManualButton kind="project-detail" />
      </div>
      <EditClientForm
        client={{
          id: client.id,
          name: client.name,
          // 프로젝트가 모두 만료되면 고객사 상태도 계약만료로 표시한다.
          status: effectiveClientStatus(client.status, projects),
          businessType: client.businessType,
          industry: client.industry,
        }}
      />

      <ClientMemoSection
        clientId={client.id}
        memos={memos.map((m) => ({
          id: m.id,
          content: m.content,
          authorName: m.author?.name ?? m.author?.email ?? "(알 수 없음)",
          createdAt: formatDateTime(m.createdAt),
        }))}
      />

      <h2 className="mb-2 text-base font-semibold">프로젝트</h2>
      {/* 프로젝트 추가는 PM도 가능(자기 담당 고객사). 담당 PM 배정은 정산담당자/관리자만. */}
      <NewProjectForm clientId={client.id} pms={pmOptions} canAssignPms={!isPm} defaultPmIds={clientPmIds} />

      {projects.length === 0 ? (
        <p className="text-[var(--color-muted)]">등록된 프로젝트가 없습니다.</p>
      ) : (
        projects.map((p, index) => {
          const start = toDateInput(p.contractStart);
          const end = toDateInput(p.contractEnd);
          // 소제목 라벨: 계약연도(예: "2026", "2025~2026"). 계약기간 없으면 저장된 이름/"미정".
          const label = deriveProjectName(start, end).replaceAll("년", "") || p.name || "미정";
          return (
            <ProjectCard
              key={p.id}
              // 목록은 최신순 정렬 → 첫 프로젝트만 펼치고 나머지는 접는다.
              defaultOpen={index === 0}
              canManagePms={!isPm}
              pms={pmOptions}
              pmIds={p.managers.map((m) => m.userId)}
              tasks={p.tasks.map((t) => ({
                id: t.id,
                name: t.name,
                unitPrice: t.unitPrice,
                contractCount: t.contractCount,
                contractAmount: t.contractAmount,
                vatExempt: t.vatExempt,
              }))}
              project={{
                id: p.id,
                clientId: client.id,
                label,
                // 계약 종료일이 지났으면 계약만료로 표시한다.
                status: effectiveProjectStatus(p.status, p.contractEnd),
                contractStart: start,
                contractEnd: end,
                billingCycle: p.billingCycle,
                reportCycle: p.reportCycle,
                performanceContract: p.performanceContract,
              }}
            />
          );
        })
      )}

      <p className="mt-4">
        <Link href="/clients" className="text-sm text-[var(--color-primary)]">← 고객사 관리</Link>
      </p>
    </div>
  );
}

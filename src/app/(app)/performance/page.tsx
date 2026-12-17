import { requireUser } from "@/lib/auth/session";
import { getRlsContext } from "@/lib/context";
import { listClients } from "@/lib/data/clients";
import { listTasks } from "@/lib/data/tasks";
import { listMonthProjects, listPerformance, listPerformanceTotals } from "@/lib/data/performance";
import { projectOptions } from "@/lib/project-pick";
import { PerformanceGrid } from "./PerformanceGrid";
import { PerformanceManualButton } from "./PerformanceManualButton";
import { PerformanceFilter } from "./PerformanceFilter";

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string; projectId?: string; year?: string; month?: string }>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const ctx = getRlsContext(user);
  const clients = await listClients(ctx);

  // 기본 연월: 사용자가 선택하지 않았을 때 '접속 시점의 한국 시간(Asia/Seoul)' 연·월을 쓴다.
  // 서버(Node)는 UTC로 동작할 수 있어 en-CA 포맷("YYYY-MM-DD")으로 한국 날짜를 얻어 분해한다.
  const kstToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
  const [defaultYear, defaultMonth] = kstToday.split("-").map(Number);

  // 조회 전(콤보박스가 비어 clientId가 "" 또는 없음)에는 기본 고객사로 폴백하지 않는다.
  // 사용자가 고객사를 검색·조회해야만 해당 고객사 실적이 나오도록 빈 값으로 둔다.
  const clientId = sp.clientId || undefined;
  const year = Number(sp.year) || defaultYear;
  const month = Number(sp.month) || defaultMonth;

  // 고른 달에 프로젝트가 여럿이면 하나를 골라 그 과업만 보여 준다. 고르지 않았으면 가장 최근 것.
  const projects = clientId ? projectOptions(await listMonthProjects(ctx, clientId, year, month), kstToday) : [];
  const projectId = (projects.find((p) => p.id === sp.projectId) ?? projects[0])?.id;

  const [allTasks, perf, totals] = clientId
    ? await Promise.all([
        listTasks(ctx, clientId, { year, month }),
        listPerformance(ctx, clientId, year, month),
        // 실적 누적은 조회 월이 속한 프로젝트의 계약기간 전체 기준만 사용한다("최신연도 1년치" 기준은 없음).
        // 프로젝트/회계연도 기준 전환은 수익률이 있는 화면(대시보드·고객사별 현황 등)에서만 다룬다.
        listPerformanceTotals(ctx, clientId, { basis: "project", year, month }),
      ])
    : [[], [], []];
  const tasks = projectId ? allTasks.filter((t) => t.projectId === projectId) : allTasks;
  // count가 null인 레코드는 금액 직접입력 모드 → 금액을 초깃값으로 복원.
  const initialCounts = Object.fromEntries(perf.filter((p) => p.count != null).map((p) => [p.taskId, p.count!]));
  const initialAmounts = Object.fromEntries(perf.filter((p) => p.count == null).map((p) => [p.taskId, p.amount]));
  const totalsByTask = new Map(totals.map((t) => [t.taskId, t]));

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-xl font-semibold">실적 입력</h1>
        <PerformanceManualButton />
      </div>

      <PerformanceFilter
        clients={clients.map((c) => ({ id: c.id, name: c.name }))}
        clientId={sp.clientId || undefined}
        projects={projects}
        projectId={projectId}
        year={year}
        month={month}
      />

      {!clientId ? (
        <p className="text-[var(--color-muted)]">고객사를 조회해 주세요.</p>
      ) : tasks.length === 0 ? (
        <p className="text-[var(--color-muted)]">등록된 과업이 없어요. 설정에서 과업을 먼저 등록해 주세요.</p>
      ) : (
        <>
          <PerformanceGrid
            key={`${clientId}-${projectId}-${year}-${month}`}
            clientId={clientId}
            year={year}
            month={month}
            tasks={tasks.map((t) => ({
              id: t.id,
              name: t.name,
              unitPrice: t.unitPrice,
              contractCount: t.contractCount,
              contractAmount: t.contractAmount,
              totalCount: totalsByTask.get(t.id)?.totalCount ?? 0,
              totalAmount: totalsByTask.get(t.id)?.totalAmount ?? 0,
            }))}
            initialCounts={initialCounts}
            initialAmounts={initialAmounts}
          />
        </>
      )}
    </div>
  );
}

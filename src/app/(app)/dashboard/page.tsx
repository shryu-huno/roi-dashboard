import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getRlsContext } from "@/lib/context";
import { isAllAccess, isTeamScoped } from "@/lib/auth/rbac";
import { parsePeriodParams } from "@/lib/period";
import {
  getPeriodTotals, getContractTotal, getMonthlyTrend,
  getClientSummaries, rollupPmSummaries,
} from "@/lib/data/metrics";
import { attainment, billingRate, collectionRate, margin } from "@/lib/metrics/formulas";
import { getIncludeVat } from "@/lib/vat";
import { getEasywelOnly } from "@/lib/easywel";
import { formatWon, formatPercent } from "@/lib/format";
import { KpiCard } from "@/components/charts/KpiCard";
import { FunnelChart } from "@/components/charts/FunnelChart";
import { TrendChart } from "@/components/charts/TrendChart";
import { BarList } from "@/components/charts/BarList";
import { PeriodFilter } from "@/components/dashboard/PeriodFilter";
import { ClientSummaryTable } from "@/components/dashboard/ClientSummaryTable";
import { PmSummaryTable } from "@/components/dashboard/PmSummaryTable";
import { EasywelFilterToggle } from "@/components/dashboard/EasywelFilterToggle";
import { BasisToggle } from "@/components/dashboard/BasisToggle";
import { getFiscalBasis } from "@/lib/basis";
import { canSeeStatusTab } from "../weekly-share/tabs";
import { weeklyRange, loadAdminLists } from "../weekly-share/range";
import { PartStatusView, type StatusParams } from "../weekly-share/PartStatusView";

const tabCls = (active: boolean) =>
  active
    ? "-mb-px border-b-2 border-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary)]"
    : "-mb-px border-b-2 border-transparent px-4 py-2 text-sm text-[var(--color-muted)] hover:text-[var(--color-primary)]";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; period?: string; tab?: string } & StatusParams>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const ctx = getRlsContext(user);
  const { year, period } = parsePeriodParams(sp, new Date().getFullYear());
  const isAdmin = isAllAccess(user.role);
  // 현대이지웰 필터는 전체 접근(최고관리자·정산담당자) 전용. 그 외는 항상 전체 기준으로 집계한다.
  const easywelOnly = isAdmin ? await getEasywelOnly() : false;
  const fiscalBasis = await getFiscalBasis();
  // 파트현황 탭: 전체 현황 안의 탭(최고관리자·팀 관리자·파트장만). 파트장은 본인 파트로 고정.
  const canStatus = canSeeStatusTab(user.role);
  const tab = canStatus && (sp.tab === "status" || sp.tab === "contract") ? sp.tab : "company";

  const header = (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">전체 대시보드</h1>
        <div className="flex items-center gap-6">
          {isAdmin && <EasywelFilterToggle defaultOn={easywelOnly} />}
          <BasisToggle defaultOn={fiscalBasis} />
        </div>
      </div>
      {canStatus && (
        <nav className="mb-6 flex flex-wrap gap-1 border-b border-[var(--color-border)]">
          <Link href="/dashboard?tab=company" className={tabCls(tab === "company")}>전체 현황</Link>
          <Link href="/dashboard?tab=status" className={tabCls(tab === "status")}>파트현황</Link>
          <Link href="/dashboard?tab=contract" className={tabCls(tab === "contract")}>계약 현황</Link>
        </nav>
      )}
    </>
  );

  if (tab === "contract") {
    return <div>{header}</div>;
  }

  if (tab === "status") {
    const [range, adminLists] = await Promise.all([weeklyRange(ctx, undefined), loadAdminLists(user)]);
    return (
      <div>
        {header}
        <PartStatusView ctx={ctx} user={user} range={range} sp={sp} adminLists={adminLists} partFixed={user.role === "PART_LEADER"} />
      </div>
    );
  }

  const includeVat = await getIncludeVat();

  // 각 조회는 독립 트랜잭션이므로 병렬 실행 가능.
  const [totals, contract, trend, clients] = await Promise.all([
    getPeriodTotals(ctx, year, period, includeVat, easywelOnly, fiscalBasis),
    getContractTotal(ctx, year, period, includeVat, easywelOnly),
    getMonthlyTrend(ctx, year, includeVat, easywelOnly, fiscalBasis),
    getClientSummaries(ctx, year, period, includeVat, easywelOnly, fiscalBasis),
  ]);
  // PM별 집계는 전체 접근·팀 관리자·파트장에게 노출. 데이터(clients)는 RLS로 각자의 범위(전체/팀/파트)로 제한된다.
  const showPm = isAllAccess(user.role) || isTeamScoped(user.role);
  const pms = showPm ? rollupPmSummaries(clients) : [];

  const attainmentV = attainment(totals.performance, contract);

  return (
    <div>
      {header}
      <PeriodFilter year={year} period={period} />

      <section className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard title="수익률" value={formatPercent(margin(totals.performance, totals.expense))} />
        <KpiCard title="실적 달성률" value={formatPercent(attainmentV)} sub={`계약금 ${formatWon(contract)}`} />
        <KpiCard title="총 실적" value={formatWon(totals.performance)} />
        <KpiCard title="총 지출" value={formatWon(totals.expense)} />
        <KpiCard title="총 입금" value={formatWon(totals.deposit)} />
      </section>

      <section className="mb-8 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--color-fg)]">수익 흐름</h2>
        <FunnelChart
          steps={[
            { label: "계약금", amount: contract, rate: null },
            { label: "실적", amount: totals.performance, rate: formatPercent(attainmentV) },
            { label: "청구", amount: totals.billing, rate: formatPercent(billingRate(totals.billing, totals.performance)) },
            { label: "입금", amount: totals.deposit, rate: formatPercent(collectionRate(totals.deposit, totals.billing)) },
          ]}
        />
      </section>

      <section className="mb-8 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--color-fg)]">월별 추이 (실적 막대)</h2>
        <TrendChart
          points={trend.map((t) => ({
            month: t.month,
            performance: t.performance,
          }))}
        />
      </section>

      <section className="mb-8 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--color-fg)]">고객사별 요약</h2>
        <ClientSummaryTable clients={clients} />
      </section>

      {showPm && (
        <section className="rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-fg)]">PM별 집계</h2>
          <PmSummaryTable pms={pms} />
        </section>
      )}
    </div>
  );
}

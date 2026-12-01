import Link from "next/link";

const TABS = [["perf", "성과"], ["contract", "계약 관리"], ["history", "운영 히스토리"]] as const;
export type DetailTabKey = (typeof TABS)[number][0];

// 고객사 상세 탭. 성과 탭은 연도·기간 필터를 유지하도록 쿼리에 함께 싣는다.
export function DetailTabs({ id, current, year, period }: { id: string; current: DetailTabKey; year: number; period: string }) {
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-[var(--color-border)]">
      {TABS.map(([key, label]) => {
        const active = key === current;
        return (
          <Link
            key={key}
            href={`/clients/${id}?tab=${key}&year=${year}&period=${period}`}
            className={
              active
                ? "-mb-px border-b-2 border-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary)]"
                : "-mb-px border-b-2 border-transparent px-4 py-2 text-sm text-[var(--color-muted)] hover:text-[var(--color-primary)]"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

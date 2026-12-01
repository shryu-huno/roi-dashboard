"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { filterClients, sortClients, formatCycle, type SortMode } from "@/lib/clients/summary-view";
import type { PeriodSpan } from "@/lib/clients/project-span";
import { PeriodSpanBadge } from "@/components/clients/PeriodSpanBadge";
import { formatPercent, formatThousands } from "@/lib/format";
import { NewClientForm } from "@/app/(app)/settings/clients/NewClientForm";
import { EasywelToggle } from "@/app/(app)/settings/clients/EasywelToggle";
import { VatToggle } from "@/app/(app)/settings/clients/VatToggle";
import { ManualButton } from "@/app/(app)/settings/clients/ManualButton";
import { ArchiveClientButton } from "@/app/(app)/settings/clients/ArchiveClientButton";
import { RestoreClientButton } from "@/app/(app)/settings/clients/RestoreClientButton";
import { DeleteClientButton } from "@/app/(app)/settings/clients/DeleteClientButton";

type ClientItem = {
  id: string;
  name: string;
  span: PeriodSpan | null; // 최근 프로젝트 계약기간 연도 스팬 배지(m/s). 판단 불가면 null.
  status: string;
  industry: string | null;
  pmLabel: string;
  performanceContract: boolean; // 실적 계약 여부(명시 지정). true이고 달성률을 못 구하면(progress null) "실적 계약" 표시.
  progress: number | null; // 달성률. 금액계약=올해 실적/계약, 실적계약=올해 실적/전년 기준실적. 구할 수 없으면 null.
  billingCycle: string[];
  reportCycle: string[];
  hyundaiEasywel: boolean;
  memoCount: number; // 특이사항 메모 건수(0이면 미표시).
  latestMemo: string | null; // 최신 메모(미리보기·툴팁용).
  contractAmount: number; // 금액순 정렬용 계약금액(가장 최근 프로젝트 기준, 관리자는 올해 비례 합산).
  contractStart: string | null; // 최신순 정렬용 가장 최근 프로젝트 계약 시작일(YYYY-MM-DD). 없으면 null.
};

type PmOption = { id: string; label: string };
type ArchivedItem = { id: string; name: string; status: string };

const SORTS: { value: SortMode; label: string }[] = [
  { value: "name", label: "가나다순" },
  { value: "amount", label: "금액순" },
  { value: "recent", label: "최신순" },
  { value: "pm", label: "PM별" },
  { value: "industry", label: "업종별" },
];

export function ClientsList({
  clients,
  showPm,
  isAdmin,
  canManage,
  canCreate,
  pmOptions,
  archived,
  includeVat,
}: {
  clients: ClientItem[];
  showPm: boolean;
  isAdmin: boolean; // 현대이지웰만 필터 노출(전체 접근).
  canManage: boolean; // 카드 이지웰 토글·삭제(숨김)·숨김표 노출(최고관리자·팀 관리자).
  canCreate: boolean; // 고객사 추가 폼 노출.
  pmOptions: PmOption[];
  archived: ArchivedItem[];
  includeVat: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("name");
  const [easywelOnly, setEasywelOnly] = useState(false);

  // PM 접속 시엔 담당 고객사만 보이므로 PM별 정렬은 의미가 없어 숨긴다.
  const sortOptions = showPm ? SORTS : SORTS.filter((s) => s.value !== "pm");

  const filtered = useMemo(() => {
    const base = easywelOnly ? clients.filter((c) => c.hyundaiEasywel) : clients;
    return sortClients(filterClients(base, query, sort), sort);
  }, [clients, query, sort, easywelOnly]);

  const field =
    "rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-primary)]";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold">고객사 관리</h1>
          <ManualButton kind="client-settings" isAdmin={canManage} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} className={field}>
            {sortOptions.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={sort === "pm" ? "PM 검색" : sort === "industry" ? "업종 검색" : "고객사 검색"}
            className={`w-56 ${field}`}
          />
          {isAdmin && (
            <label className="flex items-center gap-2 text-sm text-[var(--color-fg)]">
              <input type="checkbox" checked={easywelOnly} onChange={(e) => setEasywelOnly(e.target.checked)} />
              현대이지웰만
            </label>
          )}
          <VatToggle defaultOn={includeVat} />
        </div>
      </div>

      {canCreate && <NewClientForm pms={pmOptions} />}

      {clients.length === 0 ? (
        <p className="text-[var(--color-muted)]">담당 고객사가 없습니다.</p>
      ) : filtered.length === 0 ? (
        <p className="text-[var(--color-muted)]">검색 결과가 없습니다.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <div
              key={c.id}
              role="link"
              tabIndex={0}
              onClick={() => router.push(`/clients/${c.id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter") router.push(`/clients/${c.id}`);
              }}
              className="block cursor-pointer rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm hover:border-[var(--color-primary)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <div className="truncate text-base font-medium text-[var(--color-fg)]">{c.name}</div>
                  <PeriodSpanBadge span={c.span} />
                  {c.contractAmount > 0 && (
                    // 계약금액(단위: 천원). 원값을 1000으로 나눠 표시. 예) 23억원 → 2,300,000
                    <span className="shrink-0 text-xs text-[var(--color-muted)]">{formatThousands(Math.round(c.contractAmount / 1000))}</span>
                  )}
                </div>
                <div className={`shrink-0 text-sm font-semibold ${c.performanceContract ? "text-[var(--color-success)]" : "text-[var(--color-primary)]"}`}>
                  {c.performanceContract && c.progress === null ? "실적 계약" : formatPercent(c.progress)}
                </div>
              </div>
              <div className="mt-1 flex items-end justify-between gap-2">
                <div className="text-xs text-[var(--color-muted)]">
                  {c.status} · {c.industry ?? "미분류"}
                  {showPm && ` · ${c.pmLabel}`}
                </div>
                <div className="shrink-0 text-right text-xs text-[var(--color-fg)]">
                  청구:{formatCycle(c.billingCycle)} | 보고:{formatCycle(c.reportCycle)}
                </div>
              </div>
              {c.memoCount > 0 && c.latestMemo && (
                <div
                  className="mt-2 flex items-start gap-1 border-t border-[var(--color-border)] pt-2 text-xs text-[var(--color-muted)]"
                  title={c.latestMemo}
                >
                  <span className="shrink-0">📝 {c.memoCount}</span>
                  <span className="truncate">{c.latestMemo}</span>
                </div>
              )}
              {/* 하단 액션행: 카드 클릭(상세 보기)과 별개로 작동하도록 각 조작에 stopPropagation. */}
              <div
                className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-2 text-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <Link
                  href={`/settings/clients/${c.id}`}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]"
                >
                  프로젝트 상세 설정
                </Link>
                {canManage && (
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-[var(--color-fg)]">
                      <EasywelToggle id={c.id} defaultOn={c.hyundaiEasywel} /> 현대이지웰
                    </label>
                    <ArchiveClientButton id={c.id} name={c.name} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <section className="mt-10">
          <h2 className="mb-2 text-base font-semibold">숨김 처리된 고객사</h2>
          <p className="mb-3 text-xs text-[var(--color-muted)]">
            삭제(숨김)된 고객사입니다. 목록·전사 집계에서 제외되며, 데이터는 보존됩니다. 복원하면 다시 표시됩니다. 삭제 시 연관 데이터까지 완전히 제거되며 되돌릴 수 없습니다.
          </p>
          {archived.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">보관된 고객사가 없습니다.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-left text-[var(--color-muted)]">
                  <th className="py-2">고객사</th>
                  <th>상태</th>
                  <th>복원</th>
                  <th>삭제</th>
                </tr>
              </thead>
              <tbody>
                {archived.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--color-border)] transition-colors hover:bg-white">
                    <td className="py-2">{c.name}</td>
                    <td>{c.status}</td>
                    <td>
                      <RestoreClientButton id={c.id} />
                    </td>
                    <td>
                      <DeleteClientButton id={c.id} name={c.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

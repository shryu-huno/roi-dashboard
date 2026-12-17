"use client";

import { useMemo, useState } from "react";
import type { InvoiceRow as InvoiceRowData, ProjectOption } from "@/lib/data/invoices";
import { PaymentRequestClientCombobox } from "@/components/PaymentRequestClientCombobox";
import { InvoiceRow } from "./InvoiceRow";
import { Toast } from "@/components/Toast";
import { SelectDropdown } from "@/components/SelectDropdown";
import { formatWon } from "@/lib/format";
import { CARD, TH } from "@/components/table-style";
import { FIELD } from "../weekly-share/filter-style";

type SortKey = "clientName" | "businessType" | "pmLabel" | "amount" | "issueDate" | "paidDate";
type Sort = { key: SortKey; dir: "asc" | "desc" };
type StatusFilter = "all" | "unpaid" | "paid";
// projectId: "" 전체, NO_PROJECT 미지정, 그 외 프로젝트 id
type Filters = { clientId: string; projectId: string; from: string; to: string; status: StatusFilter };
const NO_PROJECT = "none";

const PAGE_SIZE = 50;

// 발행일자를 YYYY-MM-DD 문자열로. type="date" 입력값과 직접 비교하기 위함(표에 보이는 날짜와 같은 값).
const ymd = (date: Date | string) => new Date(date).toISOString().slice(0, 10);

// 정렬 전에 적용하는 조회 필터. 고객사·프로젝트·발행일자 기간·입금상태.
function filterRows(rows: InvoiceRowData[], f: Filters): InvoiceRowData[] {
  return rows.filter((r) => {
    if (f.clientId && r.clientId !== f.clientId) return false;
    if (f.projectId && (r.projectId ?? NO_PROJECT) !== f.projectId) return false;
    if (f.from || f.to) {
      const d = ymd(r.issueDate);
      if (f.from && d < f.from) return false;
      if (f.to && d > f.to) return false;
    }
    if (f.status === "unpaid" && r.paidDate !== null) return false;
    if (f.status === "paid" && r.paidDate === null) return false;
    return true;
  });
}

function sortRows(rows: InvoiceRowData[], sort: Sort | null): InvoiceRowData[] {
  if (!sort) return rows;
  const { key, dir } = sort;
  const mul = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    // 값이 없는(null/빈) 사업자구분·입금일자는 방향과 무관하게 항상 맨 아래.
    if (key === "businessType" || key === "paidDate") {
      const av = key === "businessType" ? a.businessType : a.paidDate ? new Date(a.paidDate).getTime() : null;
      const bv = key === "businessType" ? b.businessType : b.paidDate ? new Date(b.paidDate).getTime() : null;
      const aNull = av === null || av === undefined || av === "";
      const bNull = bv === null || bv === undefined || bv === "";
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      return key === "businessType"
        ? mul * String(av).localeCompare(String(bv), "ko")
        : mul * ((av as number) - (bv as number));
    }
    if (key === "clientName") return mul * a.clientName.localeCompare(b.clientName, "ko");
    if (key === "pmLabel") return mul * a.pmLabel.localeCompare(b.pmLabel, "ko");
    if (key === "amount") return mul * (a.amount - b.amount);
    return mul * (new Date(a.issueDate).getTime() - new Date(b.issueDate).getTime()); // issueDate
  });
}

// 청구 리스트. 접근 가능한 청구를 표시(범위 제한은 RLS가 처리).
// 상단 필터 바(고객사·프로젝트·발행일자 기간·입금상태)로 조회 범위를 좁힐 수 있고,
// 고객사~입금일자 모든 열을 오름/내림차순 정렬할 수 있다.
export function InvoiceList({
  rows,
  clients,
  projects,
}: {
  rows: InvoiceRowData[];
  clients: { id: string; name: string }[];
  projects: Record<string, ProjectOption[]>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort | null>(null);
  // 행에서 저장·삭제에 성공하면 알림. 행이 필터에서 빠져도 보이도록 목록이 들고 있는다.
  const [toast, setToast] = useState({ text: "", n: 0 });
  const notify = (text: string) => setToast((t) => ({ text, n: t.n + 1 }));
  const [filters, setFilters] = useState<Filters>({ clientId: "", projectId: "", from: "", to: "", status: "all" });

  const visible = useMemo(() => sortRows(filterRows(rows, filters), sort), [rows, filters, sort]);
  // 처음엔 PAGE_SIZE건만 그리고 "더보기"로 늘린다. 필터·정렬이 바뀌면 다시 처음 건수로.
  const [shown, setShown] = useState(PAGE_SIZE);
  const [shownFor, setShownFor] = useState({ filters, sort });
  if (shownFor.filters !== filters || shownFor.sort !== sort) {
    setShownFor({ filters, sort });
    setShown(PAGE_SIZE);
  }
  const page = visible.slice(0, shown);
  const statusTabs: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "전체" },
    { value: "unpaid", label: "미입금" },
    { value: "paid", label: "입금완료" },
  ];
  const sum = (list: InvoiceRowData[]) => list.reduce((s, r) => s + r.amount, 0);

  function toggle(key: SortKey) {
    setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  }
  const arrow = (key: SortKey) => (sort?.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : "");

  const sortBtn = "inline-flex items-center gap-0.5 hover:text-[var(--color-fg)]";
  const sortTh = (k: SortKey, label: string) => (
    <th className={TH}>
      <button type="button" onClick={() => toggle(k)} className={sortBtn}>{label}{arrow(k)}</button>
    </th>
  );

  const selectCls =
    "h-[38px] rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-primary)]";

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] px-5 py-3">
        <h2 className="text-base font-semibold">청구 내역</h2>
        <p className="text-sm tabular-nums text-[var(--color-muted)]">
          <b className="text-[var(--color-fg)]">{visible.length}</b>건 · 청구 합계 <b className="text-[var(--color-fg)]">{formatWon(sum(visible))}</b> · 미입금{" "}
          <b className="text-[var(--color-fg)]">{formatWon(sum(visible.filter((r) => r.paidDate === null)))}</b>
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-b border-[var(--color-border)] p-4">
        <label className={FIELD}>
          고객사
          <div className="mt-1.5 w-80">
            <PaymentRequestClientCombobox
              dropdownStyle
              clients={clients}
              selectedId={filters.clientId || null}
              onSelect={(c) => setFilters((f) => ({ ...f, clientId: c?.id ?? "", projectId: "" }))}
            />
          </div>
        </label>
        <label className={FIELD}>
          프로젝트
          <SelectDropdown
            ariaLabel="프로젝트"
            defaultValue={filters.projectId}
            disabled={!filters.clientId}
            onChange={(v) => setFilters((f) => ({ ...f, projectId: v }))}
            options={[
              { value: "", label: "전체" },
              ...(projects[filters.clientId] ?? []).map((p) => ({ value: p.id, label: p.label })),
              ...(filters.clientId ? [{ value: NO_PROJECT, label: "미지정" }] : []),
            ]}
            className="mt-1.5 w-80"
            buttonClassName="h-[38px] rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-[var(--color-fg)] disabled:opacity-50"
          />
        </label>
        <div className={FIELD}>
          발행 기간
          {/* 두 날짜는 같은 폭. 위 등록칸의 청구금액·발행일자(w-44)와 폭·위치를 맞춘다 */}
          <div className="mt-1.5 flex items-center">
            <input type="date" aria-label="시작일" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} className={`${selectCls} w-44`} />
            <span className="w-3 text-center">~</span>
            <input type="date" aria-label="종료일" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} className={`${selectCls} w-44`} />
          </div>
        </div>
        <div className={FIELD}>
          입금상태
          <div role="group" aria-label="입금상태" className="mt-1.5 flex w-72 gap-1.5">
            {statusTabs.map((t) => {
              const on = filters.status === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilters((f) => ({ ...f, status: t.value }))}
                  className={`h-[38px] flex-1 whitespace-nowrap rounded-[10px] border px-1 text-sm tabular-nums ${
                    on ? "border-[var(--color-primary)] bg-[var(--color-hover)] text-[var(--color-primary)]" : "border-[var(--color-border)] text-[var(--color-muted)]"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="p-8 text-center text-[var(--color-muted)]">아직 등록된 청구가 없어요.</p>
      ) : visible.length === 0 ? (
        <p className="p-8 text-center text-[var(--color-muted)]">조건에 맞는 청구가 없어요.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1440px] table-fixed text-sm tabular-nums">
            <colgroup>
              {[16, 10, 5, 5.5, 11.5, 10, 10, 18, 14].map((w, i) => (
                <col key={i} style={{ width: `${w}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-[var(--color-border)] [&>th]:whitespace-nowrap [&>th]:px-1">
                {sortTh("clientName", "고객사명")}
                <th className={TH}>프로젝트</th>
                {sortTh("businessType", "사업자")}
                {sortTh("pmLabel", "담당 PM")}
                {sortTh("amount", "청구금액(VAT 포함)")}
                {sortTh("issueDate", "계산서 발행일자")}
                {sortTh("paidDate", "입금일자")}
                <th className={TH}>비고</th>
                <th className={TH}>관리</th>
              </tr>
            </thead>
            <tbody>
              {page.map((r) => (
                <InvoiceRow
                  key={r.id}
                  row={r}
                  clients={clients}
                  projects={projects}
                  isEditing={editingId === r.id}
                  onStartEdit={() => setEditingId(r.id)}
                  onStopEdit={() => setEditingId(null)}
                  onDone={notify}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visible.length > page.length && (
        <div className="border-t border-[var(--color-border)] p-3 text-center">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
            className="h-[38px] rounded-[10px] border border-[var(--color-border)] px-5 text-sm text-[var(--color-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          >
            더보기 ({visible.length - page.length}건 남음)
          </button>
        </div>
      )}
      {toast.n > 0 && <Toast key={toast.n} message={toast.text} />}
    </section>
  );
}

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ymValue, type Ym } from "@/lib/month-range";
import type { HistoryMode } from "@/lib/weekly-history";
import { YearMonthControls } from "./YearMonthControls";
import { SelectDropdown } from "@/components/SelectDropdown";
import { DROPDOWN_BUTTON, FIELD } from "./filter-style";

type Admin = {
  parts: { id: string; name: string }[];
  pms: { id: string; name: string; partId: string | null }[];
  partId: string;
  pmId: string;
};

const selectCls =
  "h-[38px] rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-primary)]";
const MODES: { value: HistoryMode; label: string }[] = [
  { value: "week", label: "주차" },
  { value: "month", label: "월별" },
  { value: "all", label: "전체" },
  { value: "range", label: "기간" },
];

// 히스토리 필터: [파트][PM](관리자) · [고객사] · [기간: 주차/월별/전체/기간] · [검색].
// 바꾸면 [조회] 없이 바로 이동하고, 모든 조건은 URL에 담긴다.
export function HistoryFilter({
  mode, week, weekOptions, ym, minYm, maxYm, from, to, today, q, clientFilter, clientOptions, admin, partFixed,
}: {
  mode: HistoryMode;
  week: string;
  weekOptions: { value: string; label: string; disabled: boolean }[];
  ym: Ym;
  minYm: Ym;
  maxYm: Ym;
  from: string;
  to: string;
  today: string;
  q: string;
  clientFilter: string;
  clientOptions: { id: string; label: string }[];
  admin: Admin | null;
  partFixed?: boolean; // 파트장: 본인 파트 하나뿐이라 파트 선택을 숨긴다
}) {
  const router = useRouter();
  const [query, setQuery] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  type Patch = Partial<{ mode: HistoryMode; week: string; ym: Ym; from: string; to: string; part: string; pm: string; client: string; q: string }>;
  function go(patch: Patch) {
    const next = {
      mode, week, ym, from, to, q,
      part: admin?.partId ?? "", pm: admin?.pmId ?? "", client: clientFilter,
      ...patch,
    };
    const params = new URLSearchParams({ tab: "history", mode: next.mode, ym: ymValue(next.ym) });
    if (next.mode === "week" && next.week) params.set("week", next.week);
    if (next.mode === "range") {
      if (next.from) params.set("from", next.from);
      if (next.to) params.set("to", next.to);
    }
    if (next.part) params.set("part", next.part);
    if (next.pm) params.set("pm", next.pm);
    if (next.client) params.set("client", next.client);
    if (next.q) params.set("q", next.q);
    router.push(`/weekly-share?${params.toString()}`);
  }

  const visiblePms = admin ? admin.pms.filter((p) => !admin.partId || p.partId === admin.partId) : [];
  const firstOfMonth = `${ym.year}-${String(ym.month).padStart(2, "0")}-01`;

  return (
    <div className="rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex flex-wrap items-end gap-4">
        {admin && (
          <>
            {!partFixed && (
              <div className={FIELD}>
                파트
                <SelectDropdown
                  ariaLabel="파트"
                  className="mt-1.5 w-24"
                  buttonClassName={DROPDOWN_BUTTON}
                  defaultValue={admin.partId}
                  options={[{ value: "", label: "전체" }, ...admin.parts.map((p) => ({ value: p.id, label: p.name }))]}
                  onChange={(v) => go({ part: v, pm: "", client: "" })}
                />
              </div>
            )}
            <div className={FIELD}>
              담당자
              <SelectDropdown
                ariaLabel="담당자"
                className="mt-1.5 w-28"
                buttonClassName={DROPDOWN_BUTTON}
                defaultValue={admin.pmId}
                options={[{ value: "", label: "전체" }, ...visiblePms.map((p) => ({ value: p.id, label: p.name }))]}
                onChange={(v) => go({ pm: v, client: "" })}
              />
            </div>
          </>
        )}

        <div className={FIELD}>
          고객사
          <SelectDropdown
            ariaLabel="고객사"
            className="mt-1.5 w-80"
            buttonClassName={DROPDOWN_BUTTON}
            defaultValue={clientFilter}
            options={[{ value: "", label: "전체" }, { value: "other", label: "기타 업무" }, ...clientOptions.map((c) => ({ value: c.id, label: c.label }))]}
            onChange={(v) => go({ client: v })}
          />
        </div>

        <div className={FIELD}>
          기간
          <div className="mt-1.5 inline-flex h-[38px] items-center gap-0.5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] p-0.5" role="group" aria-label="기간">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mode === m.value}
                onClick={() => go({ mode: m.value, week: "", ...(m.value === "range" && !from && !to ? { from: firstOfMonth, to: today } : {}) })}
                className={`h-8 rounded-[8px] px-3 text-sm font-medium ${
                  mode === m.value ? "bg-[var(--color-surface)] text-[var(--color-primary)] shadow-sm" : "text-[var(--color-muted)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {(mode === "week" || mode === "month") && (
          <YearMonthControls ym={ym} minYm={minYm} maxYm={maxYm} onChange={(target) => go({ ym: target, week: "" })} />
        )}
        {mode === "week" && (
          <div className={FIELD}>
            주차
            <SelectDropdown
              ariaLabel="주차"
              className="mt-1.5 w-60"
              buttonClassName={DROPDOWN_BUTTON}
              defaultValue={week}
              options={weekOptions}
              onChange={(v) => go({ week: v })}
            />
          </div>
        )}
        {mode === "range" && (
          <div className={FIELD}>
            날짜
            <div className="mt-1.5 flex items-center gap-1.5">
              <input type="date" aria-label="시작일" max={today} value={from} onChange={(e) => go({ from: e.target.value })} className={`w-40 ${selectCls}`} />
              <span>~</span>
              <input type="date" aria-label="종료일" max={today} value={to} onChange={(e) => go({ to: e.target.value })} className={`w-40 ${selectCls}`} />
            </div>
          </div>
        )}

        <label className="min-w-[10rem] flex-1">
          <input
            type="search"
            aria-label="검색"
            value={query}
            placeholder="내용·고객사 검색"
            onChange={(e) => {
              const v = e.target.value;
              setQuery(v);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => go({ q: v }), 350);
            }}
            className={`w-full ${selectCls}`}
          />
        </label>
      </div>
    </div>
  );
}

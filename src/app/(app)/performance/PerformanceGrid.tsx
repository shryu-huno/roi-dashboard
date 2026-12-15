"use client";

import { useActionState, useState } from "react";
import { savePerformance } from "./actions";
import { OK } from "@/lib/action-state";
import { AMOUNT, CARD, TD, TH } from "@/components/table-style";
import { Toast } from "@/components/Toast";

type Task = {
  id: string;
  name: string;
  unitPrice: number;
  contractCount: number | null;
  contractAmount: number | null;
  totalCount: number; // 저장된 프로젝트 누적(이번 달 저장분 포함)
  totalAmount: number;
};

const inputCls =
  "h-[38px] rounded-[10px] border border-slate-300 bg-[var(--color-surface)] px-3 outline-none focus:border-[var(--color-primary)] disabled:bg-[var(--color-bg)] disabled:text-[var(--color-muted)]";
const groupTh = `${TH} border-r border-[var(--color-border)] last:border-r-0`;

const toNumber = (s: string) => Number(s.replace(/,/g, "")) || 0;
const num = (n: number) => n.toLocaleString("ko-KR");

// 계약금 기준 우선(금액 모드 과업 대응). 횟수 과업은 계약금=단가×계약횟수라 결과 동일.
function rateOf(count: number, amount: number, contractCount: number | null, contractAmount: number | null) {
  if (contractAmount) return Math.round((amount / contractAmount) * 100);
  return contractCount ? Math.round((count / contractCount) * 100) : null;
}

function Rate({ rate }: { rate: number | null }) {
  if (rate == null) return <>—</>;
  const over = rate > 100;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${over ? "bg-amber-500" : "bg-[var(--color-primary)]"}`} style={{ width: `${Math.min(Math.max(rate, 0), 100)}%` }} />
      </div>
      <span className="w-11 shrink-0 text-right">{rate}%</span>
      <span className="w-8 shrink-0 text-xs font-semibold text-amber-700">{over ? "초과" : ""}</span>
    </div>
  );
}

export function PerformanceGrid({
  clientId, year, month, tasks, initialCounts, initialAmounts,
}: {
  clientId: string; year: number; month: number;
  tasks: Task[]; initialCounts: Record<string, number>; initialAmounts: Record<string, number>;
}) {
  const [savedCount, setSavedCount] = useState(0); // 저장에 성공할 때마다 알림을 새로 띄운다
  const [state, formAction, pending] = useActionState(async (prev: typeof OK, formData: FormData) => {
    const result = await savePerformance(prev, formData);
    if (result.ok) setSavedCount((n) => n + 1);
    return result;
  }, OK);
  const [counts, setCounts] = useState<Record<string, string>>(
    Object.fromEntries(tasks.map((t) => [t.id, initialCounts[t.id]?.toString() ?? ""])),
  );
  const [amounts, setAmounts] = useState<Record<string, string>>(
    Object.fromEntries(tasks.map((t) => [t.id, initialAmounts[t.id]?.toLocaleString() ?? ""])),
  );

  // 행별 계산. saved*는 서버에 저장된 이번 달 값이라, 저장 후 새 데이터가 오면 "변경 있음"이 풀린다.
  const rows = tasks.map((t) => {
    const countText = counts[t.id] ?? "";
    const amountText = amounts[t.id] ?? "";
    const countFilled = countText.trim() !== "";
    const amountFilled = !countFilled && amountText.trim() !== "";
    const monthAmount = countFilled ? Math.round(t.unitPrice * toNumber(countText)) : toNumber(amountText);

    const savedCount = initialCounts[t.id] ?? null;
    const savedDirect = initialAmounts[t.id] ?? null;
    const hadSaved = savedCount != null || savedDirect != null;
    const savedMonthAmount = savedCount != null ? Math.round(t.unitPrice * savedCount) : (savedDirect ?? 0);
    const changed =
      (countFilled ? toNumber(countText) : null) !== savedCount ||
      (amountFilled ? toNumber(amountText) : null) !== savedDirect;

    // 저장 전 미리보기: 누적에서 저장된 이번 달 값을 빼고 지금 입력한 값을 더한다.
    const totalCount = changed
      ? Math.round((t.totalCount - (savedCount ?? 0) + (countFilled ? toNumber(countText) : 0)) * 100) / 100
      : t.totalCount;
    const totalAmount = changed ? t.totalAmount - savedMonthAmount + monthAmount : t.totalAmount;

    return {
      ...t, countText, amountText, countFilled, amountFilled, monthAmount, changed,
      cleared: hadSaved && !countFilled && !amountFilled,
      previewCount: totalCount,
      previewAmount: totalAmount,
    };
  });

  const dirty = rows.some((r) => r.changed);
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const monthTotal = sum((r) => r.monthAmount);
  const countTotal = sum((r) => r.previewCount);
  const amountTotal = sum((r) => r.previewAmount);
  const contractCountTotal = sum((r) => r.contractCount ?? 0);
  const contractAmountTotal = sum((r) => r.contractAmount ?? 0);
  const changedCls = (changed: boolean) => (changed ? "font-semibold text-[var(--color-primary)]" : "");

  return (
    <form action={formAction}>
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="month" value={month} />
      {rows.filter((r) => r.cleared).map((r) => (
        <input key={r.id} type="hidden" name="clear" value={r.id} />
      ))}

      {savedCount > 0 && <Toast key={savedCount} message="저장했어요" />}
      {!state.ok && state.error && (
        <p role="alert" className="mb-4 rounded-[10px] border border-[var(--color-danger)] px-4 py-2 text-sm text-[var(--color-danger)]">{state.error}</p>
      )}

      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-5 py-3">
          <h2 className="text-base font-semibold">{year}년 {month}월 실적</h2>
          <div className="flex items-center gap-4 text-sm text-[var(--color-muted)]">
            {dirty && <span className="font-medium text-[var(--color-primary)]">저장 전 변경 있음 · 누적은 미리보기</span>}
            <span>이번 달 합계 <b className="tabular-nums text-[var(--color-fg)]">{num(monthTotal)}</b>원</span>
            <button type="submit" disabled={!dirty || pending} className="rounded bg-[var(--color-primary)] px-4 py-2 text-sm text-white disabled:opacity-50">
              {pending ? "저장 중…" : "저장"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] table-fixed text-sm tabular-nums">
            <colgroup>
              {[16, 10, 9, 15, 12, 20, 18].map((w, i) => (
                <col key={i} style={{ width: `${w}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-[var(--color-border)]">
                <th rowSpan={2} className={groupTh}>과업</th>
                <th rowSpan={2} className={groupTh}>단가</th>
                <th colSpan={2} className={groupTh}>이번 달 입력</th>
                <th colSpan={3} className={groupTh}>프로젝트 누적</th>
              </tr>
              <tr className="border-b border-[var(--color-border)]">
                <th className={groupTh}>횟수</th>
                <th className={groupTh}>금액</th>
                <th className={groupTh}>횟수 / 계약</th>
                <th className={groupTh}>금액 / 계약금</th>
                <th className={groupTh}>달성률</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-[var(--color-border)]">
                  <td className={`${TD} font-semibold`}>{r.name}</td>
                  <td className={AMOUNT}>{num(r.unitPrice)}</td>
                  <td className={TD}>
                    <input
                      type="number" min="0" step="any" name={`count_${r.id}`} value={r.countText}
                      aria-label={`${r.name} 횟수`}
                      disabled={r.amountFilled}
                      onChange={(e) => setCounts((c) => ({ ...c, [r.id]: e.target.value }))}
                      className={`${inputCls} w-20 text-center`}
                    />
                  </td>
                  <td className={TD}>
                    <input
                      type="text" inputMode="numeric" name={`amount_${r.id}`}
                      value={r.countFilled ? num(r.monthAmount) : r.amountText}
                      aria-label={`${r.name} 금액`}
                      disabled={r.countFilled}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^\d]/g, "");
                        setAmounts((a) => ({ ...a, [r.id]: digits === "" ? "" : Number(digits).toLocaleString() }));
                      }}
                      className={`${inputCls} w-full max-w-36 text-right`}
                    />
                  </td>
                  <td className={TD}>
                    <span className={changedCls(r.changed)}>{num(r.previewCount)}</span>
                    <span className="text-[var(--color-muted)]"> / {r.contractCount == null ? "—" : num(r.contractCount)}</span>
                  </td>
                  <td className={AMOUNT}>
                    <span className={changedCls(r.changed)}>{num(r.previewAmount)}</span>
                    <span className="text-[var(--color-muted)]"> / {r.contractAmount == null ? "—" : num(r.contractAmount)}</span>
                  </td>
                  <td className={TD}>
                    <Rate rate={rateOf(r.previewCount, r.previewAmount, r.contractCount, r.contractAmount)} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--color-border)] font-semibold">
                <td className={TD} colSpan={3}>합계</td>
                <td className={AMOUNT}>{num(monthTotal)}</td>
                <td className={TD}>{num(countTotal)} / {num(contractCountTotal)}</td>
                <td className={AMOUNT}>{num(amountTotal)} / {num(contractAmountTotal)}</td>
                <td className={TD}>
                  <Rate rate={contractAmountTotal ? Math.round((amountTotal / contractAmountTotal) * 100) : null} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </form>
  );
}

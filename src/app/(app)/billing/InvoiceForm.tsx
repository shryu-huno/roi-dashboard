"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PaymentRequestClientCombobox } from "@/components/PaymentRequestClientCombobox";
import { formatThousands, digitsOnly } from "@/lib/format";
import { createInvoiceAction } from "./actions";
import { ProjectSelect } from "./ProjectSelect";
import type { ProjectOption } from "@/lib/data/invoices";
import { OK } from "@/lib/action-state";
import { FIELD } from "../weekly-share/filter-style";
import { CARD } from "@/components/table-style";
import { Toast } from "@/components/Toast";

// 청구 입력 폼. 예시 화면과 동일한 카드형 레이아웃. 고객사는 배정된 고객사만 검색 선택,
// 청구금액(VAT 포함)·계산서 발행일자·비고를 받아 저장하면 하단 청구 리스트에 반영된다.
export function InvoiceForm({ clients, projects }: { clients: { id: string; name: string }[]; projects: Record<string, ProjectOption[]> }) {
  const router = useRouter();
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState("");
  const [amount, setAmount] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId) return setError("고객사를 선택해 주세요.");
    if (digitsOnly(amount) === "") return setError("청구금액을 입력해 주세요.");
    if (!issueDate) return setError("계산서 발행일자를 입력해 주세요.");

    const fd = new FormData();
    fd.set("clientId", clientId);
    fd.set("projectId", projectId);
    fd.set("amount", amount);
    fd.set("issueDate", issueDate);
    fd.set("note", note);
    setError(null);
    startTransition(async () => {
      const res = await createInvoiceAction(OK, fd);
      if (res.ok) {
        setClientId(null);
        setProjectId("");
        setAmount("");
        setIssueDate("");
        setNote("");
        setSavedCount((n) => n + 1);
        router.refresh();
      } else {
        setError(res.error ?? "저장하지 못했어요.");
      }
    });
  }

  const inputCls = "mt-1.5 h-[38px] rounded-[10px] border border-[var(--color-border)] px-3 text-sm outline-none focus:border-[var(--color-primary)]";

  return (
    <form onSubmit={handleSubmit} className={`${CARD} mb-4`}>
      <h2 className="border-b border-[var(--color-border)] px-5 py-3 text-base font-semibold">청구 등록</h2>
      <div className="flex flex-wrap items-end gap-3 p-4">
      <label className={FIELD}>
        고객사
        <div className="mt-1.5 w-80">
          <PaymentRequestClientCombobox dropdownStyle clients={clients} selectedId={clientId} onSelect={(c) => { setClientId(c?.id ?? null); setProjectId((c && projects[c.id]?.[0]?.id) || ""); }} />
        </div>
      </label>
      <label className={FIELD}>
        프로젝트
        <ProjectSelect options={clientId ? projects[clientId] ?? [] : []} value={projectId} onChange={setProjectId} disabled={!clientId} className={`${inputCls} w-56`} />
      </label>
      <label className={FIELD}>
        청구금액(VAT 포함)
        <input
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(formatThousands(e.target.value))}
          placeholder="0"
          className={`${inputCls} w-40 text-right`}
        />
      </label>
      <label className={FIELD}>
        계산서 발행일자
        <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={`${inputCls} w-44`} />
      </label>
      <label className={FIELD}>
        비고
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="(선택)" className={`${inputCls} w-72`} />
      </label>
      <button type="submit" disabled={pending} className="h-[38px] rounded bg-[var(--color-primary)] px-4 text-sm text-white disabled:opacity-60">
        {pending ? "저장 중…" : "저장"}
      </button>
      {savedCount > 0 && <Toast key={savedCount} message="저장했어요" />}
      {error && <span className="text-sm text-[var(--color-danger)]">{error}</span>}
      </div>
    </form>
  );
}

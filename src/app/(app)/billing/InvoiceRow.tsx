"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { InvoiceRow as InvoiceRowData, ProjectOption } from "@/lib/data/invoices";
import { ProjectSelect } from "./ProjectSelect";
import { PaymentRequestClientCombobox } from "@/components/PaymentRequestClientCombobox";
import { formatThousands, formatWon, digitsOnly } from "@/lib/format";
import { updateInvoiceAction, deleteInvoiceAction } from "./actions";
import { PaymentConfirmModal } from "./PaymentConfirmModal";
import { AMOUNT, TD, TEXT } from "@/components/table-style";

const ymd = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

export function InvoiceRow({
  row,
  clients,
  projects,
  isEditing,
  onStartEdit,
  onStopEdit,
  onDone,
}: {
  row: InvoiceRowData;
  clients: { id: string; name: string }[];
  projects: Record<string, ProjectOption[]>;
  isEditing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showPay, setShowPay] = useState(false);

  const [clientId, setClientId] = useState<string | null>(row.clientId);
  // 보관된 프로젝트처럼 선택지에 없는 값은 비워서 다시 고르게 한다.
  const savedProject = projects[row.clientId]?.some((p) => p.id === row.projectId) ? row.projectId! : "";
  const [projectId, setProjectId] = useState(savedProject);
  const [amount, setAmount] = useState(formatThousands(row.amount));
  const [issueDate, setIssueDate] = useState(ymd(row.issueDate));
  const [note, setNote] = useState(row.note ?? "");
  const [paidDate, setPaidDate] = useState(row.paidDate ? ymd(row.paidDate) : "");

  const paid = row.paidDate != null;
  const inputCls = "w-full rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-sm";

  // 관리 버튼: 각각 녹색/연홍색/파란색 상자 + 흰 텍스트. 호버 시 색은 유지하고 조금 진해진다.
  const btnBase = "rounded border px-2 py-1 text-xs transition hover:brightness-90 disabled:opacity-60";
  const btnEdit = `${btnBase} border-[var(--color-success)] bg-[var(--color-success)] text-white`;
  const btnDelete = `${btnBase} border-[var(--color-danger)] bg-[var(--color-danger)] text-white`;
  const btnPay = `${btnBase} border-[var(--color-primary)] bg-[var(--color-primary)] text-white`;

  function startEdit() {
    setClientId(row.clientId);
    setProjectId(savedProject);
    setAmount(formatThousands(row.amount));
    setIssueDate(ymd(row.issueDate));
    setNote(row.note ?? "");
    setPaidDate(row.paidDate ? ymd(row.paidDate) : "");
    setError(null);
    onStartEdit();
  }

  function handleSave() {
    if (!clientId) return setError("고객사를 선택해 주세요.");
    if (digitsOnly(amount) === "") return setError("청구금액을 입력해 주세요.");
    if (!issueDate) return setError("발행일자를 입력해 주세요.");
    // 날짜 칸은 덜 입력해도 빈 값이 되므로, 입금 취소는 한 번 더 확인한다.
    if (paid && !paidDate && !confirm("입금일자를 지우면 미입금으로 바뀝니다. 저장할까요?")) return;
    const fd = new FormData();
    if (paid) fd.set("paidDate", paidDate);
    fd.set("clientId", clientId);
    fd.set("projectId", projectId);
    fd.set("amount", amount);
    fd.set("issueDate", issueDate);
    fd.set("note", note);
    setError(null);
    startTransition(async () => {
      const res = await updateInvoiceAction(row.id, fd);
      if (res.ok) {
        router.refresh();
        onStopEdit();
        onDone("저장했어요");
      } else {
        setError(res.error ?? "수정하지 못했어요.");
      }
    });
  }

  function handleDelete() {
    if (!confirm(`'${row.clientName}' 청구(${formatWon(row.amount)})를 삭제할까요?`)) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteInvoiceAction(row.id);
      if (res.ok) {
        onDone("삭제했어요");
        router.refresh();
      } else setError(res.error ?? "삭제하지 못했어요.");
    });
  }

  if (isEditing) {
    return (
      <tr className="border-b border-[var(--color-border)] bg-[var(--color-hover)]">
        <td className={TD}>
          <div>
            <PaymentRequestClientCombobox dropdownStyle clients={clients} selectedId={clientId} onSelect={(c) => { setClientId(c?.id ?? null); setProjectId((c && projects[c.id]?.[0]?.id) || ""); }} />
          </div>
        </td>
        <td className={TD}>
          <ProjectSelect options={clientId ? projects[clientId] ?? [] : []} value={projectId} onChange={setProjectId} disabled={!clientId} className={inputCls} />
        </td>
        <td className={TD}>{row.businessType ?? "—"}</td>
        <td className={TD}>{row.pmLabel}</td>
        <td className={AMOUNT}>
          <input inputMode="numeric" value={amount} onChange={(e) => setAmount(formatThousands(e.target.value))} className={`${inputCls} text-right`} />
        </td>
        <td className={TD}>
          <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={inputCls} />
        </td>
        <td className={TD}>
          {paid ? (
            <>
              <input type="date" aria-label="입금일자" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} className={inputCls} />
              <span className="mt-1 block text-xs text-[var(--color-muted)]">비우면 미입금</span>
            </>
          ) : (
            "미입금"
          )}
        </td>
        <td className={TD}>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
        </td>
        <td className={TD}>
          <div className="flex flex-col items-center gap-1">
            <div className="flex gap-2">
              <button type="button" onClick={handleSave} disabled={pending} className="rounded bg-[var(--color-primary)] px-2 py-1 text-xs text-white disabled:opacity-60">
                {pending ? "저장 중…" : "저장"}
              </button>
              <button type="button" onClick={onStopEdit} disabled={pending} className="rounded border border-[var(--color-border)] px-2 py-1 text-xs">취소</button>
            </div>
            {error && <p className="whitespace-normal text-xs text-[var(--color-danger)]">{error}</p>}
          </div>
        </td>
      </tr>
    );
  }

  return (
    <>
      <tr className="border-b border-[var(--color-border)]">
        <td className={`${TD} font-semibold`}>{row.clientName}</td>
        <td className={TD}>{row.projectLabel ?? <span className="text-[var(--color-muted)]">미지정</span>}</td>
        <td className={TD}>{row.businessType ?? "—"}</td>
        <td className={TD}>{row.pmLabel}</td>
        <td className={AMOUNT}>{formatWon(row.amount)}</td>
        <td className={TD}>{ymd(row.issueDate)}</td>
        <td className={TD}>
          {paid ? (
            <span className="inline-flex flex-wrap items-center justify-center gap-1">
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">입금완료</span>
              {ymd(row.paidDate!)}
            </span>
          ) : (
            <span className="text-[var(--color-muted)]">미입금</span>
          )}
        </td>
        <td className={TEXT}>{row.note ?? <span className="block text-center">—</span>}</td>
        <td className={TD}>
          <div className="flex flex-col items-center gap-1">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={startEdit} className={btnEdit}>수정</button>
              <button type="button" onClick={handleDelete} disabled={pending} className={btnDelete}>삭제</button>
              {!paid && (
                <button type="button" onClick={() => setShowPay(true)} className={btnPay}>입금 확인</button>
              )}
            </div>
            {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
          </div>
        </td>
      </tr>
      {showPay && (
        <PaymentConfirmModal
          invoiceId={row.id}
          clientName={row.clientName}
          amount={row.amount}
          defaultDate={paid ? ymd(row.paidDate!) : ""}
          onClose={() => setShowPay(false)}
          onDone={onDone}
        />
      )}
    </>
  );
}

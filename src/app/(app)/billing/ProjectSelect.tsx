"use client";

import type { ProjectOption } from "@/lib/data/invoices";

// 청구 프로젝트 선택. 비워 두면 발행일자로 계약기간에 귀속한다. 고객사를 고르기 전에는 막혀 있다.
export function ProjectSelect({
  options, value, onChange, className, disabled,
}: {
  options: ProjectOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <select aria-label="프로젝트" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={className}>
      <option value="">자동(발행일 기준)</option>
      {options.map((p) => (
        <option key={p.id} value={p.id}>{p.label}</option>
      ))}
    </select>
  );
}

"use client";

import type { ProjectOption } from "@/lib/data/invoices";

// 청구 프로젝트 선택(필수). 고객사를 고르기 전에는 막혀 있다.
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
      <option value="" disabled>{disabled || options.length ? "프로젝트 선택" : "등록된 프로젝트 없음"}</option>
      {options.map((p) => (
        <option key={p.id} value={p.id}>{p.label}</option>
      ))}
    </select>
  );
}

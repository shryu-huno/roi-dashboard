"use client";

import type { ProjectOption } from "@/lib/data/invoices";
import { SelectDropdown } from "@/components/SelectDropdown";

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
  const placeholder = disabled || options.length ? "프로젝트 선택" : "등록된 프로젝트 없음";
  return (
    <SelectDropdown
      ariaLabel="프로젝트"
      defaultValue={value}
      disabled={disabled}
      onChange={onChange}
      options={[{ value: "", label: placeholder, disabled: true }, ...options.map((p) => ({ value: p.id, label: p.label }))]}
      className={className}
      buttonClassName="h-[38px] rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-[var(--color-fg)] disabled:opacity-50"
    />
  );
}

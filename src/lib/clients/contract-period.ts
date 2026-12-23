import { weekEnd, type WeekKey } from "@/lib/week";

export type ContractPeriod = { contractStart: Date | null; contractEnd: Date | null };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 계약기간이 있는 프로젝트가 따로 있으면 "미정"(이름이 미정이고 시작·종료일이 모두 없음) 프로젝트는 뺀다. */
export function withoutUndated<T extends ContractPeriod & { name?: string | null }>(projects: T[]): T[] {
  if (!projects.some((p) => p.contractStart || p.contractEnd)) return projects;
  return projects.filter((p) => p.name !== "미정" || p.contractStart || p.contractEnd);
}

/**
 * 그 주(일~토)에 계약 중인가. 프로젝트 중 하나라도 계약기간이 그 주와 하루라도 겹치면 계약 중이다.
 * 비어 있는 시작·종료일은 제한이 없는 것으로, 프로젝트가 없는 고객사는 계약 중으로 본다.
 */
export function inContract(projects: ContractPeriod[], week: WeekKey): boolean {
  if (projects.length === 0) return true;
  const last = weekEnd(week);
  return projects.some(
    (p) => (!p.contractStart || ymd(p.contractStart) <= last) && (!p.contractEnd || ymd(p.contractEnd) >= week),
  );
}

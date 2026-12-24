import { addWeeks, weekEnd, type WeekKey } from "@/lib/week";

export type ContractPeriod = { contractStart: Date | null; contractEnd: Date | null };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 계약기간이 있는 프로젝트가 따로 있으면 "미정"(이름이 미정이고 시작·종료일이 모두 없음) 프로젝트는 뺀다. */
export function withoutUndated<T extends ContractPeriod & { name?: string | null }>(projects: T[]): T[] {
  if (!projects.some((p) => p.contractStart || p.contractEnd)) return projects;
  return projects.filter((p) => p.name !== "미정" || p.contractStart || p.contractEnd);
}

/** 계약이 끝나도 마무리 업무를 적을 수 있게, 종료 주 다음의 이만큼은 일지작성에 남긴다. */
export const WEEKLY_GRACE_WEEKS = 2;

/**
 * 그 주(일~토)에 계약 중인가. 프로젝트 중 하나라도 계약기간이 그 주와 하루라도 겹치면 계약 중이다.
 * 비어 있는 시작·종료일은 제한이 없는 것으로, 프로젝트가 없는 고객사는 계약 중으로 본다.
 * graceWeeks 를 주면 끝난 주의 다음 그만큼의 주도 계약 중으로 본다.
 */
export function inContract(projects: ContractPeriod[], week: WeekKey, graceWeeks = 0): boolean {
  if (projects.length === 0) return true;
  const last = weekEnd(week);
  const first = addWeeks(week, -graceWeeks);
  return projects.some(
    (p) => (!p.contractStart || ymd(p.contractStart) <= last) && (!p.contractEnd || ymd(p.contractEnd) >= first),
  );
}

// 한 고객사에 프로젝트가 여럿일 때 고르는 순서와 이름. 화면(실적 · 청구 · 주간 공유)이 같은 규칙을 쓴다.
import { withoutUndated } from "@/lib/clients/contract-period";

export type PickableProject = {
  id: string;
  name: string;
  contractStart: Date | null;
  contractEnd: Date | null;
  createdAt: Date;
};

export type ProjectOption = { id: string; label: string };

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const short = (d: Date | null) => (d ? ymd(d).slice(2).replaceAll("-", ".") : "");
type Period = Pick<PickableProject, "name" | "contractStart" | "contractEnd">;
const period = (p: Period) =>
  p.contractStart || p.contractEnd ? `${short(p.contractStart)}~${short(p.contractEnd)}` : "";

/** 첫 번째가 기본 선택: 이미 시작한 것 중 시작일이 가장 늦은 것. 시작 전인 것은 뒤에 가까운 순. */
export function projectOptions(projects: PickableProject[], today: string): ProjectOption[] {
  const start = (p: PickableProject) => (p.contractStart ? ymd(p.contractStart) : "");
  const upcoming = (p: PickableProject) => start(p) > today;
  const sorted = [...withoutUndated(projects)]
    .sort((a, b) =>
      upcoming(a) !== upcoming(b)
        ? Number(upcoming(a)) - Number(upcoming(b))
        : upcoming(a)
          ? start(a).localeCompare(start(b))
          : start(b).localeCompare(start(a)) || b.createdAt.getTime() - a.createdAt.getTime(),
    );
  const names = projectNames(sorted);
  return sorted.map((p, i) => ({ id: p.id, label: names[i] }));
}

export function projectNames(projects: Period[]): string[] {
  return projects.map((p) => (projects.filter((o) => o.name === p.name).length > 1 ? `${p.name} ${period(p)}`.trim() : p.name));
}

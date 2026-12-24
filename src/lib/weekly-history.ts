// 주간 공유 히스토리의 순수 로직: 조회 기간 → 주 목록, 행 구성·정렬·검색, 복사용 텍스트.
// DB를 읽는 일은 data/weekly-share.ts(loadWeeklyHistory)가, 화면은 이 결과를 그대로 그린다.
import type { OtherWorkView, WeeklyShareView } from "@/lib/data/weekly-share";
import type { Ym } from "@/lib/month-range";
import { inContract, WEEKLY_GRACE_WEEKS, type ContractPeriod } from "@/lib/clients/contract-period";
import { projectNames } from "@/lib/project-pick";
import { addWeeks, weekLabel, weekMonth, weekStartOf, weeksOverlappingMonth, type WeekKey } from "@/lib/week";

export type HistoryMode = "week" | "month" | "all" | "range";

export type HistoryShare = WeeklyShareView & { clientId: string; weekStart: string; authorId: string | null; projectId?: string };
export type HistoryOther = OtherWorkView & { authorId: string | null; weekStart: string };

export type HistoryRow =
  | {
      kind: "client";
      key: string;
      weekStart: string;
      pmId: string | null; // 고객사 하나만 볼 때는 PM 구분이 없다(null)
      pmName: string | null;
      partName: string | null;
      clientId: string;
      clientName: string;
      authorId: string | null; // share의 작성자(수정 권한 판단용). 미작성 행은 null
      share: WeeklyShareView | null; // null = 그 주 미작성(담당자 누구도 쓰지 않음)
      projectId?: string; // 저장된 칸(수정 저장에 그대로 쓴다). 빈 값 = 나누지 않은 기록
      projectName?: string; // 고객사의 프로젝트가 2개 이상일 때 묶어 보여 줄 이름
    }
  | {
      kind: "other";
      key: string;
      weekStart: string;
      pmId: string;
      pmName: string;
      partName: string | null;
      other: OtherWorkView;
    };

// ---- 조회 기간 → 주 목록 --------------------------------------------------------------------

/** 조회 기간에 해당하는 주(오래된 순). 이번 주 이후는 포함하지 않는다. */
export function historyWeeks(o: {
  mode: HistoryMode;
  week?: WeekKey;
  ym?: Ym;
  earliestWeek?: WeekKey | null;
  from?: string;
  to?: string;
  curWeek: WeekKey;
}): WeekKey[] {
  const { curWeek } = o;
  if (o.mode === "week") return o.week && o.week <= curWeek ? [o.week] : [];
  if (o.mode === "month") {
    if (!o.ym) return [];
    return weeksOverlappingMonth(o.ym.year, o.ym.month).filter((w) => w <= curWeek);
  }
  let start: WeekKey;
  let end: WeekKey;
  if (o.mode === "all") {
    start = o.earliestWeek ?? curWeek;
    end = curWeek;
  } else {
    if (o.from && o.to && o.from > o.to) return [];
    // 시작일이 터무니없이 옛날이어도 주 수가 폭주하지 않게, 가장 이른 기록 주(없으면 2000년)보다 앞으로는 가지 않는다.
    const floor = o.earliestWeek ?? WEEK_FLOOR;
    // (0100-01-01 같은 값은 weekStartOf가 자릿수가 다른 문자열을 만들어 비교가 틀어지므로 원래 날짜 문자열로 먼저 거른다)
    const fromWeek = o.from ? (o.from < WEEK_FLOOR ? floor : weekStartOf(o.from)) : null;
    start = fromWeek ? (fromWeek < floor ? floor : fromWeek) : o.earliestWeek ?? curWeek;
    const toWeek = o.to ? weekStartOf(o.to) : curWeek;
    end = toWeek < curWeek ? toWeek : curWeek;
  }
  const out: WeekKey[] = [];
  for (let w = start; w <= end; w = addWeeks(w, 1)) out.push(w);
  return out;
}

// ---- 행 구성 ----------------------------------------------------------------------------------

type PmInfo = { id: string; name: string; partName: string | null };
export type HistoryProject = ContractPeriod & { id?: string; name?: string | null };
type ClientInfo = { id: string; name: string; projects?: HistoryProject[] }; // projects가 없으면 계약기간을 따지지 않는다

// 주 목록의 하한(2000-01-02는 일요일). month-range의 YEAR_MIN(2000)과 같은 해.
const WEEK_FLOOR: WeekKey = "2000-01-02";

const lc = (s: string) => s.toLowerCase();

/** 프로젝트가 2개 이상인 고객사의 묶음. 최근 시작한 것부터. 하나 이하면 묶지 않는다(빈 배열). */
function groupsOf(c: ClientInfo): { id: string; name: string; period: HistoryProject }[] {
  const list = c.projects ?? [];
  if (list.length < 2 || list.some((p) => !p.id)) return [];
  const names = projectNames(list as Parameters<typeof projectNames>[0]);
  return list
    .map((p, i) => ({ id: p.id as string, name: names[i], period: p }))
    .sort((a, b) => (b.period.contractStart?.getTime() ?? 0) - (a.period.contractStart?.getTime() ?? 0));
}

/** 기록이 속한 묶음. 나누지 않은 기록은 그 주에 계약 중인 프로젝트 중 먼저 시작한 것(없으면 최근 것). */
function groupOf(groups: ReturnType<typeof groupsOf>, s: HistoryShare) {
  return (
    groups.find((g) => g.id === s.projectId) ??
    [...groups].reverse().find((g) => inContract([g.period], s.weekStart)) ??
    [...groups].reverse().find((g) => inContract([g.period], s.weekStart, WEEKLY_GRACE_WEEKS)) ??
    groups[0]
  );
}

function matchesShare(q: string, clientName: string, v: WeeklyShareView): boolean {
  return lc([v.thisWeek, v.nextWeek, v.note, clientName].join("\n")).includes(q);
}
function matchesOther(q: string, o: OtherWorkView): boolean {
  return lc([o.thisWeek, o.nextWeek, o.note, o.tags.join(" "), "기타 업무"].join("\n")).includes(q);
}

/**
 * 히스토리 표의 행. 순서: PM(파트 순서대로 미리 정렬된 pms 순) → 고객사 이름순 → 주차 최신순, PM마다 기타 업무가 뒤에 붙는다.
 * 기록은 작성자별 1건이라, PM 아래에는 그 PM이 쓴 기록만 나온다(공동 담당 고객사도 각자 자기 것만).
 * 검색어가 있으면 맞는 기록만 남기고 미작성 행은 숨긴다.
 * 고객사 하나를 고르면 PM 구분 없이 그 고객사의 주차를 최신순으로, 같은 주에는 작성자별 기록을 나란히(작성자 이름순)
 * 보여 주고 아무도 안 쓴 주차는 미작성 행으로 보여 준다(계약기간 밖의 주는 제외). 미작성 행은 이 보기에만 있다.
 */
export function buildHistoryRows(o: {
  pms: PmInfo[];
  clientsByPm: Record<string, ClientInfo[]>;
  shares: HistoryShare[];
  others: HistoryOther[];
  weeks: WeekKey[];
  clientFilter: string; // "" = 전체, "other" = 기타 업무만, 그 외 = 고객사 id
  query: string;
}): HistoryRow[] {
  const q = lc(o.query.trim());
  const weeksDesc = [...o.weeks].sort().reverse();
  const shareMap = new Map<string, HistoryShare[]>(); // 작성자·고객사·주 → 그 칸들
  for (const s of o.shares) {
    const k = `${s.authorId}|${s.clientId}|${s.weekStart}`;
    shareMap.set(k, [...(shareMap.get(k) ?? []), s]);
  }
  const byClientWeek = new Map<string, HistoryShare[]>(); // 고객사·주 → 그 주의 기록들(작성자 이름순)
  for (const s of [...o.shares].sort((a, b) => (a.createdByName ?? "").localeCompare(b.createdByName ?? "", "ko"))) {
    const k = `${s.clientId}|${s.weekStart}`;
    byClientWeek.set(k, [...(byClientWeek.get(k) ?? []), s]);
  }
  const otherMap = new Map(o.others.map((x) => [`${x.authorId}|${x.weekStart}`, x]));
  const rows: HistoryRow[] = [];

  // 고객사 하나만 보기
  if (o.clientFilter && o.clientFilter !== "other") {
    const client = Object.values(o.clientsByPm).flat().find((c) => c.id === o.clientFilter);
    if (!client) return [];
    const groups = groupsOf(client);
    for (const g of groups.length ? groups : [null]) {
      for (const w of weeksDesc) {
        const all = byClientWeek.get(`${client.id}|${w}`) ?? [];
        const written = g ? all.filter((s) => groupOf(groups, s).id === g.id) : all;
        const key = `-|client|${client.id}|${w}${g ? `|${g.id}` : ""}`;
        const base = { kind: "client" as const, weekStart: w, pmId: null, pmName: null, partName: null, clientId: client.id, clientName: client.name, projectName: g?.name };
        if (written.length === 0) {
          if (q || !inContract(g ? [g.period] : client.projects ?? [], w)) continue;
          rows.push({ ...base, key, authorId: null, share: null });
          continue;
        }
        for (const s of written) {
          if (q && !matchesShare(q, client.name, s)) continue;
          rows.push({ ...base, key: `${key}|${s.authorId}`, projectId: s.projectId ?? "", authorId: s.authorId, share: stripKeys(s) });
        }
      }
    }
    return rows;
  }

  for (const pm of o.pms) {
    if (o.clientFilter !== "other") {
      const clients = [...(o.clientsByPm[pm.id] ?? [])].sort((a, b) => a.name.localeCompare(b.name, "ko"));
      for (const c of clients) {
        const groups = groupsOf(c);
        for (const g of groups.length ? groups : [null]) {
          for (const w of weeksDesc) {
            for (const share of shareMap.get(`${pm.id}|${c.id}|${w}`) ?? []) {
              if ((g && groupOf(groups, share).id !== g.id) || (q && !matchesShare(q, c.name, share))) continue;
              rows.push({
                kind: "client", key: `${pm.id}|client|${c.id}|${w}${g ? `|${share.projectId}` : ""}`, weekStart: w, pmId: pm.id, pmName: pm.name, partName: pm.partName,
                clientId: c.id, clientName: c.name, authorId: pm.id, projectId: share.projectId ?? "", projectName: g?.name, share: stripKeys(share),
              });
            }
          }
        }
      }
    }
    for (const w of weeksDesc) {
      const other = otherMap.get(`${pm.id}|${w}`);
      if (!other || (q && !matchesOther(q, other))) continue;
      rows.push({
        kind: "other", key: `${pm.id}|other|${w}`, weekStart: w, pmId: pm.id, pmName: pm.name, partName: pm.partName,
        other: stripOtherKeys(other),
      });
    }
  }
  return rows;
}

function stripKeys({ clientId: _c, weekStart: _w, authorId: _a, projectId: _p, ...view }: HistoryShare): WeeklyShareView {
  void _c; void _w; void _a; void _p;
  return view;
}
function stripOtherKeys({ authorId: _a, weekStart: _w, ...view }: HistoryOther): OtherWorkView {
  void _a; void _w;
  return view;
}

// ---- 고정메모 ---------------------------------------------------------------------------------

/**
 * 표 위에 모아 보여 줄 고정메모의 고객사(이름순). 고정메모는 일지와 무관하게 보인다.
 * 검색어가 있으면 고정메모 내용이나 고객사명에 맞는 것과, 표에 일지가 나오는 고객사만 남긴다.
 */
export function notesForPanel(o: {
  clients: ClientInfo[];
  notes: Record<string, { content: string }>;
  rows: ({ kind: "client"; clientId: string } | { kind: "other" })[];
  query: string;
}): ClientInfo[] {
  const q = lc(o.query.trim());
  const inTable = new Set(o.rows.flatMap((r) => (r.kind === "client" ? [r.clientId] : [])));
  return o.clients
    .filter((c) => {
      const content = o.notes[c.id]?.content;
      return !!content && (inTable.has(c.id) || lc(`${content}
${c.name}`).includes(q));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

// ---- 복사용 텍스트 ----------------------------------------------------------------------------

const oneLine = (s: string) => (s ? s.split("\n").join(" / ") : "-");

/**
 * 지금 조회한 조건 그대로의 텍스트(메일·메신저 붙여넣기용). 미작성 행은 뺀다.
 * 주차는 구역 제목("■ 2026년 11월 2주차")에 한 번만 적고(여러 주면 최신 주부터 구역을 나눈다), 고객사 아래에는
 * 주차·작성자·작성 시간을 되풀이하지 않는다. 특이사항 없음은 "- 특이사항 없음" 한 줄.
 * fixedNote: 고정메모가 있으면 제목 아래에 한 번만 넣는다(고객사 하나를 볼 때만 넘긴다).
 * grouped: 파트·PM 줄을 넣는다(관리자 보기). single: 고객사 줄을 생략한다(고객사 하나만 볼 때).
 */
export function historyText(
  rows: HistoryRow[],
  opt: { scope: string; rangeLabel: string; grouped: boolean; single?: boolean; fixedNote?: string },
): string {
  const items = rows.filter((r) => r.kind === "other" || r.share);
  const weeks = [...new Set(items.map((r) => r.weekStart))].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  let t = `[주간공유] ${opt.scope} · ${opt.rangeLabel}\n`;
  if (opt.fixedNote) t += `\n[고정메모]\n${opt.fixedNote}\n`;

  for (const week of weeks) {
    const m = weekMonth(week);
    t += `\n■ ${m.year}년 ${weekLabel(week)}\n`;
    let lastPart: string | null = null;
    let lastPm: string | null = null;
    let lastGroup = "";

    const weekItems = items.filter((x) => x.weekStart === week);
    // 고객사 하나를 볼 때 같은 주에 작성자가 여러 명이면 누가 쓴 내용인지 줄을 나눈다.
    const multiAuthor = !!opt.single && weekItems.length > 1;
    let lastAuthor = "";
    for (const r of weekItems) {
      if (opt.grouped && r.pmId) {
        const part = r.partName ?? "파트 미지정";
        if (part !== lastPart) {
          lastPart = part;
          lastPm = null;
          lastGroup = "";
          t += `\n[${part}]\n`;
        }
        if (r.pmId !== lastPm) {
          lastPm = r.pmId;
          lastGroup = "";
          t += `● ${r.pmName}\n`;
        }
      }
      let ind = "";
      if (multiAuthor && r.kind === "client") {
        const author = r.share!.createdByName ?? "(삭제된 사용자)";
        if (author !== lastAuthor) {
          lastAuthor = author;
          t += `  ▸ ${author}
`;
        }
        ind = "    ";
      }
      if (!opt.single) {
        const group = `${r.pmId ?? "-"}/${r.kind === "client" ? `${r.clientId}/${r.projectName ?? ""}` : "other"}`;
        if (group !== lastGroup) {
          lastGroup = group;
          const tags = r.kind === "other" && r.other.tags.length ? ` [${r.other.tags.join(", ")}]` : "";
          t += `  ▸ ${r.kind === "client" ? [r.clientName, r.projectName].filter(Boolean).join(" · ") : "기타 업무"}${tags}\n`;
        }
        ind = "    ";
      }
      if (opt.single && r.kind === "client" && r.projectName) t += `${ind}[${r.projectName}]\n`;
      const body = r.kind === "client" ? r.share! : r.other;
      if (r.kind === "client" && r.share!.noSpecial) {
        t += `${ind}- 특이사항 없음\n`;
      } else {
        t += `${ind}- 이번주: ${oneLine(body.thisWeek)}\n${ind}  다음주: ${oneLine(body.nextWeek)}\n`;
        if (body.note) t += `${ind}  비고: ${oneLine(body.note)}\n`;
      }
    }
  }
  return t;
}

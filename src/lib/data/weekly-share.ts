import type { Prisma } from "@prisma/client";
import { withRLS, type RlsContext } from "@/lib/rls";
import { canWriteWeeklyShare } from "@/lib/auth/rbac";
import { inContract, withoutUndated, WEEKLY_GRACE_WEEKS, type ContractPeriod } from "@/lib/clients/contract-period";
import { projectNames } from "@/lib/project-pick";
import { cardKey } from "@/lib/weekly-share-view";
import type { HistoryOther, HistoryProject, HistoryShare } from "@/lib/weekly-history";

// ---- 입력/결과 타입 ---------------------------------------------------------------

export type WeeklyEntryInput = {
  clientId: string;
  projectId?: string; // 겹치는 주의 프로젝트 칸. 없거나 빈 값 = 나누지 않음
  adopt?: boolean; // 그 칸에 기록이 없으면, 나누기 전에 쓴 기록을 이 프로젝트 것으로 옮긴다
  thisWeek: string;
  nextWeek: string;
  note: string;
  noSpecial: boolean; // "특이사항 없음" — 내용 없이 작성 완료
  // 화면이 내 기록을 불러왔을 때의 version. 기록이 없었으면 null. 그 사이 같은 사람이 다른 화면에서 저장했으면 충돌로 처리한다.
  version: number | null;
};

export type OtherWorkInput = {
  tags: string[];
  thisWeek: string;
  nextWeek: string;
  note: string;
};

export type WeeklySubmitInput = {
  weekStart: string; // 그 주 일요일 "YYYY-MM-DD"
  entries: WeeklyEntryInput[];
  other: OtherWorkInput | null; // null = 이번 제출에서 기타 업무를 다루지 않음
};

// 화면에 보여 주는 저장 상태(날짜는 ISO 문자열 — 화면에서 formatKstDateTime으로 표기).
export type WeeklyShareView = {
  version: number;
  thisWeek: string;
  nextWeek: string;
  note: string;
  noSpecial: boolean;
  createdByName: string | null; // 최초 제출자
  updatedByName: string | null; // 마지막 저장자
  createdAt: string;
  updatedAt: string;
  editedAt: string | null; // 최초 제출 후 내용이 바뀐 저장이 있을 때만(= "수정됨")
};

export type OtherWorkView = {
  tags: string[];
  thisWeek: string;
  nextWeek: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
};

export type WeeklyConflict = {
  clientId: string;
  projectId: string;
  updatedByName: string | null; // 먼저 저장한 사람(내가 다른 화면에서 저장한 경우 본인)
  updatedAt: Date;
};

export type WeeklySubmitResult = {
  ok: boolean; // 충돌·거부가 하나도 없을 때 true
  saved: string[]; // 새로 만들었거나 고친 고객사
  unchanged: string[]; // 내용이 같아 건드리지 않은 고객사(시각·수정 표시 유지)
  skipped: string[]; // 비어 있는 새 카드(저장하지 않음)
  conflicts: WeeklyConflict[]; // 그 사이 같은 사람이 다른 화면에서 저장해 저장하지 않은 카드
  rejected: { clientId: string; projectId: string; reason: "NOT_ASSIGNED" | "EMPTY_EXISTING" }[];
  other: "none" | "saved" | "unchanged" | "skipped" | "rejected";
  // 제출 후 각 카드의 내 최신 저장 상태(충돌한 카드는 먼저 저장된 내용). 화면이 새로고침 없이 상태를 맞추는 데 쓴다.
  current: Record<string, WeeklyShareView | null>; // 키: cardKey(고객사, 프로젝트)
  otherCurrent: OtherWorkView | null;
};

// ---- 내부 유틸 --------------------------------------------------------------------

const toDate = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

const nameSelect = { select: { name: true, email: true } } as const;
// 계약기간 판단에 쓰는 프로젝트(보관된 것은 제외).
const periodSelect = {
  where: { deletedAt: null },
  orderBy: [{ contractStart: "asc" }, { createdAt: "asc" }] as Prisma.ProjectOrderByWithRelationInput[],
  select: { id: true, name: true, contractStart: true, contractEnd: true },
} as const;
type ShareRow = Prisma.WeeklyShareGetPayload<{ include: { createdBy: typeof nameSelect; updatedBy: typeof nameSelect } }>;
const shareInclude = { createdBy: nameSelect, updatedBy: nameSelect } as const;
const displayName = (u: { name: string | null; email: string } | null) => (u ? u.name ?? u.email : null);

function toShareView(r: ShareRow): WeeklyShareView {
  return {
    version: r.version,
    thisWeek: r.thisWeek,
    nextWeek: r.nextWeek,
    note: r.note,
    noSpecial: r.noSpecial,
    createdByName: displayName(r.createdBy),
    updatedByName: displayName(r.updatedBy),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    editedAt: r.editedAt ? r.editedAt.toISOString() : null,
  };
}

function toOtherView(r: Prisma.WeeklyOtherWorkGetPayload<object>): OtherWorkView {
  return {
    tags: r.tags,
    thisWeek: r.thisWeek,
    nextWeek: r.nextWeek,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    editedAt: r.editedAt ? r.editedAt.toISOString() : null,
  };
}

// 앞뒤 공백은 지우고 줄바꿈은 유지한다. "특이사항 없음"이면 내용을 모두 비운다.
function normalizeEntry(e: WeeklyEntryInput) {
  const clear = e.noSpecial;
  return {
    thisWeek: clear ? "" : e.thisWeek.trim(),
    nextWeek: clear ? "" : e.nextWeek.trim(),
    note: clear ? "" : e.note.trim(),
    noSpecial: e.noSpecial,
  };
}

const hasEntryContent = (n: ReturnType<typeof normalizeEntry>) => n.noSpecial || !!(n.thisWeek || n.nextWeek || n.note);

const sameText = (
  a: { thisWeek: string; nextWeek: string; note: string; noSpecial: boolean },
  b: { thisWeek: string; nextWeek: string; note: string; noSpecial: boolean },
) => a.thisWeek === b.thisWeek && a.nextWeek === b.nextWeek && a.note === b.note && a.noSpecial === b.noSpecial;

// ---- 제출 --------------------------------------------------------------------------

/**
 * 주간 공유 제출 한 번으로 고객사 카드들과 기타 업무를 저장한다(임시저장 없음).
 *  - 쓰기는 PM/파트장이면서 그 고객사의 담당 PM인 경우만. 관리자·비담당 PM은 거부(DB RLS도 막는다).
 *  - 기록은 (주, 고객사, 작성자, 프로젝트 칸)당 1건이다(프로젝트가 겹치는 주만 칸이 나뉜다). 공동 담당 고객사도 각자 자기 기록만 만들고 고치며, 다른 담당자의 기록은 건드리지 않는다.
 *  - 같은 사람이 두 화면에서 동시에 고치는 경우를 version으로 감지한다.
 *    충돌한 카드만 저장하지 않고 알리며, 나머지 카드는 정상 저장한다.
 *  - 내용이 같으면 저장하지 않아 시각·수정자·수정 표시·version이 바뀌지 않는다.
 *  - 비어 있는 새 카드는 저장하지 않는다. 이미 있는 기록을 전부 비우는 제출은 막는다.
 */
export function submitWeekly(ctx: RlsContext, input: WeeklySubmitInput): Promise<WeeklySubmitResult> {
  return withRLS(ctx, async (tx) => {
    const weekStart = toDate(input.weekStart);
    const result: WeeklySubmitResult = {
      ok: true, saved: [], unchanged: [], skipped: [], conflicts: [], rejected: [], other: "none",
      current: {}, otherCurrent: null,
    };
    const writer = canWriteWeeklyShare(ctx.role);

    const assigned = new Set(
      writer && input.entries.length
        ? (
            await tx.clientManager.findMany({
              where: { userId: ctx.userId, clientId: { in: input.entries.map((e) => e.clientId) } },
              select: { clientId: true },
            })
          ).map((r) => r.clientId)
        : [],
    );

    const keyOf = (clientId: string, projectId: string) => ({
      weekStart_clientId_createdById_projectId: { weekStart, clientId, createdById: ctx.userId, projectId },
    });
    const conflictOf = async (clientId: string, projectId: string) => {
      const cur = await tx.weeklyShare.findUnique({
        where: keyOf(clientId, projectId),
        include: { updatedBy: { select: { name: true, email: true } } },
      });
      result.conflicts.push({
        clientId,
        projectId,
        updatedByName: cur?.updatedBy ? cur.updatedBy.name ?? cur.updatedBy.email : null,
        updatedAt: cur?.updatedAt ?? new Date(),
      });
    };

    for (const e of input.entries) {
      const projectId = e.projectId ?? "";
      const reject = (reason: "NOT_ASSIGNED" | "EMPTY_EXISTING") => result.rejected.push({ clientId: e.clientId, projectId, reason });
      if (!assigned.has(e.clientId) || (projectId && !(await tx.project.findFirst({ where: { id: projectId, clientId: e.clientId }, select: { id: true } })))) {
        reject("NOT_ASSIGNED");
        continue;
      }
      const next = normalizeEntry(e);
      let existing = await tx.weeklyShare.findUnique({ where: keyOf(e.clientId, projectId) });
      // 나누기 전에 쓴 기록을 이 칸에서 보고 있었으면 그 기록을 고치면서 프로젝트를 붙인다.
      if (!existing && e.adopt && projectId) existing = await tx.weeklyShare.findUnique({ where: keyOf(e.clientId, "") });

      if (!existing) {
        if (!hasEntryContent(next)) {
          result.skipped.push(e.clientId);
          continue;
        }
        // 같은 사람이 다른 화면에서 먼저 만들었으면(유니크 충돌) 삽입이 건너뛰어져 count=0 → 충돌.
        const { count } = await tx.weeklyShare.createMany({
          data: [{ weekStart, clientId: e.clientId, projectId, ...next, createdById: ctx.userId, updatedById: ctx.userId }],
          skipDuplicates: true,
        });
        if (count === 1) result.saved.push(e.clientId);
        else await conflictOf(e.clientId, projectId);
        continue;
      }

      if (!hasEntryContent(next)) {
        reject("EMPTY_EXISTING");
        continue;
      }
      if (sameText(existing, next)) {
        result.unchanged.push(e.clientId);
        continue;
      }
      if (e.version !== existing.version) {
        await conflictOf(e.clientId, existing.projectId);
        continue;
      }
      const { count } = await tx.weeklyShare.updateMany({
        where: { id: existing.id, version: existing.version },
        data: { ...next, projectId, updatedById: ctx.userId, editedAt: new Date(), version: { increment: 1 } },
      });
      if (count === 1) result.saved.push(e.clientId);
      else await conflictOf(e.clientId, existing.projectId);
    }

    if (input.other) result.other = await saveOtherWork(tx, ctx, weekStart, input.other, writer);

    // 최신 상태 반환: 담당 카드는 내 기록의 저장 후 현재 값(충돌 카드는 먼저 저장된 값), 기타 업무는 내 기록.
    const assignedIds = input.entries.map((e) => e.clientId).filter((id) => assigned.has(id));
    if (assignedIds.length) {
      const rows = await tx.weeklyShare.findMany({
        where: { weekStart, clientId: { in: assignedIds }, createdById: ctx.userId },
        include: shareInclude,
      });
      const byCard = new Map(rows.map((r) => [cardKey(r.clientId, r.projectId), r]));
      for (const e of input.entries.filter((x) => assigned.has(x.clientId))) {
        const projectId = e.projectId ?? "";
        const row = byCard.get(cardKey(e.clientId, projectId)) ?? (e.adopt ? byCard.get(e.clientId) : undefined);
        result.current[cardKey(e.clientId, projectId)] = row ? toShareView(row) : null;
      }
    }
    if (input.other && writer) {
      const mine = await tx.weeklyOtherWork.findUnique({ where: { weekStart_authorId: { weekStart, authorId: ctx.userId } } });
      result.otherCurrent = mine ? toOtherView(mine) : null;
    }

    result.ok = result.conflicts.length === 0 && result.rejected.length === 0 && result.other !== "rejected";
    return result;
  });
}

type Tx = Parameters<Parameters<typeof withRLS>[1]>[0];

async function saveOtherWork(
  tx: Tx,
  ctx: RlsContext,
  weekStart: Date,
  raw: OtherWorkInput,
  writer: boolean,
): Promise<WeeklySubmitResult["other"]> {
  if (!writer) return "rejected";
  const next = {
    tags: raw.tags,
    thisWeek: raw.thisWeek.trim(),
    nextWeek: raw.nextWeek.trim(),
    note: raw.note.trim(),
  };
  const hasContent = !!(next.tags.length || next.thisWeek || next.nextWeek || next.note);
  let existing = await tx.weeklyOtherWork.findUnique({ where: { weekStart_authorId: { weekStart, authorId: ctx.userId } } });

  if (!existing) {
    if (!hasContent) return "skipped";
    // 같은 PM이 동시에 두 번 제출하면(더블클릭·두 탭) 유니크 충돌이 나서 함께 낸 카드 저장까지 취소되므로,
    // 충돌은 건너뛰고(skipDuplicates) 먼저 들어간 기록을 기준으로 아래 갱신 흐름을 이어 간다.
    const { count } = await tx.weeklyOtherWork.createMany({ data: [{ weekStart, authorId: ctx.userId, ...next }], skipDuplicates: true });
    if (count === 1) return "saved";
    existing = await tx.weeklyOtherWork.findUnique({ where: { weekStart_authorId: { weekStart, authorId: ctx.userId } } });
    if (!existing) return "rejected";
  }
  if (!hasContent) return "rejected";
  const same =
    existing.thisWeek === next.thisWeek && existing.nextWeek === next.nextWeek && existing.note === next.note &&
    existing.tags.join("\u0000") === next.tags.join("\u0000");
  if (same) return "unchanged";
  await tx.weeklyOtherWork.update({ where: { id: existing.id }, data: { ...next, editedAt: new Date() } });
  return "saved";
}

// ---- 주간 공유 화면용 조회 ---------------------------------------------------------------------

export type WeeklyBatchClient = {
  id: string;
  name: string;
  share: WeeklyShareView | null; // 내 이번 주 기록(없으면 미작성)
  prevNextWeek: string; // 내 지난주 기록의 "다음주" 내용 — "지난주 계획 불러오기"용
  coShares: WeeklyShareView[]; // 공동 담당자들이 쓴 이번 주 기록(읽기 전용, 작성자 이름순)
  projectId: string; // 칸의 프로젝트. 빈 값 = 나누지 않은 칸
  projectName: string; // 겹쳐서 나뉜 칸에만
  adopt: boolean; // 나누기 전에 쓴 기록을 보여 주는 첫 칸 — 저장하면 이 프로젝트 것이 된다
};

export type WeeklyBatchData = {
  clients: WeeklyBatchClient[];
  other: OtherWorkView | null;
  prevOtherNextWeek: string; // 내 지난주 기타 업무의 "다음주" 내용
  weekStatus: Record<string, number>; // 주(일요일) → 누군가 한 명이라도 쓴 고객사 수(주차 칩의 진행 점)
  weekTotal: Record<string, number>; // 주(일요일) → 그 주에 보여 주는 고객사 수
};

/**
 * 한 PM의 담당 고객사와 그 주의 기록을 한 번에 읽는다. 조회 범위는 RLS가 정한다.
 * 그 주에 계약 중이거나 끝난 지 2주 안인 고객사만 보여 주되, 이미 기록이 있으면 계약기간 밖이어도 보여 준다.
 * 편집 대상(share)은 이 PM이 쓴 기록뿐이고, 같은 고객사를 함께 맡은 다른 담당자의 기록은 coShares로 읽기 전용 제공한다.
 */
export function loadWeeklyBatch(
  ctx: RlsContext,
  p: { pmId: string; weekStart: string; prevWeekStart: string; weeks: string[] },
): Promise<WeeklyBatchData> {
  return withRLS(ctx, async (tx) => {
    const assignments = await tx.clientManager.findMany({
      where: { userId: p.pmId, client: { deletedAt: null } },
      select: { client: { select: { id: true, name: true, projects: periodSelect } } },
    });
    const clients = assignments.map((a) => ({ ...a.client, projects: withoutUndated(a.client.projects) })).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    const ids = clients.map((c) => c.id);
    const weekStart = toDate(p.weekStart);
    const prevWeekStart = toDate(p.prevWeekStart);

    const [shares, grouped, other, prevOther] = await Promise.all([
      tx.weeklyShare.findMany({
        where: { clientId: { in: ids }, weekStart: { in: [weekStart, prevWeekStart] } },
        include: shareInclude,
      }),
      // 고객사·주 단위로 한 번씩만 센다(공동 담당자 중 누가 썼든 그 주는 작성된 것).
      tx.weeklyShare.groupBy({
        by: ["weekStart", "clientId"],
        where: { clientId: { in: ids }, weekStart: { in: p.weeks.map(toDate) } },
      }),
      tx.weeklyOtherWork.findUnique({ where: { weekStart_authorId: { weekStart, authorId: p.pmId } } }),
      tx.weeklyOtherWork.findUnique({ where: { weekStart_authorId: { weekStart: prevWeekStart, authorId: p.pmId } } }),
    ]);
    const written = new Set(grouped.map((r) => `${r.clientId}|${ymdOf(r.weekStart)}`));
    const shownIn = (c: { id: string; projects: ContractPeriod[] }, week: string) =>
      inContract(c.projects, week, WEEKLY_GRACE_WEEKS) || written.has(`${c.id}|${week}`);
    // 한 고객사의 칸: 그 주에 겹치는 프로젝트가 2개 이상이면 프로젝트마다, 아니면 하나.
    const cardsOf = (c: (typeof clients)[number]): WeeklyBatchClient[] => {
      const ofClient = shares.filter((r) => r.clientId === c.id);
      const mine = ofClient.filter((r) => r.createdById === p.pmId);
      const curMine = mine.filter((r) => ymdOf(r.weekStart) === p.weekStart);
      const prevMine = mine.filter((r) => ymdOf(r.weekStart) === p.prevWeekStart);
      const co = ofClient
        .filter((r) => r.createdById !== p.pmId && ymdOf(r.weekStart) === p.weekStart)
        .sort((a, b) => (displayName(a.createdBy) ?? "").localeCompare(displayName(b.createdBy) ?? "", "ko"));
      const overlapping = c.projects.filter((pr) => inContract([pr], p.weekStart)).map((pr) => pr.id);
      const slots = [...new Set([...(overlapping.length > 1 ? overlapping : []), ...curMine.map((r) => r.projectId).filter(Boolean)])];
      if (slots.length === 0) slots.push("");
      const names = new Map(projectNames(c.projects).map((n, i) => [c.projects[i].id, n]));
      return slots.map((projectId, i) => {
        // 나누지 않은 칸은 전부, 나뉜 칸은 자기 것 + (첫 칸만) 나누기 전 기록.
        const here = (r: { projectId: string }) => !projectId || r.projectId === projectId || (i === 0 && !r.projectId);
        const own = curMine.find((r) => r.projectId === projectId);
        const cur = own ?? (projectId && i === 0 ? curMine.find((r) => !r.projectId) : undefined);
        return {
          id: c.id,
          name: c.name,
          share: cur ? toShareView(cur) : null,
          prevNextWeek: prevMine.filter(here).map((r) => r.nextWeek).filter(Boolean).join("\n"),
          coShares: co.filter(here).map(toShareView),
          projectId,
          projectName: projectId ? names.get(projectId) ?? "" : "",
          adopt: !!cur && !own,
        };
      });
    };
    return {
      clients: clients.filter((c) => shownIn(c, p.weekStart)).flatMap(cardsOf),
      other: other ? toOtherView(other) : null,
      prevOtherNextWeek: prevOther?.nextWeek ?? "",
      weekStatus: weekStatusOf(grouped),
      weekTotal: Object.fromEntries(p.weeks.map((w) => [w, clients.filter((c) => shownIn(c, w)).length])),
    };
  });
}

function weekStatusOf(rows: { weekStart: Date }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[ymdOf(r.weekStart)] = (out[ymdOf(r.weekStart)] ?? 0) + 1;
  return out;
}

/** 가장 이른 주간 공유 주(일요일). 월 선택 범위의 아래쪽 한계를 정하는 데 쓴다. 기록이 없으면 null. */
export function earliestWeekStart(ctx: RlsContext): Promise<string | null> {
  return withRLS(ctx, async (tx) => {
    const [a, b] = await Promise.all([
      tx.weeklyShare.aggregate({ _min: { weekStart: true } }),
      tx.weeklyOtherWork.aggregate({ _min: { weekStart: true } }),
    ]);
    const dates = [a._min.weekStart, b._min.weekStart].filter((d): d is Date => !!d).map(ymdOf).sort();
    return dates[0] ?? null;
  });
}

// ---- 히스토리용 조회 -----------------------------------------------------------------------------

export type WeeklyHistoryData = {
  pms: { id: string; name: string; partName: string | null }[]; // 파트 순서 → 이름순
  clientsByPm: Record<string, { id: string; name: string; projects: HistoryProject[] }[]>; // 공동 담당 고객사는 담당 PM 모두에게 들어간다
  shares: HistoryShare[]; // 담당자별 기록(공동 담당 고객사는 같은 주에 여러 건)
  others: HistoryOther[];
};

/**
 * 선택한 PM들의 담당 고객사와, 조회한 주(일요일 키)의 주간 공유·기타 업무 기록을 한 번에 읽는다.
 * 고객사는 조회한 주 중 하나라도 계약 중이거나 기록이 있는 곳만 돌려준다.
 * 조회 범위는 RLS가 정한다(PM은 본인 담당, 팀 관리자는 자기 팀, 최고관리자는 전체).
 * 행 구성·정렬·검색은 순수 함수(lib/weekly-history.ts)가 맡는다.
 */
export function loadWeeklyHistory(ctx: RlsContext, p: { pmIds: string[]; weeks: string[] }): Promise<WeeklyHistoryData> {
  return withRLS(ctx, async (tx) => {
    const users = await tx.user.findMany({
      where: { id: { in: p.pmIds } },
      select: { id: true, name: true, email: true, part: { select: { name: true, sortOrder: true } } },
    });
    const pms = users
      .map((u) => ({ id: u.id, name: u.name ?? u.email, partName: u.part?.name ?? null, partSort: u.part?.sortOrder ?? Number.MAX_SAFE_INTEGER }))
      .sort((a, b) => a.partSort - b.partSort || a.name.localeCompare(b.name, "ko"))
      .map(({ id, name, partName }) => ({ id, name, partName }));

    const assignments = await tx.clientManager.findMany({
      where: { userId: { in: p.pmIds }, client: { deletedAt: null } },
      select: { userId: true, client: { select: { id: true, name: true, projects: periodSelect } } },
    });
    const clientIds = [...new Set(assignments.map((a) => a.client.id))];

    const weekDates = p.weeks.map(toDate);
    const [shares, others] = await Promise.all([
      tx.weeklyShare.findMany({ where: { clientId: { in: clientIds }, weekStart: { in: weekDates } }, include: shareInclude }),
      tx.weeklyOtherWork.findMany({ where: { authorId: { in: p.pmIds }, weekStart: { in: weekDates } } }),
    ]);
    const written = new Set(shares.map((r) => r.clientId));
    const clientsByPm: WeeklyHistoryData["clientsByPm"] = {};
    for (const { userId, client: found } of assignments) {
      const client = { ...found, projects: withoutUndated(found.projects) };
      if (written.has(client.id) || p.weeks.some((w) => inContract(client.projects, w))) (clientsByPm[userId] ??= []).push(client);
    }
    return {
      pms,
      clientsByPm,
      shares: shares.map((r) => ({ ...toShareView(r), clientId: r.clientId, weekStart: ymdOf(r.weekStart), authorId: r.createdById, projectId: r.projectId })),
      others: others.map((r) => ({ ...toOtherView(r), authorId: r.authorId, weekStart: ymdOf(r.weekStart) })),
    };
  });
}

/** 히스토리를 프로젝트별로 묶을 때 쓰는 고객사의 프로젝트 목록. */
export function listHistoryProjects(ctx: RlsContext, clientId: string): Promise<HistoryProject[]> {
  return withRLS(ctx, async (tx) => withoutUndated(await tx.project.findMany({ where: { clientId, deletedAt: null }, orderBy: periodSelect.orderBy, select: periodSelect.select })));
}

/**
 * 고객사 상세 '운영 히스토리' 탭용: 이 고객사의 주간 공유 기록 전체(작성자 무관)를 최신순으로 읽는다.
 * SELECT RLS가 app_can_see_client이라, 이 고객사를 볼 수 있으면 담당 PM 전원의 기록이 보인다
 * (담당 PM 열거 없이 clientId로 바로 조회). buildHistoryRows(single)에 그대로 넘긴다.
 */
export function loadClientHistoryShares(ctx: RlsContext, clientId: string): Promise<HistoryShare[]> {
  return withRLS(ctx, async (tx) => {
    const shares = await tx.weeklyShare.findMany({ where: { clientId }, include: shareInclude });
    return shares.map((r) => ({ ...toShareView(r), clientId: r.clientId, weekStart: ymdOf(r.weekStart), authorId: r.createdById, projectId: r.projectId }));
  });
}

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getRlsContext } from "@/lib/context";
import { canViewWeeklyMembers, canWriteWeeklyShare } from "@/lib/auth/rbac";
import { prevWeek, weekLabel, weekRange, weeksOverlappingMonth } from "@/lib/week";
import { loadWeeklyBatch } from "@/lib/data/weekly-share";
import { loadFixedNotes } from "@/lib/data/fixed-note";
import { canViewOthersBatch, visibleTabs } from "./tabs";
import { WeeklyTabs } from "./WeeklyTabs";
import { WeeklyFilter, type WeekChip } from "./WeeklyFilter";
import { WeeklyMemberView } from "./WeeklyMemberView";
import { WeeklyBatch } from "./WeeklyBatch";
import { HistoryView, type HistoryParams } from "./HistoryView";
import { loadAdminLists, weeklyRange } from "./range";

type SearchParams = HistoryParams & { tab?: string; week?: string }; // 일지작성의 pm 은 최고관리자만

export default async function WeeklySharePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const user = await requireUser();
  // 정산담당자는 이 메뉴가 없다. 역할이 없으면 접근할 수 없다.
  if (!user.role || user.role === "SETTLEMENT") redirect("/");
  const ctx = getRlsContext(user);
  const writer = canWriteWeeklyShare(user.role);
  const tab = sp.tab === "history" ? "history" : "batch";
  const isLeader = user.role === "PART_LEADER";

  const range = await weeklyRange(ctx, sp.ym);
  // 관리자와 파트장은 히스토리·파트 현황에서 고를 수 있는 파트·담당자 목록이 필요하다. 파트장은 본인 파트 범위로 좁혀져 나온다.
  const viewsMembers = canViewWeeklyMembers(user.role);
  const adminLists = viewsMembers ? await loadAdminLists(user) : null;

  const header = (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">주간 공유</h1>
      </div>
      <WeeklyTabs tabs={visibleTabs(user.role)} current={tab} />
    </>
  );

  if (tab === "history") {
    return (
      <div>
        {header}
        <HistoryView ctx={ctx} user={user} writer={writer} viewsMembers={viewsMembers} isLeader={isLeader} range={range} sp={sp} adminLists={adminLists} />
      </div>
    );
  }

  // ---- 주간 공유 탭: 월(기본 = 이번 주 소속 월)과 주(일~토, 키=일요일). 미래 주는 선택할 수 없다 ----
  const { curWeek, ym, minYm, maxYm } = range;
  const weekKeys = weeksOverlappingMonth(ym.year, ym.month);
  const selectable = weekKeys.filter((k) => k <= curWeek);
  const week =
    sp.week && selectable.includes(sp.week)
      ? sp.week
      : selectable.includes(curWeek)
        ? curWeek
        : selectable[selectable.length - 1] ?? weekKeys[0];

  // ---- 일지작성의 기본은 본인 것: 담당 고객사 카드(없으면 비어 있음)와 기타 업무.
  // 최고관리자만 PM 을 골라 그 사람의 일지를 읽기 전용으로 본다. ----
  const others = canViewOthersBatch(user.role) ? (adminLists?.pms ?? []).filter((p) => p.id !== user.id) : [];
  const viewing = others.find((p) => p.id === sp.pm);
  const data = await loadWeeklyBatch(ctx, { pmId: viewing?.id ?? user.id, weekStart: week, prevWeekStart: prevWeek(week), weeks: weekKeys });
  const fixed = await loadFixedNotes(ctx, data.clients.map((c) => c.id));

  const chips: WeekChip[] = weekKeys.map((key) => {
    const n = data.weekStatus[key] ?? 0;
    const total = data.weekTotal[key] ?? 0;
    return {
      key,
      label: weekLabel(key),
      range: weekRange(key),
      status: total > 0 && n >= total ? "done" : n > 0 ? "part" : "none",
      future: key > curWeek,
    };
  });

  const pm = canViewOthersBatch(user.role)
    ? { value: viewing?.id ?? "", options: [{ value: "", label: "내 고객사" }, ...others.map((p) => ({ value: p.id, label: p.name }))] }
    : undefined;
  const filter = { ym, minYm, maxYm, weeks: chips, selectedWeek: week, pm };

  if (viewing) {
    return (
      <div>
        {header}
        <WeeklyFilter key={`${viewing.id}|${week}`} {...filter} />
        <WeeklyMemberView name={viewing.name} clients={data.clients} other={data.other} fixedNotes={fixed.notes} />
      </div>
    );
  }

  return (
    <div>
      {header}
      <WeeklyBatch
        filter={filter}
        key={`${user.id}|${week}|${ym.year}-${ym.month}`}
        weekStart={week}
        clients={data.clients}
        other={data.other}
        prevOtherNextWeek={data.prevOtherNextWeek}
        fixedNotes={fixed.notes}
        noteWritableIds={fixed.writableIds}
      />
    </div>
  );
}

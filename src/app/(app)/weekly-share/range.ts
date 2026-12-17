import { prisma } from "@/lib/db";
import { withRLS, type RlsContext } from "@/lib/rls";
import { getRlsContext } from "@/lib/context";
import type { SessionUser } from "@/lib/auth/session";
import { addMonths, parseYm, type Ym } from "@/lib/month-range";
import { currentWeek, kstToday, weekMonth, type WeekKey } from "@/lib/week";
import { earliestWeekStart } from "@/lib/data/weekly-share";

const idx = (y: Ym) => y.year * 12 + y.month;

export type WeeklyRange = {
  curWeek: WeekKey;
  ym: Ym; // 선택한 달(이동 범위 안으로 맞춘 값)
  minYm: Ym;
  maxYm: Ym;
  earliestWeek: WeekKey | null; // 가장 이른 기록 주
};

/**
 * 주간 공유 탭들이 함께 쓰는 기간 계산. 월 기본값은 이번 주 소속 월이고, 이동 범위는
 * "데이터가 있는 가장 이른 달 ~ 이번 달"이되 첫 사용 때도 지난 기록을 볼 수 있게 최소 최근 3개월은 열어 둔다.
 */
export async function weeklyRange(ctx: RlsContext, rawYm: string | undefined): Promise<WeeklyRange> {
  const now = new Date();
  const curWeek = currentWeek(now);
  const curMonth = weekMonth(curWeek);
  const today = kstToday(now);
  const todayYm: Ym = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  const maxYm = idx(curMonth) >= idx(todayYm) ? curMonth : todayYm;
  const earliestWeek = await earliestWeekStart(ctx);
  const earliestYm = earliestWeek ? weekMonth(earliestWeek) : maxYm;
  const floorYm = addMonths(maxYm, -2);
  const minYm = idx(earliestYm) < idx(floorYm) ? earliestYm : floorYm;
  const asked = parseYm(rawYm) ?? curMonth;
  const ym = idx(asked) > idx(maxYm) ? maxYm : idx(asked) < idx(minYm) ? minYm : asked;
  return { curWeek, ym, minYm, maxYm, earliestWeek };
}

export type AdminLists = {
  parts: { id: string; name: string }[];
  pms: { id: string; name: string; partId: string | null }[]; // 이름순
};

/**
 * 고를 수 있는 파트·담당자(PM·파트장) 목록. 최고관리자는 전체, 팀 관리자는 자기 팀 범위.
 * 파트장은 본인 파트 하나와 그 파트의 구성원 전원(본인 포함)만 — 파트원의 기록을 보고 파트 현황에서 본인 파트를 보기 위한 범위다
 * (실제 데이터 범위는 DB가 파트장 기준으로 따로 제한한다). 소속 파트가 없으면 파트는 비고 본인만 남는다.
 */
export async function loadAdminLists(user: SessionUser): Promise<AdminLists> {
  if (user.role === "PART_LEADER") {
    const me = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, name: true, email: true, partId: true, part: { select: { id: true, name: true } } },
    });
    if (!me) return { parts: [], pms: [] };
    const members = me.partId
      ? await prisma.user.findMany({
          where: { status: "ACTIVE", partId: me.partId, id: { not: me.id } }, // 최고관리자 등 역할과 무관하게 파트 전원
          select: { id: true, name: true, email: true, partId: true },
        })
      : [];
    const pms = [me, ...members]
      .map((u) => ({ id: u.id, name: u.name ?? u.email, partId: u.partId }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
    return { parts: me.part ? [{ id: me.part.id, name: me.part.name }] : [], pms };
  }
  const teamScope = user.role === "ADMIN" ? { teamId: user.teamId ?? "__none__" } : {};
  const [parts, pms] = await Promise.all([
    prisma.part.findMany({ where: teamScope, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    // 담당 고객사·기타 업무는 RLS 테이블이라 보는 사람의 권한 컨텍스트로 조회해야 한다(컨텍스트 없이는 비어 보인다).
    withRLS(getRlsContext(user), (tx) => tx.user.findMany({
      // PM·파트장, 그리고 담당 고객사가 있거나 기타 업무를 쓴 관리자(자기 기록이 있는 사람). 팀 관리자는 자기 팀 범위.
      where: {
        status: "ACTIVE",
        ...teamScope,
        OR: [
          { role: { in: ["PM", "PART_LEADER"] } },
          { role: { in: ["ADMIN", "SUPER_ADMIN"] }, OR: [{ managedClients: { some: {} } }, { weeklyOtherWorks: { some: {} } }] },
        ],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, partId: true },
    })),
  ]);
  return { parts, pms: pms.map((p) => ({ id: p.id, name: p.name ?? p.email, partId: p.partId })) };
}

/**
 * 파트 현황에서 고객사를 묶을 담당자 목록. 역할과 무관하게 활성 사용자 중
 * PM·파트장이거나, 파트가 지정돼 있거나(최고관리자·팀 관리자 포함), 담당 고객사가 있는 사람이다.
 * 파트가 없는 사람은 화면에서 "파트 미지정"으로 묶인다. 팀 관리자는 자기 팀 범위, 파트장은 본인 파트(adminLists와 동일).
 */
export async function loadStatusMembers(user: SessionUser, adminLists: AdminLists): Promise<AdminLists["pms"]> {
  if (user.role === "PART_LEADER") return adminLists.pms;
  const teamScope = user.role === "ADMIN" ? { teamId: user.teamId ?? "__none__" } : {};
  const users = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      ...teamScope,
      OR: [{ role: { in: ["PM", "PART_LEADER"] } }, { partId: { not: null } }, { managedClients: { some: {} } }],
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, partId: true },
  });
  return users.map((u) => ({ id: u.id, name: u.name ?? u.email, partId: u.partId }));
}

import { canManageUsers, type AppRole } from "@/lib/auth/rbac";

export type NavLink = { href: string; label: string };
export type NavNode =
  | { kind: "item"; href: string; label: string }
  | { kind: "group"; label: string; children: NavLink[] };

export function navItemsForRole(role: AppRole | null): NavNode[] {
  // 정산담당자는 지출·청구/입금 입력만 담당한다(그 외 메뉴는 숨김).
  if (role === "SETTLEMENT") {
    return [{ kind: "item", href: "/billing", label: "청구·입금 입력" }];
  }
  const nodes: NavNode[] = [];
  // 대시보드는 역할이 부여된(승인된) 사용자에게만. getRlsContext는 role null이면 throw.
  if (role) nodes.push({ kind: "item", href: "/dashboard", label: "전체 현황" });
  // 고객사 관리: 목록 + 관리 기능 통합(고객사 설정은 여기로 흡수, nav에서 제거).
  nodes.push({ kind: "item", href: "/clients", label: "고객사 관리" });
  // 운영 관리 그룹: 주간 공유 → 실적 입력 → 청구·입금 입력 순.
  const ops: NavLink[] = [];
  if (role) ops.push({ href: "/weekly-share", label: "주간 공유" });
  ops.push({ href: "/performance", label: "실적 입력" });
  if (role) ops.push({ href: "/billing", label: "청구·입금 입력" });
  nodes.push({ kind: "group", label: "운영 관리", children: ops });
  // 팀 관리·사용자 관리를 "유저 관리" 한 화면으로 통합(조직 트리 + 구성원 표). 최고관리자 전용.
  if (canManageUsers(role)) nodes.push({ kind: "item", href: "/admin/users", label: "유저 관리" });
  return nodes;
}

import { describe, it, expect } from "vitest";
import { navItemsForRole } from "@/lib/shell/nav";

const hrefs = (role: Parameters<typeof navItemsForRole>[0]) =>
  navItemsForRole(role).flatMap((n) => (n.kind === "group" ? n.children.map((c) => c.href) : [n.href]));

describe("navItemsForRole", () => {
  it("PM sees dashboard, clients, then 운영 관리 group: weekly-share/performance/billing", () => {
    expect(hrefs("PM")).toEqual(["/dashboard", "/clients", "/weekly-share", "/performance", "/billing"]);
  });
  it("SETTLEMENT sees only billing input", () => {
    expect(hrefs("SETTLEMENT")).toEqual(["/billing"]);
  });
  it("team ADMIN gets no admin links (팀 관리자는 사용자·팀 관리 없음)", () => {
    expect(hrefs("ADMIN")).toEqual(["/dashboard", "/clients", "/weekly-share", "/performance", "/billing"]);
  });
  it("PART_LEADER gets the same base items, no admin links", () => {
    expect(hrefs("PART_LEADER")).toEqual(["/dashboard", "/clients", "/weekly-share", "/performance", "/billing"]);
  });
  it("SUPER_ADMIN adds unified user management (유저 관리)", () => {
    expect(hrefs("SUPER_ADMIN")).toEqual(["/dashboard", "/clients", "/weekly-share", "/performance", "/billing", "/admin/users"]);
  });
  it("null role sees base items only (no dashboard)", () => {
    expect(hrefs(null)).toEqual(["/clients", "/performance"]);
  });
});

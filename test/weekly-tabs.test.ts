import { describe, it, expect } from "vitest";
import { canEditBids, canSeeStatusTab, canViewOthersBatch, visibleTabs } from "@/app/(app)/weekly-share/tabs";

const keys = (role: string | null) => visibleTabs(role).map((t) => t.key);

describe("주간 공유 탭 — 역할별 노출", () => {
  it("모든 역할의 주간 공유 탭은 일지작성·히스토리 둘뿐(파트현황은 전체 현황으로 이동)", () => {
    for (const role of ["SUPER_ADMIN", "ADMIN", "PART_LEADER", "PM", "SETTLEMENT", null]) {
      expect(keys(role)).toEqual(["batch", "history"]);
    }
  });
  it("파트 현황 열람 권한은 최고관리자·팀 관리자·파트장(전체 현황 게이팅에서 재사용)", () => {
    for (const role of ["SUPER_ADMIN", "ADMIN", "PART_LEADER"]) expect(canSeeStatusTab(role)).toBe(true);
    for (const role of ["PM", "SETTLEMENT", null]) expect(canSeeStatusTab(role)).toBe(false);
  });
  it("입찰 등록·수정은 최고관리자·팀 관리자만(파트장은 보기만)", () => {
    expect(canEditBids("SUPER_ADMIN")).toBe(true);
    expect(canEditBids("ADMIN")).toBe(true);
    for (const role of ["PART_LEADER", "PM", "SETTLEMENT", null]) expect(canEditBids(role)).toBe(false);
  });
});

describe("일지작성 PM 선택", () => {
  it("최고관리자만 다른 PM 의 일지를 고를 수 있다", () => {
    expect(["SUPER_ADMIN", "ADMIN", "PART_LEADER", "PM", "SETTLEMENT", null].filter(canViewOthersBatch)).toEqual(["SUPER_ADMIN"]);
  });
});

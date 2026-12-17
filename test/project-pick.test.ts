import { describe, expect, it } from "vitest";
import { projectOptions, projectNames } from "@/lib/project-pick";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const p = (id: string, name: string, start: string | null, end: string | null) => ({
  id, name, contractStart: start ? d(start) : null, contractEnd: end ? d(end) : null, createdAt: d("2026-01-01"),
});

describe("projectOptions", () => {
  it("이미 시작한 것 중 계약 시작이 가장 늦은 것이 먼저, 아직 시작 전인 것은 뒤(가까운 순)", () => {
    const ids = projectOptions(
      [p("next2", "D", "2028-01-01", null), p("old", "A", "2025-01-01", "2025-12-31"), p("open", "Z", null, null), p("next", "C", "2027-01-01", null), p("now", "B", "2026-03-01", "2027-02-28")],
      "2026-12-17",
    ).map((o) => o.id);
    expect(ids).toEqual(["now", "old", "open", "next", "next2"]);
  });

  it("이름만 쓰고, 이름이 같을 때만 계약기간을 붙인다", () => {
    expect(projectOptions([p("a", "EAP", "2026-03-01", "2027-02-28"), p("b", "교육", null, null)], "2026-12-17").map((o) => o.label))
      .toEqual(["EAP", "교육"]);
    expect(projectOptions([p("a", "EAP", "2026-01-01", "2026-12-31"), p("b", "EAP", "2025-01-01", "2025-12-31")], "2026-12-17").map((o) => o.label))
      .toEqual(["EAP 26.01.01~26.12.31", "EAP 25.01.01~25.12.31"]);
  });
});

describe("projectNames", () => {
  it("이름만 쓰고, 이름이 같으면 계약기간을 붙여 구분한다", () => {
    expect(projectNames([p("a", "EAP", "2026-01-01", "2026-12-31"), p("b", "교육", null, null)])).toEqual(["EAP", "교육"]);
    expect(projectNames([p("a", "EAP", "2026-01-01", "2026-12-31"), p("b", "EAP", "2026-12-01", "2027-11-30")]))
      .toEqual(["EAP 26.01.01~26.12.31", "EAP 26.12.01~27.11.30"]);
  });
});

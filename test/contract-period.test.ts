import { describe, it, expect } from "vitest";
import { inContract } from "@/lib/clients/contract-period";

const p = (start: string | null, end: string | null) => ({
  contractStart: start ? new Date(start) : null,
  contractEnd: end ? new Date(end) : null,
});

describe("inContract — 그 주(일~토)에 계약 중인가", () => {
  // 2026-05-10(일) ~ 05-16(토)
  const WEEK = "2026-05-10";

  it("종료일이 낀 주까지는 계약 중이고, 그 전에 끝났으면 아니다", () => {
    expect(inContract([p("2026-01-01", "2026-05-10")], WEEK)).toBe(true);
    expect(inContract([p("2026-01-01", "2026-05-09")], WEEK)).toBe(false);
  });

  it("시작일이 낀 주부터 계약 중이고, 그 뒤에 시작하면 아니다", () => {
    expect(inContract([p("2026-05-16", "2026-12-31")], WEEK)).toBe(true);
    expect(inContract([p("2026-05-17", "2026-12-31")], WEEK)).toBe(false);
  });

  it("비어 있는 날짜는 제한이 없는 것으로 본다", () => {
    expect(inContract([p(null, "2026-12-31")], WEEK)).toBe(true);
    expect(inContract([p("2026-01-01", null)], WEEK)).toBe(true);
    expect(inContract([p(null, null)], WEEK)).toBe(true);
  });

  it("프로젝트가 여러 개면 하나라도 그 주에 걸치면 계약 중이다", () => {
    const projects = [p("2025-01-01", "2025-12-31"), p("2026-03-01", "2026-12-31")];
    expect(inContract(projects, WEEK)).toBe(true);
    expect(inContract(projects, "2026-02-01")).toBe(false); // 두 계약 사이
  });

  it("프로젝트가 없으면 계약 중으로 본다", () => {
    expect(inContract([], WEEK)).toBe(true);
  });
});

describe("inContract — 종료 뒤 유예 2주(일지작성)", () => {
  // 2026-05-10(일) ~ 05-16(토)
  const WEEK = "2026-05-10";

  it("끝난 주의 다음 2주까지 보여 주고 3주째부터 뺀다", () => {
    expect(inContract([p("2026-01-01", "2026-04-26")], WEEK, 2)).toBe(true); // 4/26 주에 종료 → 2주 뒤
    expect(inContract([p("2026-01-01", "2026-04-25")], WEEK, 2)).toBe(false); // 4/19 주에 종료 → 3주 뒤
  });

  it("시작 전에는 유예가 없다", () => {
    expect(inContract([p("2026-05-17", "2026-12-31")], WEEK, 2)).toBe(false);
  });
});

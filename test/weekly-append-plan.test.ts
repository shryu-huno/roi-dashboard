import { describe, expect, it } from "vitest";
import { appendPlan } from "@/lib/weekly-share-view";

describe("지난주 계획 가져오기: 이번주 칸에 넣기", () => {
  it("비어 있으면 그대로, 쓴 내용이 있으면 아래에 붙인다", () => {
    expect(appendPlan("  ", "A 진행")).toBe("A 진행");
    expect(appendPlan("B 회의", "A 진행")).toBe("B 회의\nA 진행");
  });
  it("이미 들어 있으면 다시 붙이지 않는다(버튼을 두 번 눌러도 한 번)", () => {
    expect(appendPlan("B 회의\nA 진행", "A 진행")).toBe("B 회의\nA 진행");
    expect(appendPlan("B 회의", "")).toBe("B 회의");
  });
});

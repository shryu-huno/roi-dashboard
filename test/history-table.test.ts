import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryTable } from "@/app/(app)/weekly-share/HistoryTable";
import type { HistoryRow } from "@/lib/weekly-history";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(app)/weekly-share/actions", () => ({ submitWeeklyAction: vi.fn(), saveFixedNoteAction: vi.fn() }));

const row = (weekStart: string, text: string): HistoryRow => ({
  kind: "other",
  key: `p1|other|${weekStart}`,
  weekStart,
  pmId: "p1",
  pmName: "담당자",
  partName: "1파트",
  other: { tags: [], thisWeek: text, nextWeek: "", note: "" } as never,
});
const two = [row("2026-12-13", "최신 내용"), row("2026-12-06", "지난 내용")];

const render = (rows: HistoryRow[], extra: { single?: boolean; searching?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(HistoryTable, {
      rows,
      editableKeys: [],
      writableClientIds: [],
      grouped: !extra.single,
      single: false,
      section: null,
      scope: "범위",
      rangeLabel: "전체 기간",
      ...extra,
    }),
  );

describe("HistoryTable 주차 접기", () => {
  it("여러 주면 최신 주만 펼치고, 접힌 주에도 헤더와 건수는 보인다", () => {
    const html = render(two);
    expect(html).toContain("최신 내용");
    expect(html).not.toContain("지난 내용");
    expect(html).toContain("12월 2주차");
    expect(html).toContain("PM 1명 · 작성 1건");
    expect(html).toContain("모두 펼치기");
  });

  it("한 주만 보이면 접기 버튼이 없다", () => {
    const html = render([two[0]]);
    expect(html).not.toContain("aria-expanded");
    expect(html).not.toContain("모두 펼치기");
  });

  it("검색 중에는 모두 펼친다", () => {
    expect(render(two, { searching: true })).toContain("지난 내용");
  });

  it("고객사 하나만 볼 때는 접지 않는다", () => {
    const html = render(two, { single: true });
    expect(html).toContain("지난 내용");
    expect(html).not.toContain("모두 펼치기");
  });

  it("한 달치면 월 제목을 빼고, 여러 달이면 남긴다", () => {
    expect(render(two)).not.toContain("2026년 12월");
    const html = render([two[0], row("2026-11-15", "11월 내용")]);
    expect(html).toContain("2026년 12월");
    expect(html).toContain("2026년 11월");
  });

  it("요약(범위·기간·건수)은 화면에 보이지 않는다", () => {
    const html = render(two);
    expect(html).not.toContain("전체 기간");
    expect(html).not.toContain("기타 업무 <b");
  });
});

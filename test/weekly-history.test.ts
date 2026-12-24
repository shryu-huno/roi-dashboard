import { describe, it, expect } from "vitest";
import {
  historyWeeks, buildHistoryRows, historyText, notesForPanel,
  type HistoryOther, type HistoryShare,
} from "@/lib/weekly-history";
import type { WeeklyShareView } from "@/lib/data/weekly-share";

const CUR = "2026-11-01"; // 이번 주(일요일)

describe("historyWeeks — 조회 기간에 해당하는 주(오래된 순, 이번 주까지)", () => {
  it("week — 고른 주 하나만, 이번 주보다 뒤면 비어 있다", () => {
    expect(historyWeeks({ mode: "week", week: "2026-10-18", curWeek: CUR })).toEqual(["2026-10-18"]);
    expect(historyWeeks({ mode: "week", week: "2099-01-04", curWeek: CUR })).toEqual([]);
    expect(historyWeeks({ mode: "week", curWeek: CUR })).toEqual([]);
  });
  it("월별: 그 달과 하루라도 겹치는 주(걸친 주는 두 달 모두)", () => {
    expect(historyWeeks({ mode: "month", ym: { year: 2026, month: 10 }, curWeek: CUR })).toEqual([
      "2026-09-27", "2026-10-04", "2026-10-11", "2026-10-18", "2026-10-25",
    ]);
    // 11월: 11/29 주는 아직 오지 않아 제외
    expect(historyWeeks({ mode: "month", ym: { year: 2026, month: 11 }, curWeek: CUR })).toEqual(["2026-11-01"]);
  });
  it("월별 12월 조회에는 11/29 주가 포함된다(걸친 주). 단 이번 주 이후는 제외", () => {
    expect(historyWeeks({ mode: "month", ym: { year: 2026, month: 12 }, curWeek: "2026-12-06" })).toContain("2026-11-29");
  });
  it("전체: 가장 이른 기록 주부터 이번 주까지, 기록이 없으면 이번 주만", () => {
    expect(historyWeeks({ mode: "all", earliestWeek: "2026-10-18", curWeek: CUR })).toEqual([
      "2026-10-18", "2026-10-25", "2026-11-01",
    ]);
    expect(historyWeeks({ mode: "all", earliestWeek: null, curWeek: CUR })).toEqual([CUR]);
  });
  it("기간 선택: 시작일~종료일과 하루라도 겹치는 주, 시작이 종료보다 늦으면 빈 목록", () => {
    expect(historyWeeks({ mode: "range", from: "2026-10-14", to: "2026-10-20", curWeek: CUR })).toEqual([
      "2026-10-11", "2026-10-18",
    ]);
    expect(historyWeeks({ mode: "range", from: "2026-10-20", to: "2026-10-14", curWeek: CUR })).toEqual([]);
  });
  it("기간 선택의 시작일이 터무니없이 옛날이어도 주 수가 제한된다(가장 이른 기록 주 / 2000년 이후)", () => {
    const withEarliest = historyWeeks({ mode: "range", from: "0100-01-01", to: "", earliestWeek: "2026-10-18", curWeek: CUR });
    expect(withEarliest).toEqual(["2026-10-18", "2026-10-25", "2026-11-01"]);
    const noRecords = historyWeeks({ mode: "range", from: "0100-01-01", to: "", curWeek: CUR });
    expect(noRecords[0]).toBe("2000-01-02");
    expect(noRecords.length).toBeLessThan(2000);
  });
  it("기간 선택에서 한쪽이 비어 있으면 그쪽은 제한하지 않는다(이번 주까지)", () => {
    expect(historyWeeks({ mode: "range", from: "2026-10-20", to: "", curWeek: CUR })).toEqual([
      "2026-10-18", "2026-10-25", "2026-11-01",
    ]);
  });
});

const view = (over: Partial<WeeklyShareView> = {}): WeeklyShareView => ({
  version: 1, thisWeek: "이번", nextWeek: "다음", note: "", noSpecial: false,
  createdByName: "김서연", updatedByName: "김서연",
  createdAt: "2026-11-03T01:34:00Z", updatedAt: "2026-11-03T01:34:00Z", editedAt: null, ...over,
});
// 기록은 작성자별 1건. authorId 기본값은 p1(김서연).
const share = (clientId: string, weekStart: string, over: Partial<WeeklyShareView> = {}, authorId = "p1"): HistoryShare => ({
  ...view(over), clientId, weekStart, authorId,
});
const other = (authorId: string, weekStart: string, text = "TF 회의"): HistoryOther => ({
  tags: ["TF"], thisWeek: text, nextWeek: "", note: "", createdAt: "2026-11-03T01:34:00Z", updatedAt: "2026-11-03T01:34:00Z", editedAt: null,
  authorId, weekStart,
});

const pms = [
  { id: "p1", name: "김서연", partName: "1파트" },
  { id: "p2", name: "이승준", partName: "1파트" },
  { id: "p3", name: "박도윤", partName: "2파트" },
];
const clientsByPm = {
  p1: [{ id: "cB", name: "B사" }, { id: "cA", name: "A사" }], // 이름 정렬은 호출 쪽 책임이 아니라 빌더가 한다
  p2: [{ id: "cB", name: "B사" }], // B사는 p1·p2 공동 담당
  p3: [{ id: "cC", name: "C사" }],
};
const base = {
  pms, clientsByPm, shares: [] as HistoryShare[], others: [] as HistoryOther[],
  weeks: ["2026-10-25", "2026-11-01"], clientFilter: "", query: "",
};

describe("buildHistoryRows — 파트 > PM > 고객사 > 주차(최신순)", () => {
  it("PM 순서, 고객사 이름순, 주차 최신순으로 정렬한다", () => {
    const rows = buildHistoryRows({
      ...base,
      shares: [
        share("cA", "2026-10-25"), share("cA", "2026-11-01"), share("cB", "2026-11-01"),
        share("cB", "2026-11-01", { createdByName: "이승준" }, "p2"), share("cC", "2026-11-01", {}, "p3"),
      ],
    });
    expect(rows.map((r) => (r.kind === "client" ? `${r.pmId}/${r.clientName}/${r.weekStart}` : "other"))).toEqual([
      "p1/A사/2026-11-01", "p1/A사/2026-10-25", "p1/B사/2026-11-01",
      "p2/B사/2026-11-01", // 공동 담당 고객사: 각자 쓴 기록이 각자 아래에 나온다
      "p3/C사/2026-11-01",
    ]);
  });

  it("기타 업무는 그 PM의 고객사 줄 뒤에 붙는다", () => {
    const rows = buildHistoryRows({ ...base, shares: [share("cA", "2026-11-01")], others: [other("p1", "2026-11-01"), other("p3", "2026-10-25")] });
    expect(rows.map((r) => `${r.pmId}:${r.kind}`)).toEqual(["p1:client", "p1:other", "p3:other"]);
  });

  it("여러 고객사를 볼 때는 미작성 행을 만들지 않는다", () => {
    const rows = buildHistoryRows({ ...base, shares: [share("cA", "2026-11-01")] });
    expect(rows.filter((r) => r.kind === "client" && !r.share)).toHaveLength(0);
    expect(rows).toHaveLength(1);
  });

  it("PM 아래에는 그 PM이 쓴 기록만 나온다(공동 담당자가 쓴 기록은 나오지 않는다)", () => {
    const rows = buildHistoryRows({ ...base, shares: [share("cB", "2026-11-01", { thisWeek: "p1의 일지" })] });
    expect(rows.map((r) => (r.kind === "client" ? `${r.pmId}/${r.clientName}` : "other"))).toEqual(["p1/B사"]);
    const row = rows[0];
    expect(row.kind === "client" && row.authorId).toBe("p1");
  });

  it("검색어가 있으면 내용·고객사·구분이 맞는 기록만 남는다", () => {
    const rows = buildHistoryRows({
      ...base, query: "보고서",
      shares: [share("cA", "2026-11-01", { thisWeek: "분기 보고서 정리" }), share("cC", "2026-11-01", { thisWeek: "미팅" }, "p3")],
    });
    expect(rows.map((r) => (r.kind === "client" ? r.clientName : ""))).toEqual(["A사"]);
    const byName = buildHistoryRows({ ...base, query: "c사", shares: [share("cC", "2026-11-01", {}, "p3")] });
    expect(byName).toHaveLength(1);
    const byTag = buildHistoryRows({ ...base, query: "tf", others: [other("p1", "2026-11-01")] });
    expect(byTag).toHaveLength(1);
  });

  it("고객사 하나를 고르면 같은 주의 공동 담당자 기록이 작성자 이름순으로 나란히 보인다", () => {
    const rows = buildHistoryRows({
      ...base, clientFilter: "cB",
      shares: [
        share("cB", "2026-11-01", { createdByName: "이승준", thisWeek: "p2 내용" }, "p2"),
        share("cB", "2026-11-01", { createdByName: "김서연", thisWeek: "p1 내용" }, "p1"),
      ],
    });
    const got = rows.map((r) => (r.kind === "client" ? `${r.weekStart}/${r.share?.createdByName ?? "미작성"}/${r.authorId}` : ""));
    expect(got).toEqual(["2026-11-01/김서연/p1", "2026-11-01/이승준/p2", "2026-10-25/미작성/null"]);
  });

  it("고객사 하나를 고르면 PM 구분 없이 그 고객사의 주차만(미작성 주차 포함) 최신순으로 보인다", () => {
    const rows = buildHistoryRows({ ...base, clientFilter: "cB", shares: [share("cB", "2026-11-01")] });
    expect(rows.map((r) => `${r.pmId}/${r.kind === "client" ? r.weekStart : ""}/${r.kind === "client" && !!r.share}`)).toEqual([
      "null/2026-11-01/true", "null/2026-10-25/false",
    ]);
  });

  it("'기타 업무'만 고르면 기타 업무 행만 보인다", () => {
    const rows = buildHistoryRows({
      ...base, clientFilter: "other", shares: [share("cA", "2026-11-01")], others: [other("p1", "2026-11-01")],
    });
    expect(rows.map((r) => r.kind)).toEqual(["other"]);
  });
});

describe("historyText — 복사용 텍스트", () => {
  it("주차는 구역 제목에 한 번만, 파트·PM·고객사 순 들여쓰기, 이번주/다음주(줄바꿈은 ' / '), 작성자·시간·주차 줄은 없다", () => {
    const rows = buildHistoryRows({
      ...base, weeks: ["2026-11-01"],
      shares: [share("cA", "2026-11-01", { thisWeek: "상담 5건\n보고서 정리", nextWeek: "상담 6건", note: "일정 조정" })],
      others: [other("p1", "2026-11-01", "TF 회의")],
    });
    const text = historyText(rows, { scope: "PM 3명", rangeLabel: "2026년 11월", grouped: true });
    expect(text).toContain("[주간공유] PM 3명 · 2026년 11월");
    expect(text).toContain("■ 2026년 11월 1주차");
    expect(text.match(/11월 1주차/g)).toHaveLength(1); // 고객사마다 주차를 되풀이하지 않는다
    expect(text).toContain("[1파트]");
    expect(text).toContain("● 김서연");
    expect(text).toContain("▸ A사");
    expect(text).toContain("- 이번주: 상담 5건 / 보고서 정리");
    expect(text).toContain("다음주: 상담 6건");
    expect(text).toContain("비고: 일정 조정");
    expect(text).toContain("▸ 기타 업무 [TF]");
    expect(text).not.toContain("작성:");
    expect(text).not.toContain("11/3(화)");
  });
  it("특이사항 없음은 '- 특이사항 없음' 한 줄", () => {
    const rows = buildHistoryRows({
      ...base, weeks: ["2026-11-01"],
      shares: [share("cA", "2026-11-01", { noSpecial: true, thisWeek: "", nextWeek: "" })],
    });
    const text = historyText(rows, { scope: "내 고객사 전체", rangeLabel: "전체 기간", grouped: false });
    expect(text).toContain("▸ A사\n    - 특이사항 없음\n");
    expect(text).not.toContain("B사");
    expect(text).not.toContain("주차:");
  });
  it("여러 주가 섞이면 주차별 구역으로 나누고 최신 주가 위, 각 구역 안에서 파트·PM을 다시 묶는다", () => {
    const rows = buildHistoryRows({
      ...base, weeks: ["2026-10-25", "2026-11-01"],
      shares: [
        share("cA", "2026-10-25", { thisWeek: "지난주 일" }),
        share("cA", "2026-11-01", { thisWeek: "이번주 일" }),
      ],
    });
    const text = historyText(rows, { scope: "PM 3명", rangeLabel: "2026년 10~11월", grouped: true });
    const iNew = text.indexOf("■ 2026년 11월 1주차");
    const iOld = text.indexOf("■ 2026년 10월 4주차");
    expect(iNew).toBeGreaterThan(-1);
    expect(iOld).toBeGreaterThan(iNew);
    expect(text.slice(iNew, iOld)).toContain("이번주 일");
    expect(text.slice(iOld)).toContain("지난주 일");
    expect(text.slice(iOld)).toContain("[1파트]"); // 구역마다 파트가 다시 나온다
  });
  it("고객사 하나만 볼 때 같은 주에 작성자가 여러 명이면 작성자별로 줄을 나눈다", () => {
    const rows = buildHistoryRows({
      ...base, clientFilter: "cB", weeks: ["2026-11-01"],
      shares: [
        share("cB", "2026-11-01", { createdByName: "김서연", thisWeek: "p1 내용" }, "p1"),
        share("cB", "2026-11-01", { createdByName: "이승준", thisWeek: "p2 내용" }, "p2"),
      ],
    });
    const text = historyText(rows, { scope: "B사", rangeLabel: "2026년 11월", grouped: false, single: true });
    expect(text).toContain("▸ 김서연\n    - 이번주: p1 내용");
    expect(text).toContain("▸ 이승준\n    - 이번주: p2 내용");
  });
  it("고객사 하나를 볼 때 나오는 미작성 행은 복사에서 뺀다", () => {
    const rows = buildHistoryRows({ ...base, clientFilter: "cA", shares: [share("cA", "2026-11-01")] });
    expect(rows).toHaveLength(2); // 10/25는 미작성 행
    const text = historyText(rows, { scope: "A사", rangeLabel: "전체 기간", grouped: false, single: true });
    expect(text).not.toContain("10월 4주차");
  });
  it("고객사 하나만 볼 때는 고객사 줄 없이 주차 구역 아래 바로 내용", () => {
    const rows = buildHistoryRows({ ...base, clientFilter: "cA", weeks: ["2026-11-01"], shares: [share("cA", "2026-11-01", { thisWeek: "내용" })] });
    const text = historyText(rows, { scope: "A사", rangeLabel: "2026년 11월", grouped: false, single: true });
    expect(text).toContain("■ 2026년 11월 1주차\n- 이번주: 내용");
    expect(text).not.toContain("▸");
  });
});

describe("historyText — 고정메모", () => {
  const opt = { scope: "A사", rangeLabel: "전체 기간", grouped: false, single: true };

  it("고정메모는 제목 바로 아래에 줄바꿈을 유지한 채 한 번만 넣는다", () => {
    const rows = buildHistoryRows({
      pms: [], clientsByPm: { x: [{ id: "a", name: "A사" }] }, others: [], weeks: ["2026-11-01", "2026-10-25"],
      shares: ["2026-11-01", "2026-10-25"].map((weekStart) => ({
        clientId: "a", weekStart, authorId: "p", version: 1, thisWeek: "내용", nextWeek: "", note: "", noSpecial: false,
        createdByName: "p", updatedByName: "p", createdAt: "", updatedAt: "", editedAt: null,
      })),
      clientFilter: "a", query: "",
    });
    const text = historyText(rows, { ...opt, fixedNote: "첫 줄\n둘째 줄" });
    expect(text.startsWith("[주간공유] A사 · 전체 기간\n\n[고정메모]\n첫 줄\n둘째 줄\n\n■ ")).toBe(true);
    expect(text.match(/\[고정메모\]/g)).toHaveLength(1);
  });

  it("고정메모가 비어 있으면 넣지 않는다", () => {
    expect(historyText([], { ...opt, fixedNote: "" })).toBe(historyText([], opt));
  });
});

describe("notesForPanel — 표 위에 모아 보여 줄 고정메모의 고객사", () => {
  const clients = [{ id: "b", name: "B사" }, { id: "a", name: "A사" }, { id: "c", name: "C사" }];
  const notes = { a: { content: "로그인 개선 요청(SSO)" }, b: { content: "월말 보고" }, c: { content: "" } };
  const rowFor = (clientId: string) => ({ kind: "client" as const, clientId });
  const ids = (rows: ReturnType<typeof rowFor>[], query = "") =>
    notesForPanel({ clients, notes, rows, query }).map((c) => c.id);

  it("일지가 없어도 내용 있는 고정메모는 이름순으로 모두 나온다", () => {
    expect(ids([])).toEqual(["a", "b"]);
  });
  it("표에 나오는 고객사도 빼지 않는다", () => {
    expect(ids([rowFor("a")])).toEqual(["a", "b"]);
  });
  it("검색 중에도 표에 나오는 고객사의 메모는 남긴다(표의 [메모]가 가리킬 곳)", () => {
    expect(ids([rowFor("b")], "sso")).toEqual(["a", "b"]);
    expect(ids([rowFor("c")], "sso")).toEqual(["a"]); // 메모가 없는 고객사는 넣지 않는다
  });
  it("검색어는 고정메모 내용(대소문자 무관)과 고객사명에서 찾는다", () => {
    expect(ids([], " sso ")).toEqual(["a"]);
    expect(ids([], "B사")).toEqual(["b"]);
    expect(ids([], "없는 말")).toEqual([]);
  });
});

describe("프로젝트가 2개 이상인 고객사", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const projects = [
    { id: "p1", name: "EAP", contractStart: d("2026-01-01"), contractEnd: d("2026-12-31") },
    { id: "p2", name: "교육", contractStart: d("2026-11-01"), contractEnd: d("2027-10-31") },
  ];
  const share = (weekStart: string, projectId: string, thisWeek: string): HistoryShare => ({
    clientId: "c", weekStart, authorId: "u", projectId, version: 1, thisWeek, nextWeek: "", note: "", noSpecial: false,
    createdByName: "김", updatedByName: "김", createdAt: "", updatedAt: "", editedAt: null,
  });
  const build = (shares: HistoryShare[], clientFilter: string) =>
    buildHistoryRows({
      pms: [{ id: "u", name: "김", partName: null }],
      clientsByPm: { u: [{ id: "c", name: "가", projects }] },
      shares, others: [], weeks: ["2026-10-25", "2026-11-01"], clientFilter, query: "",
    });
  const brief = (rows: ReturnType<typeof build>) =>
    rows.map((r) => (r.kind === "client" ? [r.projectName, r.weekStart, r.share?.thisWeek ?? null] : null));

  it("고객사 하나를 보면 최근 시작 프로젝트부터 묶고, 나누지 않은 기록은 그 주의 계약기간으로 넣는다", () => {
    const rows = build([share("2026-10-25", "", "예전"), share("2026-11-01", "p1", "A"), share("2026-11-01", "p2", "B")], "c");
    expect(brief(rows)).toEqual([["교육", "2026-11-01", "B"], ["EAP", "2026-11-01", "A"], ["EAP", "2026-10-25", "예전"]]);
  });
  it("종료 뒤 2주 안에 쓴 기록은 다음 계약이 아니라 끝난 프로젝트로 넣는다", () => {
    const rows = buildHistoryRows({
      pms: [{ id: "u", name: "김", partName: null }],
      clientsByPm: { u: [{ id: "c", name: "가", projects: [
        { id: "old", name: "EAP", contractStart: d("2026-01-01"), contractEnd: d("2026-10-20") },
        { id: "new", name: "교육", contractStart: d("2027-01-01"), contractEnd: d("2027-12-31") },
      ] }] },
      shares: [share("2026-11-01", "", "마무리")], others: [], weeks: ["2026-11-01"], clientFilter: "c", query: "",
    });
    expect(brief(rows)).toEqual([["EAP", "2026-11-01", "마무리"]]);
  });
  it("겹치는 주에 한쪽만 쓰면 다른 쪽은 미작성", () => {
    const rows = build([share("2026-11-01", "p2", "B")], "c");
    expect(brief(rows)).toEqual([["교육", "2026-11-01", "B"], ["EAP", "2026-11-01", null], ["EAP", "2026-10-25", null]]);
  });
  it("전체 보기: 같은 주의 프로젝트별 기록이 모두 나오고 복사 글에도 이름이 붙는다", () => {
    const rows = build([share("2026-11-01", "p1", "A"), share("2026-11-01", "p2", "B")], "");
    expect(brief(rows)).toEqual([["교육", "2026-11-01", "B"], ["EAP", "2026-11-01", "A"]]);
    const text = historyText(rows, { scope: "s", rangeLabel: "r", grouped: false });
    expect(text).toContain("▸ 가 · 교육");
    expect(text).toContain("▸ 가 · EAP");
  });
});

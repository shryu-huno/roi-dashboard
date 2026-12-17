"use client";

import { Fragment, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { submitWeeklyAction } from "./actions";
import { FixedNoteBox } from "./FixedNoteBox";
import type { FixedNoteView } from "@/lib/data/fixed-note";
import { historyText, type HistoryRow } from "@/lib/weekly-history";
import { ymValue } from "@/lib/month-range";
import { weekLabel, weekMonth, weekRange } from "@/lib/week";
import { cardKey } from "@/lib/weekly-share-view";
import type { OtherWorkView, WeeklyShareView } from "@/lib/data/weekly-share";

type Draft = { thisWeek: string; nextWeek: string; note: string; noSpecial: boolean };

// 가운데 정렬. 열 폭은 colgroup으로 고정(table-fixed)해서 월별 표마다 같은 열이 같은 위치에 오게 한다.
const thCls = "px-3 py-3 text-center text-sm font-bold text-[var(--color-muted)]";
const tdCls = "px-3 py-3 text-center align-middle break-words border-r border-[var(--color-border)] last:border-r-0";
// 이번주·다음주·비고 내용 칸은 왼쪽 정렬(여러 줄 글이라 가운데 정렬은 읽기 어렵다).
const txtCls = "px-3 py-3 text-left align-middle break-words whitespace-pre-line leading-relaxed border-r border-[var(--color-border)] last:border-r-0";
const areaCls =
  "min-h-[84px] w-full min-w-0 resize-y rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm leading-relaxed outline-none focus:border-[var(--color-primary)] disabled:bg-[var(--color-bg)]";
const toolBtn = "rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm font-medium text-[var(--color-fg)] disabled:opacity-50";
// 빈칸 표시는 왼쪽 정렬 칸 안에서도 가운데에 둔다.
const dash = <span className="block text-center">—</span>;

// 열 폭(%). 고객사·PM 열 유무에 따라 합이 100이 되도록 세 가지 배치를 쓴다.
function columnWidths(grouped: boolean, single: boolean): number[] {
  if (grouped) return [8, 18, 26, 26, 14, 8]; // PM · 고객사 · 이번주 · 다음주 · 비고 · 작성
  if (single) return [10, 28, 28, 18, 16]; // 주차 · 이번주 · 다음주 · 비고 · 작성
  return [19, 29, 29, 15, 8]; // 고객사 · 이번주 · 다음주 · 비고 · 작성
}

function sectionsOf(rows: HistoryRow[], single: string | null): { title: string; rows: HistoryRow[] }[] {
  if (single) {
    // 프로젝트가 2개 이상이면 프로젝트마다 한 구역(rows가 이미 프로젝트 순서다).
    const byProject = new Map<string, HistoryRow[]>();
    for (const r of rows) {
      const name = (r.kind === "client" && r.projectName) || single;
      byProject.set(name, [...(byProject.get(name) ?? []), r]);
    }
    return byProject.size ? [...byProject].map(([title, list]) => ({ title, rows: list })) : [{ title: single, rows }];
  }
  // 주의 소속 월(4일 이상 걸친 달)별로 나누고 최근 달부터. 같은 달 안의 순서(PM→고객사→주차)는 그대로 둔다.
  const map = new Map<number, { title: string; rows: HistoryRow[] }>();
  for (const r of rows) {
    const m = weekMonth(r.weekStart);
    const k = m.year * 12 + m.month;
    const e = map.get(k) ?? { title: `${m.year}년 ${m.month}월`, rows: [] };
    e.rows.push(r);
    map.set(k, e);
  }
  return [...map.entries()].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
}

export function HistoryTable({
  rows, editableKeys, writableClientIds, grouped, single, section, scope, rangeLabel, missing = 0,
  singleNote = null, memos = [], searching = false,
}: {
  rows: HistoryRow[];
  editableKeys: string[];
  writableClientIds: string[]; // 보는 사람이 일지를 쓸 수 있는(담당) 고객사. 미작성 행의 "작성하기"는 이 고객사에만 보인다
  grouped: boolean; // 관리자 보기: 파트·PM 구분
  single: boolean; // 고객사 하나만 보기
  section: string | null; // 월별 조회면 그 달 제목 한 구역, 아니면 null(주의 소속 월별 구역)
  scope: string;
  rangeLabel: string;
  missing?: number; // 고객사 하나를 볼 때의 미작성 주 수
  singleNote?: { clientId: string; note: FixedNoteView | null; canWrite: boolean } | null; // 고객사 하나를 볼 때의 고정메모
  memos?: { clientId: string; name: string; note: FixedNoteView; canWrite: boolean }[]; // 여러 고객사를 볼 때 표 위에 모아 보여 주는 고정메모
  searching?: boolean; // 검색 중에는 결과가 가려지지 않게 모든 주를 펼친 채 시작한다
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [overrides, setOverrides] = useState<Record<string, WeeklyShareView | OtherWorkView>>({});
  // 저장 직후에는 서버 새로고침이 오기 전까지 방금 저장한 내용을 보여 주되, 새 서버 데이터가 오면 버린다
  // (남겨 두면 공동 담당 PM이 그 사이 고친 내용을 가리고, 다음 저장이 낡은 version으로 충돌한다).
  const [seenRows, setSeenRows] = useState(rows);
  if (rows !== seenRows) {
    setSeenRows(rows);
    setOverrides({});
  }
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ thisWeek: "", nextWeek: "", note: "", noSpecial: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [modal, setModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [memoListOpen, setMemoListOpen] = useState(memos.length <= 5); // 많으면 접은 채 시작
  const [focus, setFocus] = useState({ clientId: "", n: 0 }); // 표의 [메모]로 고른 고객사
  const memoClients = new Set(memos.map((m) => m.clientId));
  const editable = new Set(editableKeys);
  const writable = new Set(writableClientIds);

  const view: HistoryRow[] = rows.map((r) => {
    const o = overrides[r.key];
    if (!o) return r;
    return r.kind === "client" ? { ...r, share: o as WeeklyShareView } : { ...r, other: o as OtherWorkView };
  });

  function showMemo(clientId: string) {
    setMemoListOpen(true);
    setFocus((f) => ({ clientId, n: f.n + 1 }));
    requestAnimationFrame(() => document.getElementById(`memo-${clientId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function startEdit(r: HistoryRow) {
    const src = r.kind === "client" ? r.share! : r.other;
    setDraft({ thisWeek: src.thisWeek, nextWeek: src.nextWeek, note: src.note, noSpecial: r.kind === "client" ? r.share!.noSpecial : false });
    setMsg(null);
    setEditing(r.key);
  }

  function save(r: HistoryRow) {
    startTransition(async () => {
      setMsg(null);
      const out = await submitWeeklyAction(
        r.kind === "client"
          ? { weekStart: r.weekStart, entries: [{ clientId: r.clientId, projectId: r.projectId, ...draft, version: r.share!.version }], other: null }
          : { weekStart: r.weekStart, entries: [], other: { tags: r.other.tags, thisWeek: draft.thisWeek, nextWeek: draft.nextWeek, note: draft.note } },
      );
      if (!out.ok) {
        setMsg(out.error);
        return;
      }
      const res = out.result;
      if (r.kind === "client") {
        const conflict = res.conflicts.find((c) => c.clientId === r.clientId && c.projectId === (r.projectId ?? ""));
        if (conflict) {
          setMsg("다른 화면에서 방금 수정했어요. 최신 내용으로 바꿨으니 확인한 뒤 다시 수정해 주세요.");
          setEditing(null);
          router.refresh();
          return;
        }
        if (res.rejected.length) {
          setMsg("이미 제출한 내용을 모두 비울 수는 없어요. 내용을 입력해 주세요.");
          return;
        }
        const cur = res.current[cardKey(r.clientId, r.projectId ?? "")];
        if (cur) setOverrides((o) => ({ ...o, [r.key]: cur }));
      } else {
        if (res.other === "rejected") {
          setMsg("이미 제출한 기타 업무를 모두 비울 수는 없어요. 내용을 입력해 주세요.");
          return;
        }
        if (res.otherCurrent) setOverrides((o) => ({ ...o, [r.key]: res.otherCurrent! }));
      }
      setEditing(null);
      router.refresh();
      setToast("저장했어요");
      setTimeout(() => setToast(null), 3000);
    });
  }

  const text = historyText(view, { scope, rangeLabel, grouped, single, fixedNote: singleNote?.note?.content });
  const copyable = view.some((r) => r.kind === "other" || r.share);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setToast("복사했어요");
    } catch {
      textRef.current?.focus();
      textRef.current?.select();
      setToast("텍스트를 선택했어요. Ctrl+C로 복사해 주세요");
    }
    setTimeout(() => setToast(null), 3000);
  }

  const cols = (grouped ? 2 : single ? 0 : 1) + (single ? 5 : 4); // 주차 열은 고객사 하나를 볼 때만
  const sections = sectionsOf(view, section);
  // 고객사 하나를 프로젝트별로 볼 때는 구역을 접고 펼친다. 기본은 첫(최근) 프로젝트만 펼침.
  const byProject = single && view.some((r) => r.kind === "client" && r.projectName);
  const [openedProjects, setOpenedProjects] = useState<Record<string, boolean>>({});

  // 여러 주가 보이면 주차별로 접을 수 있다(고객사 하나만 볼 때는 이어 읽는 화면이라 제외). 기본은 최신 주만 펼침.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const weekKeys = [...new Set(view.map((r) => r.weekStart))].sort().reverse();
  const collapsible = !single && weekKeys.length > 1;
  const isOpen = (week: string) => !collapsible || (toggled[week] ?? (searching || week === weekKeys[0]));
  const allOpen = weekKeys.every(isOpen);

  function weekSummary(week: string) {
    const written = view.filter((r) => r.weekStart === week && (r.kind === "other" || r.share));
    const count = `작성 ${written.length}건`;
    return grouped ? `PM ${new Set(written.map((r) => r.pmId)).size}명 · ${count}` : count;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 고정메모는 표·버튼과 별개인 자기 구역. 접어도 지우지 않고 숨긴다(작성 중인 메모 유지, [메모]로 바로 이동) */}
      {memos.length > 0 && (
        <div className="rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <button
            type="button"
            aria-expanded={memoListOpen}
            onClick={() => setMemoListOpen((v) => !v)}
            className="flex w-full items-center gap-2 px-5 py-3 text-left text-sm font-semibold"
          >
            <span className="text-[var(--color-primary)]">{memoListOpen ? "▾" : "▸"}</span>
            고정메모 {memos.length}곳
          </button>
          <div className={memoListOpen ? "flex flex-col gap-2 border-t border-[var(--color-border)] p-4" : "hidden"}>
            {memos.map((m) => (
              <div key={m.clientId} id={`memo-${m.clientId}`}>
                <FixedNoteBox
                  clientId={m.clientId}
                  note={m.note}
                  canWrite={m.canWrite}
                  title={`${m.name} 고정메모`}
                  barLabel={m.name}
                  openSignal={focus.clientId === m.clientId ? focus.n : 0}
                  defaultOpen={false}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      {singleNote && (singleNote.note?.content || singleNote.canWrite) && (
        <div className="flex flex-wrap gap-2 px-1">
          <FixedNoteBox key={singleNote.clientId} {...singleNote} defaultOpen={false} />
        </div>
      )}

      {/* 표에 대한 줄: 표 바로 위에 붙인다. 왼쪽은 미작성, 오른쪽은 버튼 */}
      <div className="-mb-2 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-sm text-[var(--color-muted)]">
        {single && missing > 0 && <span>미작성 <b className="text-[var(--color-fg)]">{missing}</b>주</span>}
        <div className="ml-auto flex gap-2">
          {collapsible && (
            <button
              type="button"
              onClick={() => setToggled(Object.fromEntries(weekKeys.map((w) => [w, !allOpen])))}
              className={toolBtn}
            >
              {allOpen ? "모두 접기" : "모두 펼치기"}
            </button>
          )}
          <button type="button" disabled={!copyable} onClick={() => setModal(true)} className={toolBtn}>
            텍스트 복사
          </button>
        </div>
      </div>

      {msg && <p role="status" className="rounded-[10px] border border-[var(--color-danger)] px-4 py-2 text-sm text-[var(--color-danger)]">{msg}</p>}

      {view.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-[var(--color-border)] p-8 text-center text-[var(--color-muted)]">
          조건에 맞는 주간공유가 없어요.
        </p>
      ) : (
        sections.map((sec, secIndex) => {
          const secOpen = !byProject || (openedProjects[sec.title] ?? (searching || secIndex === 0));
          let lastPart: string | null = null;
          let lastGroup = "";
          let lastWeek = "";
          // 여러 고객사를 볼 때는 주차(최신순)로 묶는다. 같은 주 안의 PM→고객사 순서는 유지된다(안정 정렬).
          const secRows = single ? sec.rows : [...sec.rows].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
          // PM 칸 병합: 같은 주·같은 PM의 이어지는 행을 첫 행 하나로 합친다.
          const pmSpans = new Map<string, number>();
          let spanHead: HistoryRow | null = null;
          for (const r of secRows) {
            if (!grouped || !r.pmId) continue;
            if (spanHead && spanHead.pmId === r.pmId && spanHead.weekStart === r.weekStart) {
              pmSpans.set(spanHead.key, pmSpans.get(spanHead.key)! + 1);
            } else {
              spanHead = r;
              pmSpans.set(r.key, 1);
            }
          }
          return (
            <section key={sec.title} className="overflow-hidden rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)]">
              {/* 여러 고객사의 한 달치면 주차 줄만으로 충분해 월 제목을 뺀다. 고객사 하나를 볼 때는 연도를 알 수 있게 남긴다 */}
              {(single || sections.length > 1) && (
                <div className="border-b border-[var(--color-border)] px-5 py-3">
                  <h2 className="text-base font-semibold">
                    {byProject ? (
                      <button
                        type="button"
                        aria-expanded={secOpen}
                        onClick={() => setOpenedProjects((o) => ({ ...o, [sec.title]: !secOpen }))}
                        className="flex w-full items-center gap-2 text-left"
                      >
                        <span className="text-[var(--color-primary)]">{secOpen ? "▾" : "▸"}</span>
                        {sec.title}
                      </button>
                    ) : (
                      sec.title
                    )}
                  </h2>
                </div>
              )}
              <div className={secOpen ? "overflow-x-auto" : "hidden"}>
                <table className="w-full min-w-[980px] table-fixed text-sm">
                  <colgroup>
                    {columnWidths(grouped, single).map((w, i) => (
                      <col key={i} style={{ width: `${w}%` }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--color-border)]">
                      {grouped && <th className={thCls}>PM</th>}
                      {!single && <th className={thCls}>고객사</th>}
                      {single && <th className={thCls}>주차</th>}
                      <th className={thCls}>이번주</th>
                      <th className={thCls}>다음주</th>
                      <th className={thCls}>비고</th>
                      <th className={thCls}>작성</th>
                    </tr>
                  </thead>
                  <tbody>
                    {secRows.map((r) => {
                      const showWeekRow = !single && r.weekStart !== lastWeek;
                      if (showWeekRow) {
                        lastPart = null;
                        lastGroup = "";
                      }
                      const showPart = grouped && r.pmId && (r.partName ?? "파트 미지정") !== lastPart;
                      if (showPart) {
                        lastPart = r.partName ?? "파트 미지정";
                        lastGroup = "";
                      }
                      const pmSpan = pmSpans.get(r.key); // 병합 칸의 첫 행에만 값이 있다
                      const group = `${r.pmId ?? "-"}/${r.kind === "client" ? `${r.clientId}/${r.projectName ?? ""}` : "other"}`;
                      const showGroup = !single && group !== lastGroup;
                      const open = isOpen(r.weekStart);
                      lastGroup = group;

                      // 고객사 하나를 볼 때 같은 주에 작성자별 행이 이어지면 주차는 첫 행에만 적는다.
                      const showWeek = r.weekStart !== lastWeek;
                      lastWeek = r.weekStart;
                      const isEditing = editing === r.key;
                      const src = r.kind === "client" ? r.share : r.other;
                      const missing = r.kind === "client" && !r.share;
                      const noSpecial = r.kind === "client" && !!r.share?.noSpecial;
                      return (
                        <Fragment key={r.key}>
                          {showWeekRow && (
                            <tr className="border-b border-[var(--color-border)] bg-[var(--color-hover)]">
                              <td colSpan={cols} className="px-5 py-2 text-sm tabular-nums">
                                {collapsible ? (
                                  <button
                                    type="button"
                                    aria-expanded={open}
                                    onClick={() => setToggled((t) => ({ ...t, [r.weekStart]: !open }))}
                                    className="flex w-full items-center gap-2 text-left"
                                  >
                                    <span className="text-[var(--color-primary)]">{open ? "▾" : "▸"}</span>
                                    <b className="font-bold text-[var(--color-primary)]">{weekLabel(r.weekStart)}</b>
                                    <span className="text-xs text-[var(--color-muted)]">{weekRange(r.weekStart)}</span>
                                    <span className="text-xs text-[var(--color-muted)]">{weekSummary(r.weekStart)}</span>
                                  </button>
                                ) : (
                                  <>
                                    <b className="font-bold text-[var(--color-primary)]">{weekLabel(r.weekStart)}</b>
                                    <span className="ml-2 text-xs text-[var(--color-muted)]">{weekRange(r.weekStart)}</span>
                                  </>
                                )}
                              </td>
                            </tr>
                          )}
                          {open && (
                            <>
                            {showPart && (
                              <tr className="bg-[var(--color-bg)]">
                                {/* 파트명은 PM 열 폭 안에서 이름 위에 가운데 정렬 */}
                                <td className="px-3 py-2 text-center text-sm font-bold">{r.partName ?? "파트 미지정"}</td>
                                <td colSpan={cols - 1} />
                              </tr>
                            )}
                            <tr className={`border-b border-[var(--color-border)] ${missing ? "text-[var(--color-muted)]" : ""}`}>
                              {grouped && pmSpan && <td rowSpan={pmSpan} className={`${tdCls} font-bold`}>{r.pmName}</td>}
                              {!single && (
                                <td className={`${tdCls} break-keep font-semibold`}>
                                  {showGroup ? (
                                    r.kind === "client" ? (
                                      <>
                                        {r.clientName}
                                        {r.projectName && <span className="mt-0.5 block text-xs font-normal text-[var(--color-muted)]">{r.projectName}</span>}
                                      </>
                                    ) : (
                                      <span className="rounded bg-[var(--color-hover)] px-2 py-0.5 text-xs font-semibold text-[var(--color-primary)]">기타 업무</span>
                                    )
                                  ) : (
                                    ""
                                  )}
                                  {showGroup && r.kind === "client" && memoClients.has(r.clientId) && (
                                    <button
                                      type="button"
                                      aria-label={`${r.clientName} 고정메모 보기`}
                                      onClick={() => showMemo(r.clientId)}
                                      className="ml-1.5 whitespace-nowrap rounded border border-[var(--color-border)] bg-[var(--color-bg)] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[var(--color-primary)]"
                                    >
                                      메모
                                    </button>
                                  )}
                                </td>
                              )}
                              {single && (
                                <td className={tdCls}>
                                  {showWeek && <b className="block font-semibold">{weekLabel(r.weekStart)}</b>}
                                  {showWeek && <span className="text-xs text-[var(--color-muted)]">{weekRange(r.weekStart)}</span>}
                                </td>
                              )}

                              {missing ? (
                                <td colSpan={3} className={`${tdCls} text-[var(--color-muted)]`}>이 주차는 아직 작성하지 않았어요.</td>
                              ) : isEditing ? (
                                <>
                                  {(["thisWeek", "nextWeek", "note"] as const).map((f) => (
                                    <td key={f} className={tdCls}>
                                      <textarea
                                        aria-label={f === "thisWeek" ? "이번주" : f === "nextWeek" ? "다음주" : "비고"}
                                        value={draft[f]}
                                        onChange={(e) => setDraft((d) => ({ ...d, [f]: e.target.value, ...(e.target.value.trim() ? { noSpecial: false } : {}) }))}
                                        className={areaCls}
                                      />
                                    </td>
                                  ))}
                                </>
                              ) : noSpecial ? (
                                <>
                                  <td className={txtCls}><span className="text-[var(--color-muted)]">특이사항 없음</span></td>
                                  <td className={txtCls}>{dash}</td>
                                  <td className={txtCls}>{dash}</td>
                                </>
                              ) : (
                                <>
                                  <td className={txtCls}>{src!.thisWeek || dash}</td>
                                  <td className={txtCls}>{src!.nextWeek || dash}</td>
                                  <td className={txtCls}>
                                    {/* 기타 업무의 구분 태그는 비고 칸 위쪽에 */}
                                    {r.kind === "other" && r.other.tags.length > 0 ? (
                                      <>
                                        <div className="flex flex-wrap gap-1">
                                          {r.other.tags.map((t) => (
                                            <span key={t} className="rounded bg-[var(--color-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-muted)]">{t}</span>
                                          ))}
                                        </div>
                                        {src!.note}
                                      </>
                                    ) : (
                                      src!.note || dash
                                    )}
                                  </td>
                                </>
                              )}

                              <td className={tdCls}>
                                {missing ? (
                                  <>
                                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">미작성</span>
                                    {r.kind === "client" && writable.has(r.clientId) && (
                                      <div className="mt-1">
                                        <Link
                                          href={`/weekly-share?tab=batch&ym=${ymValue(weekMonth(r.weekStart))}&week=${r.weekStart}`}
                                          className="text-sm font-medium text-[var(--color-primary)]"
                                        >
                                          작성하기
                                        </Link>
                                      </div>
                                    )}
                                  </>
                                ) : isEditing ? (
                                  <div className="flex flex-col items-center gap-2">
                                    <div className="flex flex-wrap justify-center gap-2">
                                      <button type="button" disabled={pending} onClick={() => save(r)} className="rounded bg-[var(--color-primary)] px-3 py-1.5 text-xs text-white disabled:opacity-60">
                                        {pending ? "저장 중…" : "저장"}
                                      </button>
                                      <button type="button" disabled={pending} onClick={() => setEditing(null)} className="rounded border border-[var(--color-border)] px-3 py-1.5 text-xs">
                                        취소
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    {/* 고객사 하나를 볼 때는 PM·고객사 열이 없어 작성자 이름으로 행을 구분한다 */}
                                    {single && r.kind === "client" && (
                                      <span className="block text-sm font-medium">{r.share!.createdByName ?? "(삭제된 사용자)"}</span>
                                    )}
                                    {editable.has(r.key) && (
                                      <button type="button" onClick={() => startEdit(r)} className="text-sm font-medium text-[var(--color-primary)]">
                                        수정
                                      </button>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                            </>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}

      {modal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModal(false);
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="주간공유 텍스트" className="flex max-h-full w-[min(640px,100%)] flex-col gap-3 overflow-y-auto rounded-[14px] bg-[var(--color-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">주간공유 텍스트</h2>
              <button type="button" onClick={() => setModal(false)} className="text-sm font-medium text-[var(--color-primary)]">닫기</button>
            </div>
            <p className="text-xs text-[var(--color-muted)]">지금 조회한 조건 그대로예요. 메일이나 메신저에 붙여 넣을 수 있어요.</p>
            <textarea ref={textRef} readOnly value={text} className="h-80 w-full rounded-[10px] border border-[var(--color-border)] p-3 text-[13px] leading-relaxed" />
            <div className="flex justify-end">
              <button type="button" onClick={copy} className="rounded bg-[var(--color-primary)] px-4 py-2 text-sm text-white">복사하기</button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[10px] bg-[var(--color-fg)] px-4 py-2 text-sm text-white">
          {toast}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveFixedNoteAction } from "./actions";
import { formatKstDateTime } from "@/lib/week";
import type { FixedNoteView } from "@/lib/data/fixed-note";

const linkBtn = "text-sm font-medium text-[var(--color-primary)] disabled:opacity-50";
const chipBtn = "rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--color-primary)]";
const conflictBtn = "rounded border border-amber-500 bg-white px-3 py-1 text-xs font-medium";

// 고객사 고정메모. 고객사명 아래에 버튼 하나(글이 없으면 "+ 고정메모", 있으면 접기·펼치기)를 두고, 펼치면 전체를 보여 준다(일지작성은 펼친 채, 히스토리는 접은 채 시작).
// 버튼과 상자를 따로 내놓으므로 부모는 flex-wrap 줄이어야 한다(각각 order-last basis-full로 아랫줄을 하나씩 차지한다).
// barLabel: 주면 막대 모양(히스토리의 고정메모 목록). 막대를 누르면 그 자리에서 펼치고 접으며, 접힌 동안은 첫 줄을 미리 보여 준다.
// openSignal: 값이 바뀌면 펼친다(표의 [메모]를 눌렀을 때).
// 주간 공유 제출과 따로 저장한다.
export function FixedNoteBox({
  clientId, note, canWrite, title = "고정메모", barLabel, openSignal = 0, defaultOpen = true,
}: {
  clientId: string;
  note: FixedNoteView | null;
  canWrite: boolean;
  title?: string;
  barLabel?: string;
  openSignal?: number;
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useState(note);
  const [seen, setSeen] = useState(note);
  if (note !== seen) {
    setSeen(note);
    setCurrent(note);
  }
  // 편집을 시작할 때의 version을 기억한다. 편집 중에 화면이 새로고침돼도 남의 글을 덮어쓰지 않는다.
  const [edit, setEdit] = useState<{ draft: string; version: number | null } | null>(null);
  const [conflict, setConflict] = useState<FixedNoteView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(defaultOpen);
  const content = current?.content ?? "";
  const [seenSignal, setSeenSignal] = useState(0);
  if (openSignal !== seenSignal) {
    setSeenSignal(openSignal);
    if (openSignal) setOpen(true);
  }

  function start() {
    setError(null);
    setConflict(null);
    setEdit({ draft: content, version: current?.version ?? null });
  }

  function save() {
    if (!edit) return;
    setError(null);
    startTransition(async () => {
      const out = await saveFixedNoteAction({ clientId, content: edit.draft, version: edit.version });
      if (out.ok) {
        setCurrent(out.note);
        setOpen(true);
        setEdit(null);
        setConflict(null);
        router.refresh();
      } else if (out.reason === "CONFLICT") {
        setConflict(out.note);
      } else {
        setError(out.reason === "NOT_ASSIGNED" ? "담당 고객사가 아니어서 저장하지 않았어요." : "저장하지 못했어요.");
      }
    });
  }

  if (!content && !canWrite && !edit) return null;

  const button =
    edit ? null : content ? (
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={chipBtn}>
        고정메모 {open ? "접기" : "펼치기"}
      </button>
    ) : (
      <button type="button" onClick={start} className={chipBtn}>
        + 고정메모
      </button>
    );

  const editButton = !edit && canWrite && (
    <button type="button" onClick={start} className={linkBtn}>
      수정
    </button>
  );

  const body = edit ? (
    <div className="flex flex-col gap-2">
      <textarea
        aria-label={title}
        autoFocus
        value={edit.draft}
        onChange={(e) => setEdit({ ...edit, draft: e.target.value })}
        className="min-h-[104px] w-full resize-y rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 leading-relaxed outline-none focus:border-[var(--color-primary)]"
      />
      {conflict && (
        <div className="rounded-[10px] border border-amber-400 bg-amber-50 p-3 text-amber-800">
          <p className="font-medium">다른 사람이 먼저 고쳤어요. 저장하지 않았으니 아래 내용을 확인해 주세요.</p>
          <p className="mt-2 whitespace-pre-wrap break-words rounded bg-white p-2 text-[var(--color-fg)]">{conflict.content || "(비어 있음)"}</p>
          <p className="mt-1 text-xs">{stamp(conflict)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={conflictBtn}
              onClick={() => {
                setCurrent(conflict);
                setEdit(null);
                setConflict(null);
                router.refresh();
              }}
            >
              저장된 내용으로 바꾸기
            </button>
            <button
              type="button"
              className={conflictBtn}
              onClick={() => {
                setEdit({ ...edit, version: conflict.version });
                setConflict(null);
              }}
            >
              내 내용 유지하고 다시 저장하기
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-[var(--color-danger)]">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setEdit(null)}
          className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs"
        >
          취소
        </button>
        <button type="button" disabled={pending} onClick={save} className="rounded bg-[var(--color-primary)] px-3 py-1.5 text-xs text-white disabled:opacity-60">
          {pending ? "저장 중…" : "저장"}
        </button>
      </div>
    </div>
  ) : current && (
    <>
      <p className="whitespace-pre-wrap break-words leading-relaxed">{content}</p>
      <p className="mt-1 text-xs text-[var(--color-muted)]">{stamp(current)}</p>
    </>
  );

  if (barLabel) {
    const expanded = open || !!edit;
    return (
      <div className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] text-left text-sm font-normal text-[var(--color-fg)]">
        <div className="flex items-center gap-2 px-3">
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={title}
            onClick={() => setOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 py-2 text-left"
          >
            <span className="shrink-0 text-sm font-semibold">
              <span className="text-[var(--color-primary)]">{expanded ? "▾" : "▸"}</span> {barLabel}
            </span>
            {!expanded && <span className="truncate text-xs text-[var(--color-muted)]">{content.split("\n")[0]}</span>}
          </button>
          {editButton}
        </div>
        {expanded && <div className="px-3 pb-3">{body}</div>}
      </div>
    );
  }

  const box = (edit || (content && open)) && (
    <div className="order-last basis-full rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-left text-sm font-normal text-[var(--color-fg)]">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--color-muted)]">{title}</span>
        {editButton}
      </div>

      {body}
    </div>
  );

  return (
    <>
      {button && <div className="order-last basis-full">{button}</div>}
      {box}
    </>
  );
}

// "최종 수정 ○○○ · 12/8"
function stamp(n: FixedNoteView) {
  return `최종 수정 ${n.updatedByName ?? "(삭제된 사용자)"} · ${formatKstDateTime(n.updatedAt).split("(")[0]}`;
}

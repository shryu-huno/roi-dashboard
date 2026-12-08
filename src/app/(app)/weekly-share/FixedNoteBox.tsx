"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveFixedNoteAction } from "./actions";
import { formatKstDateTime } from "@/lib/week";
import type { FixedNoteView } from "@/lib/data/fixed-note";

const linkBtn = "text-sm font-medium text-[var(--color-primary)] disabled:opacity-50";
const conflictBtn = "rounded border border-amber-500 bg-white px-3 py-1 text-xs font-medium";

// 고객사 고정메모. 글이 없으면 담당자에게 "+ 고정메모" 버튼만, 있으면 읽기 상자를 보여 준다. 주간 공유 제출과 따로 저장한다.
export function FixedNoteBox({
  clientId, note, canWrite, title = "고정메모",
}: {
  clientId: string;
  note: FixedNoteView | null;
  canWrite: boolean;
  title?: string;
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
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);
  const content = current?.content ?? "";
  const editing = edit !== null;

  // 5줄에서 잘렸을 때만 "더 보기"를 보여 준다(화면 폭에 따라 달라져 실제 높이로 판단).
  useEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;
    const observer = new ResizeObserver(() => setLong(el.scrollHeight > el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [content, expanded, editing]);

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

  if (!edit && !content) {
    return canWrite ? (
      <button type="button" onClick={start} className="self-start text-xs font-medium text-[var(--color-primary)]">
        + 고정메모
      </button>
    ) : null;
  }

  return (
    <div className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-left text-sm font-normal text-[var(--color-fg)]">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--color-muted)]">{title}</span>
        {!edit && canWrite && (
          <button type="button" onClick={start} className={linkBtn}>
            수정
          </button>
        )}
      </div>

      {edit ? (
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
      ) : (
        <>
          <p ref={textRef} className={`whitespace-pre-wrap break-words leading-relaxed ${expanded ? "" : "line-clamp-5"}`}>
            {content}
          </p>
          {long && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className={linkBtn}>
              {expanded ? "접기" : "더 보기"}
            </button>
          )}
          <p className="mt-1 text-xs text-[var(--color-muted)]">{stamp(current!)}</p>
        </>
      )}
    </div>
  );
}

// "최종 수정 ○○○ · 12/8"
function stamp(n: FixedNoteView) {
  return `최종 수정 ${n.updatedByName ?? "(삭제된 사용자)"} · ${formatKstDateTime(n.updatedAt).split("(")[0]}`;
}

import { FixedNoteBox } from "./FixedNoteBox";
import type { FixedNoteView } from "@/lib/data/fixed-note";
import type { OtherWorkView, WeeklyBatchClient, WeeklyShareView } from "@/lib/data/weekly-share";
import { cardKey, describeShareStamp } from "@/lib/weekly-share-view";

const card = "rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)]";

function Texts({ v }: { v: { thisWeek: string; nextWeek: string; note: string } }) {
  return (
    <div className="grid gap-3 text-sm md:grid-cols-[1fr_1fr_0.8fr]">
      {([["이번주", v.thisWeek], ["다음주", v.nextWeek], ["비고", v.note]] as const).map(([label, text]) => (
        <div key={label}>
          <div className="mb-1 font-semibold">{label}</div>
          <div className="whitespace-pre-line">{text || "—"}</div>
        </div>
      ))}
    </div>
  );
}

function Entry({ v }: { v: WeeklyShareView }) {
  return (
    <div>
      <p className="mb-2 text-xs text-[var(--color-muted)]">{describeShareStamp(v)}</p>
      {v.noSpecial ? <p className="text-sm text-[var(--color-muted)]">특이사항 없음</p> : <Texts v={v} />}
    </div>
  );
}

// 다른 PM 의 일지작성 화면(읽기 전용, 최고관리자용). 그 PM 의 기록과 공동 담당자의 기록을 함께 보여 준다.
export function WeeklyMemberView({ name, clients, other, fixedNotes }: {
  name: string;
  clients: WeeklyBatchClient[];
  other: OtherWorkView | null;
  fixedNotes: Record<string, FixedNoteView>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--color-muted)]">{name} 님의 일지 · 읽기 전용</p>
      {clients.length === 0 && <p className={`${card} border-dashed p-8 text-center text-[var(--color-muted)]`}>이 주에 계약 중인 담당 고객사가 없습니다.</p>}
      {clients.map((c, i) => (
        <section key={cardKey(c.id, c.projectId)} className={card}>
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-5 py-3">
            <h3 className="text-base font-semibold">{c.name}</h3>
            {c.projectName && <span className="rounded-md bg-[var(--color-hover)] px-2 py-0.5 text-xs font-semibold">{c.projectName}</span>}
            {clients[i - 1]?.id !== c.id && <FixedNoteBox clientId={c.id} note={fixedNotes[c.id] ?? null} canWrite={false} />}
          </div>
          <div className="flex flex-col gap-4 px-5 py-4">
            {c.share ? <Entry v={c.share} /> : <p className="text-sm text-[var(--color-muted)]">{name} 님은 아직 작성하지 않았어요.</p>}
            {c.coShares.map((s) => <Entry key={`${s.createdByName}|${s.createdAt}`} v={s} />)}
          </div>
        </section>
      ))}
      <section className={`${card} border-dashed`}>
        <h3 className="border-b border-[var(--color-border)] px-5 py-3 text-base font-semibold">기타 업무</h3>
        <div className="flex flex-col gap-2 px-5 py-4">
          {other ? (
            <>
              {other.tags.length > 0 && <p className="text-xs text-[var(--color-muted)]">{other.tags.join(" · ")}</p>}
              <Texts v={other} />
            </>
          ) : <p className="text-sm text-[var(--color-muted)]">작성한 내용이 없어요.</p>}
        </div>
      </section>
    </div>
  );
}

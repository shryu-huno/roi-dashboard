"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ymValue, type Ym } from "@/lib/month-range";
import { YearMonthControls } from "./YearMonthControls";
import { SelectDropdown } from "@/components/SelectDropdown";
import { DROPDOWN_BUTTON, FIELD } from "./filter-style";

export type WeekChip = {
  key: string; // 그 주 일요일
  label: string; // "11월 1주차"
  range: string; // "11/1–11/7"
  status: "done" | "part" | "none"; // 담당 고객사 전부 / 일부 / 아직 없음
  future: boolean; // 아직 오지 않은 주(선택 불가)
};

const statusMark: Record<WeekChip["status"], string> = {
  done: "●", // 담당 고객사 전부 제출
  part: "◐", // 일부 제출
  none: "○", // 아직 없음
};

// 선택한 달 소속 주는 "1주차"로, 다음 달 소속(걸친 주)은 "12월 1주차"처럼 달을 붙여 헷갈리지 않게 한다.
function chipLabel(label: string, month: number): string {
  const m = /^(\d+)월 /.exec(label);
  return m && Number(m[1]) === month ? label.replace(/^\d+월 /, "") : label;
}

// 주간 공유 필터: [연도 ‹ ›] [월 ‹ ›] [주차 드롭다운] 바꾸면 바로 이동한다.
// 연도·월 모두 ‹ ›와 직접 입력이 가능하고, 이동 범위는 [minYm, maxYm](데이터가 있는 달 ~ 이번 달,
// 첫 사용 시에도 최근 3개월은 이동 가능)이며 범위를 넘는 값은 범위 안으로 맞춘다.
export function WeeklyFilter({
  ym, minYm, maxYm, weeks, selectedWeek, action, pm,
}: {
  ym: Ym;
  minYm: Ym;
  maxYm: Ym;
  weeks: WeekChip[];
  selectedWeek: string;
  action?: ReactNode; // 필터 박스 우측 끝에 놓을 버튼
  pm?: { value: string; options: { value: string; label: string }[] }; // 최고관리자만. 빈 값 = 내 고객사
}) {
  const router = useRouter();

  function go(next: { ym?: Ym; week?: string; pm?: string }) {
    const params = new URLSearchParams({ tab: "batch" });
    params.set("ym", ymValue(next.ym ?? ym));
    if (next.week) params.set("week", next.week);
    const who = next.pm ?? pm?.value;
    if (who) params.set("pm", who);
    router.push(`/weekly-share?${params.toString()}`);
  }

  return (
    <div className="mb-4 rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex flex-wrap items-end gap-4">
        <YearMonthControls ym={ym} minYm={minYm} maxYm={maxYm} onChange={(target) => go({ ym: target, week: "" })} />

        <div className={FIELD}>
          주차
          <SelectDropdown
            ariaLabel="주차"
            className="mt-1.5 w-60"
            buttonClassName={DROPDOWN_BUTTON}
            defaultValue={selectedWeek}
            options={weeks.map((w) => ({
              value: w.key,
              label: `${statusMark[w.future ? "none" : w.status]} ${chipLabel(w.label, ym.month)}  ${w.range}`,
              disabled: w.future,
            }))}
            onChange={(v) => go({ week: v })}
          />
        </div>

        {pm && (
          <div className={FIELD}>
            PM
            <SelectDropdown
              ariaLabel="PM"
              className="mt-1.5 w-40"
              buttonClassName={DROPDOWN_BUTTON}
              defaultValue={pm.value}
              options={pm.options}
              onChange={(v) => go({ week: selectedWeek, pm: v })}
            />
          </div>
        )}

        {action && <div className="ml-auto">{action}</div>}
      </div>
    </div>
  );
}

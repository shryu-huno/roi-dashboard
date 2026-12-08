import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FixedNoteBox } from "@/app/(app)/weekly-share/FixedNoteBox";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(app)/weekly-share/actions", () => ({ saveFixedNoteAction: vi.fn() }));

describe("FixedNoteBox", () => {
  it("메모가 아직 없는 담당 고객사에는 '+ 고정메모' 버튼만 보인다", () => {
    const html = renderToStaticMarkup(createElement(FixedNoteBox, { clientId: "c1", note: null, canWrite: true }));
    expect(html).toContain("+ 고정메모");
    expect(html).not.toContain("최종 수정");
  });
});

import { describe, expect, it } from "vitest";
import { searchClients } from "@/lib/clients/search";

const clients = [{ id: "a", name: "경기도청 북부청사" }, { id: "b", name: "경기도청 남부청사" }, { id: "c", name: "서울교육청" }];
const names = (q: string, selected?: string) => searchClients(clients, q, selected).map((c) => c.id);

describe("고객사 선택 목록", () => {
  it("선택한 고객사 이름이 그대로 적혀 있으면 전체를 보여 준다", () => {
    expect(names("경기도청 북부청사", "경기도청 북부청사")).toEqual(["a", "b", "c"]);
  });
  it("글자를 바꾸면 검색, 비우면 전체", () => {
    expect(names("경기", "경기도청 북부청사")).toEqual(["a", "b"]);
    expect(names(" 서울 ")).toEqual(["c"]);
    expect(names("")).toEqual(["a", "b", "c"]);
  });
});

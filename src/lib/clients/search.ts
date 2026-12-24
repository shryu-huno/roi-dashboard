/** 검색형 고객사 선택의 목록. 입력칸에 선택한 고객사 이름이 그대로 있으면 검색어가 아니므로 전체를 보여 준다. */
export function searchClients<T extends { name: string }>(clients: T[], query: string, selectedName?: string): T[] {
  const q = query === selectedName ? "" : query.trim().toLowerCase();
  return q ? clients.filter((c) => c.name.toLowerCase().includes(q)) : clients;
}

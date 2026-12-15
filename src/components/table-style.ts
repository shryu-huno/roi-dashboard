// 주간 공유 표와 같은 모양: 흰 둥근 상자, 가운데 정렬 머리글, 열 구분선. 금액 칸만 오른쪽 정렬(AMOUNT).
export const CARD = "overflow-hidden rounded-[14px] border border-[var(--color-border)] bg-[var(--color-surface)]";
export const TH = "px-3 py-3 text-center text-sm font-bold text-[var(--color-muted)]";
const CELL = "px-3 py-3 align-middle break-words border-r border-[var(--color-border)] last:border-r-0";
export const TD = `${CELL} text-center`;
export const TEXT = `${CELL} text-left`;
export const AMOUNT = `${CELL} text-right`;

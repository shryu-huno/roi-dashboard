"use client";

import { useEffect, useRef, useState } from "react";
import { FloatingList } from "./FloatingList";

type Option = { value: string; label: string; disabled?: boolean };

// 고정된 옵션 목록(검색 없음)을 위한 커스텀 드롭다운. GET 폼에서 네이티브 <select>를
// 대체 — 네이티브 select의 옵션 팝업은 브라우저가 직접 그려서 가운데 정렬/테두리 색상 등
// CSS 커스터마이징이 통하지 않기 때문에, 이 컴포넌트가 그 자리를 채운다.
// 폼 제출값은 숨은 input(name)으로 전달된다(ClientCombobox의 hidden input 패턴과 동일).
// 폼 없이 고르는 즉시 이동하는 필터는 name 대신 onChange를 쓴다.
export function SelectDropdown({
  name,
  options,
  defaultValue = "",
  className = "w-24",
  onChange,
  ariaLabel,
  buttonClassName,
  disabled,
}: {
  name?: string;
  options: Option[];
  defaultValue?: string;
  className?: string;
  onChange?: (value: string) => void;
  ariaLabel?: string;
  buttonClassName?: string; // 주면 버튼 기본 모양 대신 쓴다(길면 말줄임)
  disabled?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null); // 목록은 body에 포탈되므로 바깥 클릭 판정에 따로 넣는다

  // 사이드바 링크로 같은 라우트에 재진입해도 컴포넌트가 언마운트되지 않는 경우를 대비해,
  // 제출된 값(defaultValue)이 바뀌면 렌더 중 동기화한다(ClientCombobox와 동일 패턴).
  const [prevDefault, setPrevDefault] = useState(defaultValue);
  if (defaultValue !== prevDefault) {
    setPrevDefault(defaultValue);
    setValue(defaultValue);
    setOpen(false);
  }

  const current = options.find((o) => o.value === value);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      const t = e.target as Node;
      if (boxRef.current && !boxRef.current.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function select(v: string) {
    if (options.find((o) => o.value === v)?.disabled) return;
    setOpen(false);
    if (v === value) return;
    setValue(v);
    onChange?.(v);
  }

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((o) => o.value === value);
        setHighlight(idx >= 0 ? idx : 0);
      }
      return next;
    });
  }

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHighlight((h) => Math.min(h + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            if (open) {
              e.preventDefault();
              select(options[highlight].value);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        title={current?.label}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`relative flex w-full items-center justify-center text-center text-sm ${
          buttonClassName ?? "rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-2"
        }`}
      >
        <span className={`min-w-0 px-3 ${buttonClassName ? "truncate" : ""}`}>{current?.label ?? ""}</span>
        {/* 화살표는 글자 길이와 상관없이 항상 상자 끝에(고객사 선택 칸과 같은 자리) */}
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">⌄</span>
      </button>
      <FloatingList anchorRef={boxRef} open={open}>
        <ul ref={listRef} role="listbox" className="max-h-60 w-max min-w-full overflow-auto rounded border border-[var(--color-border)] bg-[var(--color-surface)] shadow-lg">
          {options.map((o, i) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                disabled={o.disabled}
                onMouseDown={(e) => {
                  e.preventDefault();
                  select(o.value);
                }}
                onMouseEnter={() => setHighlight(i)}
                className={`block w-full whitespace-nowrap px-2 py-2 text-center text-sm disabled:opacity-40 ${
                  o.value === value
                    ? "bg-[var(--color-primary)] text-white"
                    : i === highlight
                      ? "bg-[var(--color-hover)]"
                      : ""
                }`}
              >
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      </FloatingList>
    </div>
  );
}

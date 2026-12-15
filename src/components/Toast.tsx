"use client";

import { useEffect, useState } from "react";

// 화면 하단에 3초 뜨는 알림. 같은 문구를 다시 띄우려면 부모가 key를 바꾼다.
export function Toast({ message }: { message: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), 3000);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[10px] bg-[var(--color-fg)] px-4 py-2 text-sm text-white">
      {message}
    </div>
  );
}

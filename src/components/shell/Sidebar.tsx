"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { navItemsForRole, type NavLink } from "@/lib/shell/nav";
import type { AppRole } from "@/lib/auth/rbac";

export function Sidebar({ role }: { role: AppRole | null }) {
  const pathname = usePathname();
  const nodes = navItemsForRole(role);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  // 고객사 관리는 상세·설정 화면에서도 활성. 그 외는 경로 접두사 일치.
  const isActive = (href: string) =>
    href === "/clients"
      ? pathname.startsWith("/clients") || pathname.startsWith("/settings/clients")
      : pathname === href || pathname.startsWith(`${href}/`);
  const link = ({ href, label }: NavLink, indent?: boolean) => (
    <Link
      key={href}
      href={href}
      className={`rounded ${indent ? "pl-5 pr-2" : "px-2"} py-2 text-sm ${
        isActive(href)
          ? "bg-white/10 font-semibold text-white"
          : "text-white/80 hover:bg-white/10 hover:text-white"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <aside className="sticky top-0 h-screen w-56 shrink-0 self-start overflow-y-auto bg-[var(--color-sidebar)] p-4 text-white">
      <Link href="/dashboard" className="mb-6 block px-2 text-lg font-semibold">HUNO 대시보드</Link>
      <nav className="flex flex-col gap-1">
        {nodes.map((n) =>
          n.kind === "item" ? (
            link(n)
          ) : (
            (() => {
              // 기본은 접힘. 그룹 라벨을 눌러야 하위 메뉴가 토글처럼 열린다.
              const open = openGroups[n.label] ?? n.children.some((c) => isActive(c.href));
              return (
                <div key={n.label} className="contents">
                  <button
                    type="button"
                    onClick={() => setOpenGroups((s) => ({ ...s, [n.label]: !open }))}
                    className={`flex items-center justify-between rounded px-2 py-2 text-left text-sm ${
                      n.children.some((c) => isActive(c.href))
                        ? "font-semibold text-white"
                        : "text-white/80 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {n.label}
                    <span className="text-[10px]">{open ? "▾" : "▸"}</span>
                  </button>
                  {open && n.children.map((c) => link(c, true))}
                </div>
              );
            })()
          ),
        )}
      </nav>
    </aside>
  );
}

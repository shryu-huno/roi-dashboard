import { redirect } from "next/navigation";

// 고객사 설정(목록·관리)은 "고객사 관리"(/clients) 한 화면으로 통합되었다. 기존 북마크 보호를 위해 리다이렉트한다.
// 고객사 CRUD·토글·아카이브 액션(./actions.ts)과 상세 설정([id])은 통합 화면이 계속 재사용한다.
export default function SettingsClientsPage() {
  redirect("/clients");
}

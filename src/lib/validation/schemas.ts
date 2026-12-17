import { z } from "zod";
import { CYCLE_VALUES } from "@/lib/clients/summary-view";
import { PAYMENT_REQUEST_ENTITY_LABELS, TAX_TYPE_LABELS } from "@/lib/labels";
import { currentWeek, isWeekStart } from "@/lib/week";
import { WEEKLY_TAGS } from "@/lib/weekly-share-view";
import { BID_KINDS, BID_STATUSES, isValidYmd } from "@/lib/bids";

export const EXPENSE_CATEGORIES = [
  "CORPORATE_CARD", "PERSONAL_CARD", "LABOR_COUNSELOR", "LABOR_INSTRUCTOR",
  "EDUCATION_PROGRAM", "PROMOTION_OFFLINE", "PROMOTION_EVENT", "OPS_TRANSPORT",
  "OPS_LODGING", "OPS_FOOD", "OPS_MEETING", "TEST_MATERIAL", "GENERAL_ETC",
] as const;

const year = z.coerce.number().int().min(2000).max(2100);
const month = z.coerce.number().int().min(1).max(12);

// 화면 입력폼은 천단위 콤마("1,000,000")를 보낼 수 있으므로 숫자 강제 전에 콤마를 제거한다.
const stripCommas = (v: unknown) => (typeof v === "string" ? v.replace(/,/g, "") : v);

// 비-nullable 정수 금액(≥0). 빈 문자열은 0으로 조용히 강제되지 않고 거부된다
// (수익 대시보드에서 단가 빈칸이 0으로 저장되는 사고 방지).
const nonNegInt = z.preprocess(
  (v) => {
    const s = stripCommas(v);
    return typeof s === "string" && s.trim() === "" ? NaN : s;
  },
  z.coerce.number().int().min(0),
);

// 부호 있는 정수 금액. 단가는 음수(마이너스 조정/차감)도 허용한다. 빈 문자열은 거부(NaN).
const signedInt = z.preprocess(
  (v) => {
    const s = stripCommas(v);
    return typeof s === "string" && s.trim() === "" ? NaN : s;
  },
  z.coerce.number().int(),
);

// 빈 문자열/undefined → null, 그 외엔 정수(≥0). "없음(null) vs 0" 구분용.
const nullableAmount = z.preprocess(
  (v) => {
    const s = stripCommas(v);
    return s === "" || s === undefined || s === null ? null : s;
  },
  z.coerce.number().int().min(0).nullable(),
);

// 빈 문자열/undefined → null, 그 외엔 실수(≥0). 실적 횟수용 — 0.6회 등 부분 실적을 허용한다.
const nullableDecimal = z.preprocess(
  (v) => {
    const s = stripCommas(v);
    return s === "" || s === undefined || s === null ? null : s;
  },
  z.coerce.number().min(0).nullable(),
);

// 빈 문자열/undefined → null, 그 외엔 부호 있는 정수. 계약금 수동 입력용(음수 조정 허용).
const nullableSignedAmount = z.preprocess(
  (v) => {
    const s = stripCommas(v);
    return s === "" || s === undefined || s === null ? null : s;
  },
  z.coerce.number().int().nullable(),
);

// 체크박스 그룹(복수). 배열이 아니면 단일값을 배열로 감싸고, 빈 값은 걸러낸 뒤 주기 enum으로 검증.
const cycleArray = z.preprocess(
  (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).filter((x) => x !== "" && x != null),
  z.array(z.enum(CYCLE_VALUES)),
);

// 담당 PM 여러 명. 빈 값은 걸러내고, 미포함이면 undefined(배정 유지).
const pmIds = z.preprocess(
  (v) => (v === undefined ? undefined : (Array.isArray(v) ? v : [v]).filter((x) => x !== "" && x != null)),
  z.array(z.string()).optional(),
);

// 고객사 기본정보만. 청구·보고 주기, 계약기간, 실적계약, 담당 PM은 Project로 이동했다.
export const clientSchema = z.object({
  name: z.string().min(1),
  status: z.string().optional(),
  businessType: z.preprocess((v) => (v === "" ? null : v), z.string().nullable().optional()),
  industry: z.preprocess((v) => (v === "" ? null : v), z.string().nullable().optional()),
  // 담당 PM(여러 명). 고객사 생성 시 ClientManager로 배정해 접근 권한(RLS)을 부여한다.
  pmIds,
});

// 고객사 특이사항 메모 — 자유 텍스트(앞뒤 공백 제거 후 1자 이상, 최대 2000자).
export const clientMemoSchema = z.object({
  clientId: z.string().min(1),
  content: z.string().trim().min(1).max(2000),
});

// 프로젝트: 청구·보고 주기, 계약기간, 실적계약 여부, 담당 PM을 소유한다.
export const projectSchema = z.object({
  clientId: z.string().min(1),
  name: z.string().min(1),
  status: z.string().optional(),
  contractStart: z.preprocess((v) => (v === "" ? null : v), z.coerce.date().nullable().optional()),
  contractEnd: z.preprocess((v) => (v === "" ? null : v), z.coerce.date().nullable().optional()),
  pmIds,
  // 청구·보고 주기(복수 선택). 체크박스는 항상 폼에 있으므로 미선택이면 [](클리어).
  billingCycle: cycleArray,
  reportCycle: cycleArray,
  // 실적 계약 여부(단일 체크박스). 체크 시 value="true"만 전송, 미체크면 null → false.
  performanceContract: z.preprocess((v) => v === "true", z.boolean()),
});

export const taskSchema = z.object({
  clientId: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().min(1),
  unitPrice: signedInt,
  // 계약 횟수(빈칸=미입력=null).
  contractCount: nullableAmount,
  // 계약금은 단가×횟수로 자동 계산되지만 사용자가 직접 수정할 수 있다.
  // 빈칸이면 서버가 단가×횟수로 파생한다.
  contractAmount: nullableSignedAmount,
  // 면세 과업이면 true(부가세 토글이 켜져도 ×1.1 미적용).
  vatExempt: z.boolean().optional(),
});

// 프로젝트 저장에 함께 실려오는 과업 목록(JSON). id 없으면 신규, deleted면 삭제, 그 외 수정.
export const projectTasksSchema = z.array(
  z.object({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    unitPrice: signedInt,
    contractCount: nullableAmount,
    contractAmount: nullableSignedAmount,
    vatExempt: z.boolean().optional(),
    deleted: z.boolean().optional(),
  }),
);
export type ProjectTaskItem = z.infer<typeof projectTasksSchema>[number];

export const performanceBatchSchema = z.object({
  clientId: z.string().min(1),
  year,
  month,
  // 과업별로 횟수 또는 금액 중 정확히 하나만 입력(택일). 둘 다 오거나 둘 다 비면 거부.
  // 횟수는 소수 허용(부분 실적), 금액은 원 단위 정수.
  rows: z.array(
    z.object({ taskId: z.string().min(1), count: nullableDecimal, amount: nullableAmount })
      .refine((r) => (r.count != null) !== (r.amount != null), {
        message: "횟수 또는 금액 중 하나만 입력하세요.",
      }),
  ),
  clearTaskIds: z.array(z.string().min(1)).default([]),
});

export const expenseSchema = z.object({
  clientId: z.string().min(1),
  year,
  month,
  category: z.enum(EXPENSE_CATEGORIES),
  amount: nonNegInt,
  memo: z.preprocess((v) => (v === "" ? null : v), z.string().nullable().optional()),
});

// 계산서 단위 청구(Invoice). amount는 VAT 포함 금액(≥0), issueDate는 "YYYY-MM-DD".
export const invoiceSchema = z.object({
  clientId: z.string().min(1),
  projectId: z.string({ error: "프로젝트를 선택해 주세요." }).min(1, "프로젝트를 선택해 주세요."),
  amount: nonNegInt,
  issueDate: z.coerce.date(),
  note: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(500).nullable()),
  paidDate: z.preprocess((v) => (v === "" ? null : v), z.coerce.date().nullable().optional()),
});

// 입금 확인: 입금일자만 받는다("YYYY-MM-DD").
export const paymentConfirmSchema = z.object({ paidDate: z.coerce.date() });

// 엑셀/CSV 한 행(문자열)을 검증. 번호는 숫자만 남겨 10/13자리인지 확인(업체/강사 판별 근거).
const bizNumberDigits = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\D/g, "") : v),
  z.string().refine((s) => s.length === 10 || s.length === 13,
    "사업자번호(10자리) 또는 주민등록번호(13자리)여야 합니다."),
);

// 숫자만 남긴 길이로 자릿수 검증(하이픈·공백 허용).
const phoneField = z.string().refine(
  (s) => { const d = s.replace(/\D/g, ""); return d.length >= 9 && d.length <= 11; },
  "연락처는 숫자 9~11자리여야 합니다.",
);
const accountField = z.string().refine(
  (s) => { const d = s.replace(/\D/g, ""); return d.length >= 10 && d.length <= 16; },
  "계좌번호는 숫자 10~16자리여야 합니다.",
);

export const payeeUploadRowSchema = z.object({
  bizName: z.string().min(1, "이름은 필수입니다."),
  bizNumber: bizNumberDigits,
  phone: phoneField,
  bankName: z.string().min(1, "은행명은 필수입니다."),
  accountNumber: accountField,
  accountHolder: z.string().min(1, "예금주는 필수입니다."),
  taxType: z.enum(TAX_TYPE_LABELS),
});

// 지급 리스트 인라인 수정용 — 업로드와 달리 사업자번호/연락처는 다루지 않는다.
export const payeeUpdateSchema = z.object({
  bizName: z.string().trim().min(1, "이름은 필수입니다."),
  bankName: z.string().min(1, "은행명은 필수입니다."),
  accountNumber: accountField,
  accountHolder: z.string().trim().min(1, "예금주는 필수입니다."),
  taxType: z.enum(TAX_TYPE_LABELS),
});

// PM 인라인 수정용 — 사업자명/청구방식만 다룬다.
export const payeeUpdatePmSchema = z.object({
  bizName: z.string().trim().min(1, "이름은 필수입니다."),
  taxType: z.enum(TAX_TYPE_LABELS),
});

// PM 등록 화면 행 하나. 단가/횟수는 0보다 커야 하고(0이면 무의미), 교통비/재료비는 0을 허용한다.
// entity/payeeId/clientId는 화면에서 자동완성/드롭다운으로만 채워지므로 빈 문자열이면 거부한다.
export const paymentRequestRowSchema = z.object({
  entity: z.enum(["HUNO", "HUNO_INC"]),
  clientId: z.string().min(1),
  payeeId: z.string().min(1),
  unitPrice: z.coerce.number().int().min(1),
  transportFee: z.coerce.number().int().min(0),
  materialFee: z.coerce.number().int().min(0),
  count: z.coerce.number().int().min(1),
  memo: z.string(),
});

// PM 엑셀 대량 등록 한 행. 사업자명+계좌번호가 지급 리스트와 모두 일치하면 자동 연동되고
// (매칭된 Payee 값으로 서버가 덮어씀), 아니면 예외 건(신규 등록)으로 엑셀 값이 그대로 저장된다.
// 매칭 성공 여부는 DB 조회 후에만 알 수 있으므로, 이 스키마 단계에서는 조건부 없이 항상 검사한다.
// 청구방식/은행명/예금주는 매칭되면 자동 연동되므로 선택 입력(빈 문자열 허용) — 매칭 안 됐을 때만
// 필수라는 조건부 규칙은 DB 조회가 필요해 createPaymentRequestsFromUpload에서 판정한다.
export const paymentRequestUploadRowSchema = z.object({
  entity: z.enum(PAYMENT_REQUEST_ENTITY_LABELS),
  clientName: z.string().trim().min(1, "고객사명을 입력하세요."),
  bizName: z.string().trim().min(1, "사업자명을 입력하세요."),
  accountNumber: accountField,
  bankName: z.string().trim(),
  accountHolder: z.string().trim(),
  unitPrice: z.coerce.number().int().min(1),
  transportFee: z.coerce.number().int().min(0),
  materialFee: z.coerce.number().int().min(0),
  count: z.coerce.number().int().min(1),
  taxType: z.union([z.literal(""), z.enum(TAX_TYPE_LABELS)]),
  memo: z.string(),
});

// 지급요청 인라인 수정(정산담당자) — 지급명의/고객사/사업자명/지급일/지급여부.
// 지급완료인데 지급일이 없는 조합은 엑셀 재업로드 경로(payment-request-upload.ts)와
// 동일하게 거부한다 — payDate를 조용히 null로 저장하지 않는다.
export const paymentRequestUpdateSchema = z.object({
  entity: z.enum(["HUNO", "HUNO_INC"]),
  clientId: z.string().min(1),
  payeeId: z.string().min(1),
  payDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable()),
  status: z.enum(["PREPARING", "COMPLETED"]),
}).refine((v) => !(v.status === "COMPLETED" && v.payDate === null), {
  message: "지급완료 처리하려면 지급일을 입력해야 합니다.",
});

// 지급요청 상세수정(PM) — 등록 시 작성한 항목 전체(지급일/지급여부 제외, 정산담당자 전담).
export const paymentRequestUpdatePmSchema = z.object({
  entity: z.enum(["HUNO", "HUNO_INC"]),
  clientId: z.string().min(1),
  payeeId: z.string().min(1),
  unitPrice: z.coerce.number().int().min(1),
  transportFee: z.coerce.number().int().min(0),
  materialFee: z.coerce.number().int().min(0),
  count: z.coerce.number().int().min(1),
  memo: z.string(),
});

// 지급요청 일괄수정 — 선택된 건들에 동일하게 적용할 지급일/지급여부.
// 지급완료인데 지급일이 없는 조합은 엑셀 재업로드 경로와 동일하게 거부한다.
export const paymentRequestBulkUpdateSchema = z.object({
  payDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable()),
  status: z.enum(["PREPARING", "COMPLETED"]),
}).refine((v) => !(v.status === "COMPLETED" && v.payDate === null), {
  message: "지급완료 처리하려면 지급일을 입력해야 합니다.",
});

// 지급요청 공지 배너 — 항상 최대 1개, trim 후 빈 문자열이면 공지 없음 상태로 저장된다.
export const paymentRequestNoticeSchema = z.object({
  content: z.string().trim(),
});

// 주간 공유 제출(고객사 카드들 + 기타 업무) 한 번. 임시저장 없음. 내용 길이 제한은 두지 않는다(memo류 관례).
// weekStart는 그 주 일요일이어야 하고, 고객사 카드는 중복될 수 없다. version은 불러온 시점의 기록 버전
// (기록이 없었으면 null)이며 동시 수정 감지에 쓴다.
export const weeklySubmitSchema = z.object({
  weekStart: z
    .string()
    .refine(isWeekStart, "주 키는 일요일 날짜여야 합니다.")
    .refine((w) => w <= currentWeek(), "아직 오지 않은 주는 저장할 수 없습니다."),
  entries: z
    .array(
      z.object({
        clientId: z.string().min(1),
        projectId: z.string().default(""), // 겹치는 주의 프로젝트 칸. 빈 값 = 나누지 않음
        adopt: z.boolean().default(false), // 나누기 전에 쓴 기록을 이 프로젝트 것으로 옮긴다
        thisWeek: z.string(),
        nextWeek: z.string(),
        note: z.string(),
        noSpecial: z.boolean(),
        version: z.number().int().min(1).nullable(),
      }),
    )
    .refine((a) => new Set(a.map((e) => `${e.clientId}|${e.projectId}`)).size === a.length, "같은 고객사가 중복되었습니다."),
  other: z
    .object({
      tags: z
        .array(z.enum(WEEKLY_TAGS))
        .refine((a) => new Set(a).size === a.length, "업무 구분이 중복되었습니다."),
      thisWeek: z.string(),
      nextWeek: z.string(),
      note: z.string(),
    })
    .nullable(),
});

// 주간 공유 고정메모 저장. version은 불러온 시점의 버전(글이 없었으면 null). 길이 제한 없음(주간 공유와 같음).
export const fixedNoteSchema = z.object({
  clientId: z.string().min(1),
  content: z.string(),
  version: z.number().int().min(1).nullable(),
});

// 입찰 등록·수정. 발주처·사업명·입찰 금액(1원 이상)·제출 마감일은 필수.
// 결과 발표일이 비어 있으면 제출 마감일과 같게 두고, 마감일보다 빠를 수는 없다.
const bidDate = z.string().trim().refine(isValidYmd, "날짜(YYYY-MM-DD)가 올바르지 않습니다.");
export const bidSchema = z
  .object({
    orgName: z.string().trim().min(1, "발주처를 입력하세요."),
    title: z.string().trim().min(1, "사업명을 입력하세요."),
    kind: z.enum(BID_KINDS),
    amount: z.preprocess(
      (v) => {
        const s = stripCommas(v);
        return typeof s === "string" && s.trim() === "" ? NaN : s;
      },
      z.coerce.number().int().min(1, "입찰 금액을 입력하세요.").max(Number.MAX_SAFE_INTEGER, "입찰 금액이 너무 큽니다."),
    ),
    dueDate: bidDate,
    announceDate: z.string().trim().refine((v) => v === "" || isValidYmd(v), "날짜(YYYY-MM-DD)가 올바르지 않습니다."),
    status: z.enum(BID_STATUSES),
    note: z.string().trim().default(""),
  })
  .transform((v) => ({ ...v, announceDate: v.announceDate || v.dueDate }))
  .refine((v) => v.announceDate >= v.dueDate, { message: "결과 발표일이 제출 마감일보다 빠릅니다.", path: ["announceDate"] });

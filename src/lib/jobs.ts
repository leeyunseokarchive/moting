import type { z } from "zod";
import type { JobCategoryEnum } from "./types";

/** 분류 id의 원천은 types.ts의 JobCategoryEnum 하나다 */
export type JobCategoryId = z.infer<typeof JobCategoryEnum>;

export const JOB_CATEGORIES: readonly {
  id: JobCategoryId;
  label: string;
  type: string;
  /** 카드에 보여 줄 대표 세부 직무 2개 */
  examples: [string, string];
  ncs: string[];
  competencies: string[];
}[] = [
  {
    id: "office",
    label: "경영·사무·금융",
    type: "기획·관리형",
    examples: ["회계·재무", "은행원"],
    ncs: ["사업관리", "경영·회계·사무", "금융·보험", "법률·행정"],
    competencies: ["논리적 사고", "데이터 기반 의사결정", "리스크 관리", "규정·윤리 준수"],
  },
  {
    id: "sales",
    label: "영업·마케팅·서비스",
    type: "대인·고객접점형",
    examples: ["마케팅", "객실승무원"],
    ncs: ["영업판매", "이용·숙박·여행·오락·스포츠", "음식서비스"],
    competencies: ["설득·협상력", "스트레스 내성", "공감 능력", "목표 달성 의지"],
  },
  {
    id: "it",
    label: "IT·소프트웨어·데이터",
    type: "디지털·논리구현형",
    examples: ["백엔드", "프론트엔드"],
    ncs: ["정보통신"],
    competencies: ["알고리즘적 사고", "트러블슈팅(문제해결)", "기술 학습 민첩성", "협업 소통"],
  },
  {
    id: "rnd",
    label: "연구개발·엔지니어링",
    type: "기술·전문지식형",
    examples: ["반도체 공정", "기계 설계"],
    ncs: ["기계", "재료", "화학·바이오", "전기·전자", "건설", "자연·사회과학(R&D)"],
    competencies: ["전문지식 응용", "집요한 원인 분석", "한계 돌파", "품질·안전 의식"],
  },
  {
    id: "production",
    label: "생산·제조·물류·현장",
    type: "현장·프로세스형",
    examples: ["생산관리", "물류"],
    ncs: ["운전·운송", "경비·청소", "섬유·의복", "식품가공", "인쇄·목재·가구·공예", "환경·에너지·안전", "농림어업"],
    competencies: ["성실성", "매뉴얼 준수", "돌발·안전 이슈 대처", "현장 팀워크"],
  },
  {
    id: "creative",
    label: "크리에이티브·미디어",
    type: "창의·기획형",
    examples: ["디자이너", "영상 PD"],
    ncs: ["문화·예술·디자인·방송", "콘텐츠 마케팅"],
    competencies: ["창의적 문제해결", "트렌드 감각", "주관적 피드백 조율", "마감 관리"],
  },
  {
    id: "care",
    label: "보건·복지·교육",
    type: "휴먼케어·공공형",
    examples: ["간호사", "교사"],
    ncs: ["보건·의료", "사회복지·종교", "교육", "경찰·소방 대민"],
    competencies: ["높은 윤리의식", "감정노동 내성(정서적 안정)", "위기 침착성", "사명감"],
  },
];

export function jobCategory(id: string) {
  return JOB_CATEGORIES.find((c) => c.id === id);
}

export function isJobCategory(id: string): id is JobCategoryId {
  return JOB_CATEGORIES.some((c) => c.id === id);
}

const word = (alts: string) => `(?<![a-z])(?:${alts})(?![a-z])`;

/** 확실한 IT 신호. 다른 분류보다 먼저 본다("SW R&D", "스포츠 서비스 개발자"). */
const IT_STRONG =
  "소프트웨어|전산|정보통신|인프라|네트워크|프론트|백엔드|풀스택|서버|클라우드|보안|프로그래머|개발자|앱\\s?개발|웹\\s?개발|데이터\\s?엔지니어|머신러닝|딥러닝|인공지능|모바일|안드로이드|기술분야|기술·전문|" +
  word("sw|s\\/w|it|ai|ml|llm|dba|ios|android|tech|server|network|devops|sre");
/** 약한 IT 신호. 연구·생산·영업 등에 해당하지 않을 때만 IT로 본다("연구개발", "품질 엔지니어"가 IT가 되지 않게). */
const IT_WEAK = "개발|엔지니어|데이터|시스템|웹|앱";

/** IT·개발 직군 전체. 질문 은행 역할 판정(bankRoles)의 폴백이 쓴다. */
export const IT_RE = new RegExp(`${IT_STRONG}|${IT_WEAK}|${word("data")}`, "i");

const RULES: [JobCategoryId, RegExp][] = [
  ["it", new RegExp(IT_STRONG, "i")],
  ["care", /간호|의료|보건|복지|교사|교육|강사|소방|경찰|치료|약사|의사/],
  ["creative", /디자|영상|편집|콘텐츠|방송|작가|웹툰|예술|그래픽|카메라|기자|(?<![a-z])(?:pd|ux|ui)(?![a-z])/i],
  // 사업개발은 사업관리 계열(office)로 둔다
  ["office", /사무|행정|경영|회계|재무|금융|보험|행원|은행|텔러|인사|총무|구매|자재|전략|기획|법무|감사|세무|증권|자금|사업|공무원/],
  ["sales", /영업|마케팅|마케터|판매|서비스|고객|브랜드|광고|홍보|호텔|여행|외식|승무|객실|(?<![a-z])(?:md|cs|bm)(?![a-z])/i],
  // 생산 설비 엔지니어는 production, 품질 엔지니어는 rnd(품질·안전 의식)로 둔다
  ["production", /생산|제조|물류|운전|운송|경비|청소|현장|가공|환경|안전|농림|조립|설비/],
  ["rnd", /연구|r&d|신약|기계|설계|재료|화학|바이오|전기|전자|반도체|건설|토목|건축|공정|품질/i],
  ["it", new RegExp(`${IT_WEAK}|${word("data")}`, "i")],
];

export function classifyJob(text: string): JobCategoryId | null {
  return RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}

/**
 * 데이터 팀의 직종(job_family, data/moting/docs/data-distribution.md) → 앱 대분류.
 * 생산·품질·기계는 직무명이 생산 쪽이면 production, 아니면 rnd. 공무원은 경찰이면 care, 아니면 office.
 */
export function categoryOfFamily(family: string | undefined, text: string): JobCategoryId | null {
  switch (family) {
    case "sw_dev":
      return "it";
    case "finance":
    case "hr_admin":
    case "public_admin":
      return "office";
    case "sales_marketing":
    case "service_crew":
      return "sales";
    case "hw_eng":
      return "rnd";
    case "mfg_eng":
      return classifyJob(text) === "production" ? "production" : "rnd";
    case "nursing":
      return "care";
    case "civil_service":
      return classifyJob(text) === "care" ? "care" : "office";
    default:
      return null;
  }
}

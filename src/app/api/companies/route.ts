import { companiesFor } from "@/lib/companies";
import { jsonError } from "@/lib/http";
import { isJobCategory } from "@/lib/jobs";
import { profileCompanies } from "@/lib/seed/dataset";
import { store } from "@/lib/store";

/** 직무 대분류별로 후기나 전형 정보가 있는 회사 목록. /new의 회사 선택에 쓴다. */
export async function GET(req: Request) {
  const category = new URL(req.url).searchParams.get("category") ?? "";
  if (!isJobCategory(category)) return jsonError("직무 분류가 올바르지 않습니다.");
  const reviews = await store().listReviews({ status: "approved" });
  return Response.json({ companies: companiesFor(reviews, category, profileCompanies(category)) });
}

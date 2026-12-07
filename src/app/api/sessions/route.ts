import { fileToText } from "@/lib/doc-text";
import { providers } from "@/lib/env";
import { embed } from "@/lib/gemini";
import { jsonError } from "@/lib/http";
import { classifyJob, isJobCategory, jobCategory } from "@/lib/jobs";
import { fallbackParse, parseInputs } from "@/lib/pipeline/parse";
import { matchReviews } from "@/lib/pipeline/match";
import { buildSetup } from "@/lib/pipeline/setup";
import { store } from "@/lib/store";
import { ParsedInputSchema, type InputDoc, type Session } from "@/lib/types";

export const maxDuration = 120;

// 구 형식(칸별 입력)도 받는다. 새 형식은 material 한 칸(텍스트 + 파일 최대 4개).
const KINDS: InputDoc["kind"][] = ["posting", "coverLetter", "resume", "guideEmail", "review"];
const MAX_FILE = 8 * 1024 * 1024;
const MAX_MATERIAL_FILES = 4;

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

async function fetchPostingFromUrl(rawUrl: string): Promise<string> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
  } catch {
    throw new Error("올바른 채용공고 URL을 입력해 주세요.");
  }
  try {
    const res = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return `[채용공고 URL] ${parsedUrl.toString()}`;
    }
    const html = await res.text();
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
    const metas = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:title|og:description)["'][^>]*>/gi)]
      .map((m) => m[0].match(/content=["']([^"']+)["']/i)?.[1] ?? "")
      .filter(Boolean);
    const ldJson = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
      .map((m) => m[1]?.trim() ?? "")
      .filter(Boolean)
      .join("\n")
      .slice(0, 4000);
    const bodyText = decodeHtmlEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
        .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, "\n")
        .replace(/<[^>]+>/g, " "),
    )
      .split("\n")
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter((l) => l.length > 1)
      .join("\n")
      .slice(0, 12000);

    return [
      `[채용공고 URL] ${parsedUrl.toString()}`,
      title ? `제목: ${decodeHtmlEntities(title)}` : "",
      metas.length ? `요약: ${decodeHtmlEntities(metas.join(" / "))}` : "",
      ldJson ? `구조화 데이터:\n${ldJson}` : "",
      bodyText ? `본문:\n${bodyText}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  } catch {
    return `[채용공고 URL] ${parsedUrl.toString()}`;
  }
}

async function readDoc(form: FormData, kind: InputDoc["kind"]): Promise<InputDoc | null> {
  let text = String(form.get(kind) ?? "").trim();
  if (kind === "posting") {
    const postingUrl = String(form.get("postingUrl") ?? "").trim();
    if (postingUrl) {
      const fetched = await fetchPostingFromUrl(postingUrl);
      text = [fetched, text].filter(Boolean).join("\n\n");
    } else if (/^https?:\/\/\S+$/i.test(text)) {
      text = await fetchPostingFromUrl(text);
    }
  }
  const file = form.get(`${kind}File`);
  if (file instanceof File && file.size > 0) return readFile(kind, file, text);
  return text ? { kind, text } : null;
}

async function readFile(kind: InputDoc["kind"], file: File, text = ""): Promise<InputDoc> {
  if (file.size > MAX_FILE) throw new Error(`${file.name} 파일이 8MB를 넘습니다. 더 작은 파일을 올려 주세요.`);
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (isPdf) {
    const buf = Buffer.from(await file.arrayBuffer());
    return { kind, text, pdfBase64: buf.toString("base64"), fileName: file.name };
  }
  const fileText = await fileToText(file);
  return { kind, text: [text, fileText].filter(Boolean).join("\n"), fileName: file.name };
}

/** 자료 상자: 붙여넣은 글 + 파일 여러 개를 material 문서 여러 개로 */
async function readMaterial(form: FormData): Promise<InputDoc[]> {
  const files = form.getAll("materialFile").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_MATERIAL_FILES) throw new Error(`자료 파일은 ${MAX_MATERIAL_FILES}개까지 올릴 수 있습니다.`);
  const text = String(form.get("material") ?? "").trim();
  return [...(text ? [{ kind: "material" as const, text }] : []), ...(await Promise.all(files.map((f) => readFile("material", f))))];
}

/** 종류별로 이어 붙인다. 자소서가 있으면 자료 원문을 coverLetter로도 둔다(되풀이 감지·꼬리질문에 쓴다). */
function inputsText(docs: InputDoc[], hasCoverLetter: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of docs) out[d.kind] = [out[d.kind], d.text].filter(Boolean).join("\n\n");
  if (hasCoverLetter && !out.coverLetter && out.material) out.coverLetter = out.material;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.slice(0, 20000)]));
}

/**
 * 면접 만들기. 진행 단계를 NDJSON으로 흘려보내고 마지막 줄에 id를 준다.
 * {"step":"parse"} → {"step":"match"} → {"step":"setup"} → {"done":true,"id":"..."}
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("입력 형식이 올바르지 않습니다.");
  }

  let docs: InputDoc[];
  try {
    docs = [
      ...(await Promise.all(KINDS.map((k) => readDoc(form, k)))).filter((d): d is InputDoc => d !== null),
      ...(await readMaterial(form)),
    ];
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "파일을 읽지 못했습니다.");
  }
  // 폼 칸(분류·회사·세부 직무)은 짧은 값만 받는다
  const field = (k: string) => String(form.get(k) ?? "").trim().slice(0, 100);
  const categoryId = field("jobCategory");
  if (categoryId && !isJobCategory(categoryId)) return jsonError("직무 분류가 올바르지 않습니다.");
  if (!categoryId && !docs.some((d) => d.kind === "posting")) return jsonError("직무 분류를 고르거나 채용공고를 넣어 주세요.");

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
      try {
        send({ step: "parse" });
        // 서류가 없으면(직무 대분류만) 읽을 것이 없어 LLM을 부르지 않는다
        const parsed = docs.length ? await parseInputs(docs) : fallbackParse(docs);
        // 폼에서 직접 고른 값이 문서에서 읽은 값보다 우선한다
        if (field("company")) parsed.company = field("company");
        if (field("industry")) parsed.industry = field("industry");
        const companyType = ParsedInputSchema.shape.companyType.unwrap().safeParse(field("companyType"));
        if (companyType.success) parsed.companyType = companyType.data;
        parsed.job = field("jobDetail") || parsed.job || jobCategory(categoryId)?.label || "";
        parsed.jobCategory = (categoryId || classifyJob(parsed.job) || undefined) as typeof parsed.jobCategory;

        send({ step: "match" });
        const reviews = await store().listReviews({ status: "approved" });
        let queryEmbedding: number[] | undefined;
        if (providers().llm) {
          try {
            const missingEmb = reviews.filter((r) => !r.embedding);
            const texts = [
              `${parsed.company} ${parsed.job} ${parsed.industry} ${parsed.companyType} ${parsed.postingSummary}`,
              ...missingEmb.map((r) => `${r.company} ${r.job} ${r.industry} ${r.companyType} ${r.format} ${r.questions.join(" ")}`),
            ];
            const vecs = await embed(texts);
            queryEmbedding = vecs[0];
            missingEmb.forEach((r, i) => (r.embedding = vecs[i + 1]));
            // 계산한 후기 임베딩은 저장해 두고 재사용한다
            await store().saveReviews(missingEmb).catch(() => {});
          } catch (e) {
            console.error("[sessions] 임베딩 실패, 키워드 매칭만 사용", e);
          }
        }
        const match = matchReviews(parsed, reviews, { queryEmbedding });

        send({ step: "setup", match: match.summary });
        const userReview = docs.filter((d) => d.kind === "review").map((d) => d.text).join("\n");
        const { profile, plan } = await buildSetup(parsed, match, reviews, userReview);

        const p = providers();
        const session: Session = {
          id: crypto.randomUUID(),
          status: "setup",
          createdAt: new Date().toISOString(),
          inputsMeta: docs.map((d) => ({ kind: d.kind, fileName: d.fileName, chars: d.text.length + (d.pdfBase64 ? 1 : 0) })),
          inputsText: inputsText(docs, parsed.hasCoverLetter),
          parsed,
          match,
          profile,
          plan,
          hidePlan: true,
          transcript: [],
          answers: [],
          recordingUrl: null,
          startedAt: null,
          endedAt: null,
          report: null,
          demo: !p.llm,
        };
        await store().saveSession(session);
        send({ done: true, id: session.id });
      } catch (e) {
        console.error("[sessions] 생성 실패", e);
        send({ error: e instanceof Error ? e.message : "면접을 만들지 못했습니다. 잠시 후 다시 시도해 주세요." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

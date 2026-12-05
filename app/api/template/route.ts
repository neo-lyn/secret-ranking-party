import { csvTemplate } from "@/lib/csv";

export function GET(request: Request) {
  const locale = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "ko";
  const filename =
    locale === "en"
      ? "secret-ranking-party-questions.csv"
      : "secret-ranking-party-questions-ko.csv";
  return new Response(csvTemplate(locale), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename=${filename}`,
    },
  });
}

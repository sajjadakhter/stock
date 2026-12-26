import { NextResponse } from "next/server";
import { getPortfolioPnlReport } from "@/lib/portfolio-pnl-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const requestedId = new URL(request.url).searchParams.get("statementId");
  const result = getPortfolioPnlReport(requestedId);
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result.data);
}

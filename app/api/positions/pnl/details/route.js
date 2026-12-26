import { NextResponse } from "next/server";
import { getPortfolioPnlReport } from "@/lib/portfolio-pnl-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const searchParams = new URL(request.url).searchParams;
  const symbol = searchParams.get("symbol");
  const excludedType = searchParams.get("excludedType");
  if (Boolean(symbol) === Boolean(excludedType)) {
    return NextResponse.json({ error: "Choose a symbol or an excluded transaction type." }, { status: 400 });
  }

  const result = getPortfolioPnlReport(searchParams.get("statementId"), { includeDetails: true });
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });

  if (symbol) {
    const position = result.data.positions.find((item) => item.symbol === symbol.trim().toUpperCase());
    if (!position) return NextResponse.json({ error: "Position not found." }, { status: 404 });
    return NextResponse.json({
      scope: result.data.scope,
      snapshot: result.data.snapshot,
      kind: "position",
      position,
      transactions: position.transactions,
    });
  }

  const group = result.data.excluded.byType.find((item) => item.type === excludedType);
  if (!group) return NextResponse.json({ error: "Excluded transaction type not found." }, { status: 404 });
  return NextResponse.json({
    scope: result.data.scope,
    kind: "excluded",
    group,
    transactions: result.data.excluded.transactions.filter((item) => item.category === excludedType),
  });
}

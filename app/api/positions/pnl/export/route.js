import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getPortfolioPnlReport } from "@/lib/portfolio-pnl-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const requestedId = new URL(request.url).searchParams.get("statementId");
  const result = getPortfolioPnlReport(requestedId);
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });

  const { data: report } = result;
  const workbook = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ["Metric", "Value"],
    ["Calculation scope", report.scope.kind === "all" ? "All statements combined" : report.scope.fileName],
    ["Statement period", report.scope.kind === "statement" ? report.scope.statementPeriod || "Period not detected" : "All available periods"],
    ["Statement status", report.scope.kind === "statement" ? report.scope.status : "All statuses"],
    ["Positions analyzed", report.summary.positionCount],
    ["Realized P&L · matched lots", report.summary.realizedPnl],
    ["Unrealized P&L · known lots", report.summary.knownUnrealizedPnl],
    ["Snapshot market value", report.summary.marketValue],
    ["Unmatched sale positions", report.summary.unmatchedSalePositionCount],
    ["Unmatched sale proceeds", report.summary.unmatchedSaleProceeds],
    ["Positions not reconciled to snapshot", report.summary.unmatchedPositionCount],
    ["Excluded entries", report.excluded.count],
    ["Excluded debit total", report.excluded.debit],
    ["Excluded credit total", report.excluded.credit],
    ["Excluded net cash outflow", report.excluded.netCashOutflow],
    ["Holdings snapshot", report.snapshot?.fileName || "Unavailable"],
    ["Snapshot period", report.snapshot?.statementPeriod || "Not available"],
    ["Note", "Net excluded cash flow is not itself profit or loss. Amounts are estimates based on recorded transactions."],
  ]);
  summarySheet["!cols"] = [{ wch: 38 }, { wch: 65 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

  const positionHeaders = [
    "Symbol",
    "Current qty",
    "Market value",
    "FIFO open qty",
    "FIFO open cost",
    "Known-lot unrealized",
    "Matched realized",
    "Unmatched sell qty",
    "Holdings check",
  ];
  const positionsSheet = XLSX.utils.aoa_to_sheet([
    positionHeaders,
    ...report.positions.map((position) => [
      position.symbol,
      position.currentQuantity,
      position.marketValue,
      position.openTradeQuantity,
      position.fifoOpenCost,
      position.knownUnrealizedPnl,
      position.realizedPnl,
      position.unmatchedSaleQuantity,
      position.basisCoverage,
    ]),
  ]);
  positionsSheet["!cols"] = [
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 22 },
    { wch: 18 },
    { wch: 20 },
    { wch: 38 },
  ];
  XLSX.utils.book_append_sheet(workbook, positionsSheet, "Positions");

  const excludedSheet = XLSX.utils.aoa_to_sheet([
    ["Stored type", "Entries", "Debit total", "Credit total", "Net cash outflow"],
    ...report.excluded.byType.map((group) => [
      group.type,
      group.count,
      group.debit,
      group.credit,
      group.netCashOutflow,
    ]),
    ["Total excluded", report.excluded.count, report.excluded.debit, report.excluded.credit, report.excluded.netCashOutflow],
  ]);
  excludedSheet["!cols"] = [
    { wch: 24 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(workbook, excludedSheet, "Excluded cash flows");

  const workbookData = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
  const baseName = report.scope.kind === "all"
    ? "position-pnl-all-statements"
    : `position-pnl-${report.scope.fileName.replace(/\.[^.]+$/, "")}`;
  const safeBaseName = baseName.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "position-pnl";
  return new NextResponse(workbookData, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeBaseName}.xlsx"`,
    },
  });
}

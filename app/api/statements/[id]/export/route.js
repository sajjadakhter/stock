import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { listStatements } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(_request, { params }) {
  const { id } = await params;
  const statement = listStatements().find((item) => item.id === Number(id));
  if (!statement) return NextResponse.json({ error: "Statement not found." }, { status: 404 });

  const workbook = XLSX.utils.book_new();
  const transactionRows = (statement.transactions || []).map((transaction) => ({
    Entry: transaction.entry_number,
    "Trade date": transaction.transaction_date,
    Narration: transaction.narration,
    Debit: transaction.debit,
    Credit: transaction.credit,
    Balance: transaction.balance,
    Effect: transaction.effect_date,
    Status: transaction.transaction_status === "DUPLICATE" ? "Already known" : "New",
  }));
  const transactionSheet = XLSX.utils.json_to_sheet(transactionRows);
  transactionSheet["!cols"] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 55 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, transactionSheet, "Transactions");

  const workbookData = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
  const safeBaseName = statement.file_name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || `statement-${statement.id}`;
  const headers = new Headers({
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${safeBaseName}.xlsx"`,
  });
  return new NextResponse(workbookData, { status: 200, headers });
}

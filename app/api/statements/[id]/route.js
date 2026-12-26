import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { deleteStatement, getStoredFile, refreshTransactionStatuses } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(_request, { params }) {
  const { id } = await params;
  const statement = getStoredFile(Number(id));
  if (!statement) return NextResponse.json({ error: "Statement not found." }, { status: 404 });
  const deleted = deleteStatement(Number(id));
  if (deleted) refreshTransactionStatuses();
  if (deleted) await fs.unlink(path.join(process.cwd(), "statements", path.basename(statement.file_path))).catch(() => {});
  return NextResponse.json({ deleted });
}
import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { getStoredFile, replaceParsedData } from "@/lib/db";
import { parseStatement } from "@/lib/parser";

export const runtime = "nodejs";

export async function POST(_request, { params }) {
  const { id } = await params;
  const statement = getStoredFile(Number(id));
  if (!statement) return NextResponse.json({ error: "Statement not found." }, { status: 404 });
  const temporaryPath = path.join(process.cwd(), "statements", `reparse-${id}-${Date.now()}-${statement.file_name}`);
  const originalData = statement.file_data || await fs.readFile(path.join(process.cwd(), "statements", path.basename(statement.file_path))).catch(() => null);
  if (!originalData) return NextResponse.json({ error: "Original upload is not available for this statement." }, { status: 404 });
  await fs.writeFile(temporaryPath, originalData);
  try {
    const parsed = await parseStatement(temporaryPath, statement.file_type);
    return NextResponse.json({ statement: replaceParsedData(Number(id), parsed) });
  } catch (error) {
    return NextResponse.json({ error: `Could not reparse this file: ${error.message}` }, { status: 422 });
  } finally {
    await fs.unlink(temporaryPath).catch(() => {});
  }
}
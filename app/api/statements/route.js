import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { createStatement, hashFile, listStatements } from "@/lib/db";
import { parseStatement } from "@/lib/parser";
export const runtime = "nodejs";
export async function GET() { return NextResponse.json({ statements: listStatements() }); }
export async function POST(request) {
  const formData = await request.formData(); const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a statement file to upload." }, { status: 400 });
  const statementsDirectory = path.join(process.cwd(), "statements"); await fs.mkdir(statementsDirectory, { recursive: true });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-"); const storedName = `${Date.now()}-${safeName}`; const filePath = path.join(statementsDirectory, storedName); const fileData = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(filePath, fileData);
  try { const parsed = await parseStatement(filePath, file.type); const statement = createStatement({ fileName: file.name, filePath: `statements/${storedName}`, fileType: file.type || "application/octet-stream", fileData, fileSha256: hashFile(fileData), ...parsed }); return NextResponse.json({ statement }, { status: 201 }); }
  catch (error) { await fs.unlink(filePath).catch(() => {}); return NextResponse.json({ error: `Could not parse this file: ${error.message}` }, { status: 422 }); }
}
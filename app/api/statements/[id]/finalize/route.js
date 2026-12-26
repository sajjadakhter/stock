import { NextResponse } from "next/server";
import { finalizeStatement } from "@/lib/db";
export const runtime = "nodejs";
export async function POST(_request, { params }) { const { id } = await params; if (!finalizeStatement(Number(id))) return NextResponse.json({ error: "Only an existing draft can be finalized." }, { status: 409 }); return NextResponse.json({ status: "FINAL" }); }
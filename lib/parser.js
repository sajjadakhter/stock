import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";

function numberFromText(value) { if (!value) return null; const number = Number(value.replace(/[^\d.-]/g, "")); return Number.isFinite(number) ? number : null; }
function firstMatch(text, patterns) { for (const pattern of patterns) { const match = text.match(pattern); if (match?.[1]) return match[1].trim(); } return null; }
function groupedRows(items) { const rows = new Map(); for (const item of items) { const key = item.y.toFixed(1); if (!rows.has(key)) rows.set(key, []); rows.get(key).push(item); } return [...rows.values()].map((row) => row.sort((a, b) => a.x - b.x)); }
function columnText(row, minimum, maximum = Infinity) { return row.filter((item) => item.x >= minimum && item.x < maximum).map((item) => item.s.trim()).filter(Boolean).join(" ").trim(); }
function transactionFingerprint(transaction) { return crypto.createHash("sha256").update([transaction.entryNumber, transaction.transactionDate, transaction.narration, transaction.debit, transaction.credit, transaction.balance, transaction.effectDate].join("|"), "utf8").digest("hex"); }
const monthNumbers = new Map(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((name, index) => [name.toLowerCase(), index + 1]));
function parseNarration(narration) {
  const normalized = narration.replace(/\s+/g, " ").trim();
  const typeMatch = normalized.match(/^(?:T\+\d+\s+)?(BUY|SELL|DIFFERENCE|DIFF)\b/i);
  const transactionType = typeMatch ? (typeMatch[1].toUpperCase() === "DIFF" ? "DIFFERENCE" : typeMatch[1].toUpperCase()) : (/CHARGES?|FEE|CUSTODY|CGT|TARIFF|TAX/i.test(normalized) ? "FEE" : (/FUNDS|TRANSFER|ONLINE/i.test(normalized) ? "TRANSFER" : "OTHER"));
  const referenceNumber = normalized.match(/#\s*([A-Z0-9-]+)/i)?.[1] || null;
  const securityMatch = normalized.match(/\b([A-Z][A-Z0-9]{1,9})\s+(\d+(?:\.\d+)?)\s*@(?:\s*([\d,]+(?:\.\d+)?|\.\d+))?/i);
  return { transactionType, securitySymbol: securityMatch?.[1]?.toUpperCase() || null, quantity: securityMatch ? Number(securityMatch[2]) : null, referenceNumber, unitPrice: securityMatch?.[3] ? numberFromText(securityMatch[3]) : null };
}
function parseTables(pages) {
  const transactions = []; const inventory = []; let openingBalance = null;
  for (const page of pages) {
    for (const row of groupedRows(page)) {
      const entryNumber = columnText(row, 0, 35); const transactionDate = columnText(row, 35, 70); const narration = columnText(row, 70, 240);
      if (/Balance B\/F/i.test(narration)) openingBalance = numberFromText(columnText(row, 395, 480));
      if (/^(CV|PV|GV)\d+$/.test(entryNumber) && /^\d{2}-\d{2}-\d{2,4}$/.test(transactionDate) && narration) { const transaction = { entryNumber, transactionDate, narration, debit: numberFromText(columnText(row, 220, 310)), credit: numberFromText(columnText(row, 310, 395)), balance: numberFromText(columnText(row, 395, 480)), chequeNumber: columnText(row, 475, 505) || null, chequeDate: null, effectDate: columnText(row, 500), rawText: row.map((item) => item.s.trim()).filter(Boolean).join(" | "), ...parseNarration(narration) }; transaction.fingerprint = transactionFingerprint(transaction); transactions.push(transaction); }
    }
    const anchor = page.find((item) => item.s.includes("Inventory Position"));
    if (!anchor) continue;
    for (const row of groupedRows(page)) { const symbol = columnText(row, 0, 45); const itemName = columnText(row, 45, 350); if (anchor.y > row[0].y && row[0].y > anchor.y - 110 && /^[A-Z][A-Z0-9]+$/.test(symbol) && itemName) inventory.push({ symbol, itemName, quantity: numberFromText(columnText(row, 350, 415)), closingRate: numberFromText(columnText(row, 415, 505)), amount: numberFromText(columnText(row, 505)) }); }
  }
  return { transactions, inventory, openingBalance };
}

function parseDocxDate(value) {
  const match = /^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/.exec(value || "");
  if (!match) return null;
  const month = monthNumbers.get(match[1].toLowerCase());
  if (!month) return null;
  return `${match[2].padStart(2, "0")}-${String(month).padStart(2, "0")}-${match[3]}`;
}

export function parseDocxText(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const transactions = [];
  let openingBalance = null;
  let closingBalance = null;
  let fromDate = null;
  let toDate = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fromMatch = /^From\s*:\s*(.+)$/i.exec(line);
    const toMatch = /^To\s*:\s*(.+)$/i.exec(line);
    if (fromMatch) fromDate = parseDocxDate(fromMatch[1]);
    if (toMatch) toDate = parseDocxDate(toMatch[1]);

    const transactionDate = parseDocxDate(line);
    if (!transactionDate) continue;

    const [narration, debitText, creditText, balanceText] = lines.slice(index + 1, index + 5);
    const moneyPattern = /^-?[\d,]+(?:\.\d+)?$/;
    if (!narration || !moneyPattern.test(debitText || "") || !moneyPattern.test(creditText || "") || !moneyPattern.test(balanceText || "")) continue;
    index += 4;

    const balance = numberFromText(balanceText);
    if (/^opening balance\b/i.test(narration)) {
      openingBalance = balance;
      continue;
    }
    if (/^net balance\b/i.test(narration)) {
      closingBalance = balance;
      continue;
    }

    const transaction = {
      entryNumber: null,
      transactionDate,
      narration,
      debit: numberFromText(debitText),
      credit: numberFromText(creditText),
      balance,
      chequeNumber: null,
      chequeDate: null,
      effectDate: null,
      rawText: [line, narration, debitText, creditText, balanceText].join(" | "),
      ...parseNarration(narration),
    };
    transaction.fingerprint = transactionFingerprint(transaction);
    transactions.push(transaction);
  }

  return {
    transactions,
    inventory: [],
    openingBalance,
    closingBalance,
    statementPeriod: fromDate && toDate ? `${fromDate} to ${toDate}` : null,
  };
}

export async function parseStatement(filePath, fileType) {
  let text = ""; let tables = { transactions: [], inventory: [] };
  if (fileType === "application/pdf" || path.extname(filePath).toLowerCase() === ".pdf") {
    const result = await pdfParse(await fs.readFile(filePath), { pagerender: async (page) => { const content = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false }); return JSON.stringify(content.items.map((item) => ({ s: item.str, x: item.transform[4], y: item.transform[5] }))); } });
    const pages = result.text.trim().split(/\n\n+/).map((page) => JSON.parse(page)); text = pages.flat().map((item) => item.s).join("\n"); tables = parseTables(pages);
  } else if (fileType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || path.extname(filePath).toLowerCase() === ".docx") {
    const result = await mammoth.extractRawText({ path: filePath });
    text = result.value;
    tables = parseDocxText(text);
  } else text = await fs.readFile(filePath, "utf8");
  const dateRange = text.match(/(?:From Date\s*:\s*)?(\d{2}-\d{2}-\d{4})\s+(\d{2}-\d{2}-\d{4})\s+From Date/s);
  return { accountName: firstMatch(text, [/SFT\d+\s+(.+?)\s+CDC Id/i, /account(?: name)?\s*[:#-]\s*(.+)/i]), statementPeriod: tables.statementPeriod ?? (dateRange ? `${dateRange[1]} to ${dateRange[2]}` : null), openingBalance: tables.openingBalance ?? tables.transactions[0]?.balance ?? null, closingBalance: tables.closingBalance ?? tables.transactions.at(-1)?.balance ?? null, transactionCount: tables.transactions.length, transactions: tables.transactions, inventory: tables.inventory, extractedText: text.slice(0, 20000) };
}
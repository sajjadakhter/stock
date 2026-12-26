import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const dataDirectory = path.join(process.cwd(), "data");
fs.mkdirSync(dataDirectory, { recursive: true });
const database = new Database(path.join(dataDirectory, "statements.db"));
database.pragma("busy_timeout = 5000");
database.pragma("foreign_keys = ON");
database.exec(`CREATE TABLE IF NOT EXISTS statements (id INTEGER PRIMARY KEY AUTOINCREMENT, file_name TEXT NOT NULL, file_path TEXT NOT NULL, file_type TEXT NOT NULL, file_data BLOB, file_sha256 TEXT, account_name TEXT, statement_period TEXT, opening_balance REAL, closing_balance REAL, transaction_count INTEGER NOT NULL DEFAULT 0, new_transaction_count INTEGER NOT NULL DEFAULT 0, duplicate_transaction_count INTEGER NOT NULL DEFAULT 0, extracted_text TEXT, status TEXT NOT NULL DEFAULT 'DRAFT', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, finalized_at TEXT);
CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, statement_id INTEGER NOT NULL REFERENCES statements(id) ON DELETE CASCADE, entry_number TEXT, transaction_date TEXT, narration TEXT, debit REAL, credit REAL, balance REAL, cheque_number TEXT, cheque_date TEXT, effect_date TEXT, raw_text TEXT, transaction_status TEXT NOT NULL DEFAULT 'NEW', duplicate_of_id INTEGER REFERENCES transactions(id), transaction_type TEXT, security_symbol TEXT, quantity REAL, reference_number TEXT, unit_price REAL);
CREATE TABLE IF NOT EXISTS inventory (id INTEGER PRIMARY KEY AUTOINCREMENT, statement_id INTEGER NOT NULL REFERENCES statements(id) ON DELETE CASCADE, symbol TEXT, item_name TEXT, quantity REAL, closing_rate REAL, amount REAL);`);
for (const column of ["file_data BLOB", "file_sha256 TEXT"]) { try { database.exec(`ALTER TABLE statements ADD COLUMN ${column}`); } catch {} }
for (const column of ["new_transaction_count INTEGER NOT NULL DEFAULT 0", "duplicate_transaction_count INTEGER NOT NULL DEFAULT 0"]) { try { database.exec(`ALTER TABLE statements ADD COLUMN ${column}`); } catch {} }
for (const column of ["fingerprint TEXT", "transaction_status TEXT NOT NULL DEFAULT 'NEW'", "duplicate_of_id INTEGER"]) { try { database.exec(`ALTER TABLE transactions ADD COLUMN ${column}`); } catch {} }
for (const column of ["transaction_type TEXT", "security_symbol TEXT", "quantity REAL", "reference_number TEXT", "unit_price REAL"]) { try { database.exec(`ALTER TABLE transactions ADD COLUMN ${column}`); } catch {} }
const legacyTransactions = database.prepare("SELECT id, entry_number, transaction_date, narration, debit, credit, balance, effect_date FROM transactions WHERE fingerprint IS NULL").all();
const updateFingerprint = database.prepare("UPDATE transactions SET fingerprint = ? WHERE id = ?");
for (const transaction of legacyTransactions) updateFingerprint.run(crypto.createHash("sha256").update([transaction.entry_number, transaction.transaction_date, transaction.narration, transaction.debit, transaction.credit, transaction.balance, transaction.effect_date].join("|"), "utf8").digest("hex"), transaction.id);
const legacyParsed = database.prepare("SELECT id, narration FROM transactions WHERE transaction_type IS NULL").all();
for (const transaction of legacyParsed) { const normalized = transaction.narration.replace(/\s+/g, " ").trim(); const typeMatch = normalized.match(/^(?:T\+\d+\s+)?(BUY|SELL|DIFFERENCE)\b/i); const symbolMatch = normalized.match(/\b([A-Z][A-Z0-9]{1,9})\s+(\d+(?:\.\d+)?)\s*@/i); const reference = normalized.match(/#\s*([A-Z0-9-]+)/i)?.[1] || null; const type = typeMatch ? typeMatch[1].toUpperCase() : (/CHARGES?|FEE|CUSTODY|CGT|TARIFF|TAX/i.test(normalized) ? "FEE" : (/FUNDS|TRANSFER|ONLINE/i.test(normalized) ? "TRANSFER" : "OTHER")); database.prepare("UPDATE transactions SET transaction_type = ?, security_symbol = ?, quantity = ?, reference_number = ? WHERE id = ?").run(type, symbolMatch?.[1]?.toUpperCase() || null, symbolMatch ? Number(symbolMatch[2]) : null, reference, transaction.id); }
database.exec("CREATE UNIQUE INDEX IF NOT EXISTS transactions_statement_fingerprint ON transactions(statement_id, fingerprint) WHERE fingerprint IS NOT NULL");
database.exec("UPDATE transactions SET transaction_status = CASE WHEN id = (SELECT MIN(first.id) FROM transactions first WHERE first.fingerprint = transactions.fingerprint) THEN 'NEW' ELSE 'DUPLICATE' END, duplicate_of_id = (SELECT MIN(first.id) FROM transactions first WHERE first.fingerprint = transactions.fingerprint) WHERE fingerprint IS NOT NULL");
database.exec("UPDATE statements SET new_transaction_count = (SELECT COUNT(*) FROM transactions WHERE statement_id = statements.id AND transaction_status = 'NEW'), duplicate_transaction_count = (SELECT COUNT(*) FROM transactions WHERE statement_id = statements.id AND transaction_status = 'DUPLICATE')");
const legacyFiles = database.prepare("SELECT id, file_path FROM statements WHERE file_data IS NULL").all();
const saveFile = database.prepare("UPDATE statements SET file_data = ?, file_sha256 = ? WHERE id = ?");
for (const statement of legacyFiles) { try { const fileData = fs.readFileSync(path.join(process.cwd(), "statements", path.basename(statement.file_path))); saveFile.run(fileData, crypto.createHash("sha256").update(fileData).digest("hex"), statement.id); } catch {} }

export function listStatements() {
  const statements = database.prepare("SELECT id, file_name, file_path, file_type, file_sha256, account_name, statement_period, opening_balance, closing_balance, transaction_count, new_transaction_count, duplicate_transaction_count, extracted_text, status, created_at, finalized_at FROM statements ORDER BY created_at DESC, id DESC").all();
  const transactions = database.prepare("SELECT * FROM transactions WHERE statement_id = ? ORDER BY id");
  const inventory = database.prepare("SELECT * FROM inventory WHERE statement_id = ? ORDER BY id");
  return statements.map((statement) => ({ ...statement, transactions: transactions.all(statement.id), inventory: inventory.all(statement.id) }));
}
export function createStatement(statement) {
  const insertStatement = database.prepare(`INSERT INTO statements (file_name, file_path, file_type, file_data, file_sha256, account_name, statement_period, opening_balance, closing_balance, transaction_count, extracted_text) VALUES (@fileName, @filePath, @fileType, @fileData, @fileSha256, @accountName, @statementPeriod, @openingBalance, @closingBalance, @transactionCount, @extractedText)`);
  const insertTransaction = database.prepare("INSERT OR IGNORE INTO transactions (statement_id, entry_number, transaction_date, narration, debit, credit, balance, cheque_number, cheque_date, effect_date, raw_text, fingerprint, transaction_status, duplicate_of_id, transaction_type, security_symbol, quantity, reference_number, unit_price) VALUES (?, @entryNumber, @transactionDate, @narration, @debit, @credit, @balance, @chequeNumber, @chequeDate, @effectDate, @rawText, @fingerprint, @transactionStatus, @duplicateOfId, @transactionType, @securitySymbol, @quantity, @referenceNumber, @unitPrice)");
  const insertInventory = database.prepare("INSERT INTO inventory (statement_id, symbol, item_name, quantity, closing_rate, amount) VALUES (?, @symbol, @itemName, @quantity, @closingRate, @amount)");
  const updateCounts = database.prepare("UPDATE statements SET new_transaction_count = ?, duplicate_transaction_count = ? WHERE id = ?");
  const create = database.transaction((value) => { const result = insertStatement.run(value); let newCount = 0; let duplicateCount = 0; for (const transaction of value.transactions || []) { const existing = database.prepare("SELECT id FROM transactions WHERE fingerprint = ? ORDER BY id LIMIT 1").get(transaction.fingerprint); if (existing) duplicateCount += 1; else newCount += 1; insertTransaction.run(result.lastInsertRowid, { ...transaction, transactionStatus: existing ? "DUPLICATE" : "NEW", duplicateOfId: existing?.id || null }); } updateCounts.run(newCount, duplicateCount, result.lastInsertRowid); for (const item of value.inventory || []) insertInventory.run(result.lastInsertRowid, item); return result.lastInsertRowid; });
  const statementId = create(statement);
  return listStatements().find((item) => item.id === statementId);
}
export function getStoredFile(id) { return database.prepare("SELECT id, file_name, file_path, file_type, file_data FROM statements WHERE id = ?").get(id); }
export function deleteStatement(id) { return database.prepare("DELETE FROM statements WHERE id = ?").run(id).changes > 0; }
export function refreshTransactionStatuses() {
  database.exec("UPDATE transactions SET transaction_status = CASE WHEN id = (SELECT MIN(first.id) FROM transactions first WHERE first.fingerprint = transactions.fingerprint) THEN 'NEW' ELSE 'DUPLICATE' END, duplicate_of_id = (SELECT MIN(first.id) FROM transactions first WHERE first.fingerprint = transactions.fingerprint) WHERE fingerprint IS NOT NULL");
  database.exec("UPDATE statements SET new_transaction_count = (SELECT COUNT(*) FROM transactions WHERE statement_id = statements.id AND transaction_status = 'NEW'), duplicate_transaction_count = (SELECT COUNT(*) FROM transactions WHERE statement_id = statements.id AND transaction_status = 'DUPLICATE')");
}
export function statementOptions() { return database.prepare("SELECT id, file_name, statement_period, status, transaction_count FROM statements ORDER BY created_at DESC, id DESC").all(); }
export function uniqueTransactions() { return database.prepare("SELECT t.*, s.file_name, s.statement_period FROM transactions t JOIN statements s ON s.id = t.statement_id WHERE t.id IN (SELECT MIN(id) FROM transactions GROUP BY fingerprint) ORDER BY t.transaction_date DESC, t.id DESC").all(); }
export function transactionsForStatement(id) { return database.prepare("SELECT * FROM transactions WHERE statement_id = ? ORDER BY id").all(id); }
export function latestFinalInventory() {
  const statement = database.prepare("SELECT id, file_name, statement_period FROM statements WHERE status = 'FINAL' AND EXISTS (SELECT 1 FROM inventory WHERE inventory.statement_id = statements.id) ORDER BY created_at DESC, id DESC LIMIT 1").get();
  if (!statement) return null;
  const items = database.prepare("SELECT symbol, quantity, closing_rate, amount FROM inventory WHERE statement_id = ? ORDER BY symbol").all(statement.id);
  return { ...statement, items };
}
export function inventoryForStatement(id) {
  const statement = database.prepare("SELECT id, file_name, statement_period FROM statements WHERE id = ?").get(id);
  if (!statement) return null;
  const items = database.prepare("SELECT symbol, quantity, closing_rate, amount FROM inventory WHERE statement_id = ? ORDER BY symbol").all(id);
  return { ...statement, items };
}
export function replaceParsedData(id, parsed) {
  const update = database.prepare("UPDATE statements SET account_name = @accountName, statement_period = @statementPeriod, opening_balance = @openingBalance, closing_balance = @closingBalance, transaction_count = @transactionCount, new_transaction_count = @newTransactionCount, duplicate_transaction_count = @duplicateTransactionCount, extracted_text = @extractedText, status = 'DRAFT', finalized_at = NULL WHERE id = @id");
  const remove = database.prepare("DELETE FROM transactions WHERE statement_id = ?");
  const insertTransaction = database.prepare("INSERT OR IGNORE INTO transactions (statement_id, entry_number, transaction_date, narration, debit, credit, balance, cheque_number, cheque_date, effect_date, raw_text, fingerprint, transaction_status, duplicate_of_id, transaction_type, security_symbol, quantity, reference_number, unit_price) VALUES (?, @entryNumber, @transactionDate, @narration, @debit, @credit, @balance, @chequeNumber, @chequeDate, @effectDate, @rawText, @fingerprint, @transactionStatus, @duplicateOfId, @transactionType, @securitySymbol, @quantity, @referenceNumber, @unitPrice)");
  const insertInventory = database.prepare("INSERT INTO inventory (statement_id, symbol, item_name, quantity, closing_rate, amount) VALUES (?, @symbol, @itemName, @quantity, @closingRate, @amount)");
  database.transaction(() => { remove.run(id); let newCount = 0; let duplicateCount = 0; for (const transaction of parsed.transactions || []) { const existing = database.prepare("SELECT id FROM transactions WHERE fingerprint = ? ORDER BY id LIMIT 1").get(transaction.fingerprint); if (existing) duplicateCount += 1; else newCount += 1; insertTransaction.run(id, { ...transaction, transactionStatus: existing ? "DUPLICATE" : "NEW", duplicateOfId: existing?.id || null }); } update.run({ ...parsed, newTransactionCount: newCount, duplicateTransactionCount: duplicateCount, id }); database.prepare("DELETE FROM inventory WHERE statement_id = ?").run(id); for (const item of parsed.inventory || []) insertInventory.run(id, item); })();
  refreshTransactionStatuses();
  return listStatements().find((statement) => statement.id === id);
}
export function hashFile(buffer) { return crypto.createHash("sha256").update(buffer).digest("hex"); }
export function finalizeStatement(id) {
  const result = database.prepare("UPDATE statements SET status = 'FINAL', finalized_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'DRAFT'").run(id);
  return result.changes > 0;
}
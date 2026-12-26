import { inventoryForStatement, latestFinalInventory, statementOptions, transactionsForStatement, uniqueTransactions } from "@/lib/db";
import { calculatePortfolioPnl } from "@/lib/portfolio-pnl";

export function getPortfolioPnlReport(requestedId, calculationOptions) {
  const statements = statementOptions();
  let transactions = uniqueTransactions();
  let snapshot = latestFinalInventory();
  let scope = { kind: "all", statementId: null, label: "All statements" };

  if (requestedId && requestedId !== "all") {
    const statementId = Number(requestedId);
    if (!Number.isSafeInteger(statementId) || statementId <= 0) {
      return { status: 400, error: "Choose a valid statement." };
    }
    const statement = statements.find((item) => item.id === statementId);
    if (!statement) return { status: 404, error: "Statement not found." };
    transactions = transactionsForStatement(statementId);
    snapshot = inventoryForStatement(statementId);
    scope = {
      kind: "statement",
      statementId,
      fileName: statement.file_name,
      statementPeriod: statement.statement_period,
      status: statement.status,
    };
  }

  return {
    status: 200,
    data: {
      ...calculatePortfolioPnl(transactions, snapshot, calculationOptions),
      scope,
      statements,
    },
  };
}

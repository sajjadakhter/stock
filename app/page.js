"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const formatMoney = (value) => value == null ? "--" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);

export default function Home() {
  const [statements, setStatements] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [finalizingId, setFinalizingId] = useState(null);
  const [reviewingId, setReviewingId] = useState(null);
  const fileInput = useRef(null);
  async function loadStatements() { const response = await fetch("/api/statements"); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load statements."); setStatements(data.statements || []); }
  useEffect(() => {
    let active = true;
    fetch("/api/statements").then((response) => response.json()).then((data) => { if (active) setStatements(data.statements || []); });
    return () => { active = false; };
  }, []);
  async function upload(file) {
    if (!file) return;
    setIsUploading(true); setMessage("");
    const formData = new FormData(); formData.append("file", file);
    const response = await fetch("/api/statements", { method: "POST", body: formData }); const data = await response.json();
    setIsUploading(false); setMessage(response.ok ? "Statement parsed and added to drafts." : data.error); if (response.ok) loadStatements();
  }
  async function finalize(id) {
    setFinalizingId(id); setMessage("");
    try {
      const response = await fetch(`/api/statements/${id}/finalize`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Could not commit this statement.");
        return;
      }
      setMessage("Statement committed as final.");
      try {
        await loadStatements();
      } catch (error) {
        setMessage(`Statement committed, but the list could not refresh: ${error.message}`);
      }
    } catch (error) {
      setMessage(`Could not commit this statement: ${error.message}`);
    } finally {
      setFinalizingId(null);
    }
  }
  async function reparse(id) {
    setMessage("Reparsing original upload...");
    const response = await fetch(`/api/statements/${id}/reparse`, { method: "POST" });
    const data = await response.json();
    setMessage(response.ok ? "Statement reparsed and returned to drafts." : data.error);
    if (response.ok) { setReviewingId(id); loadStatements(); }
  }
  async function deleteStatement(id) {
    if (!window.confirm("Delete this statement and its parsed data?")) return;
    const response = await fetch(`/api/statements/${id}`, { method: "DELETE" });
    if (response.ok) { setMessage("Statement deleted."); setReviewingId(null); loadStatements(); }
  }
  const drafts = statements.filter((statement) => statement.status === "DRAFT");
  const finals = statements.filter((statement) => statement.status === "FINAL");
  return <main className="workspace">
    <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">S</span><span>Statement Desk</span></Link><div className="topbar-meta"><Link className="topbar-link" href="/">Statements</Link><span className="divider" /><Link className="topbar-link" href="/positions">Position P&amp;L</Link><span className="divider" /><Link className="topbar-link" href="/transactions">Transaction ledger</Link><span className="divider" /><span className="live-dot" /> SQLite connected</div></header>
    <section className="intro"><div><p className="eyebrow">Finance operations / 2026</p><h1>Review your statements.</h1><p className="lede">Upload, inspect, and commit clean statement data without losing the paper trail.</p></div><div className="summary"><div><strong>{drafts.length}</strong><span>Needs review</span></div><div><strong>{finals.length}</strong><span>Committed</span></div></div></section>
    <section className="content-grid"><div className="primary-column"><button className="upload-zone" onClick={() => fileInput.current?.click()} disabled={isUploading}><span className="upload-icon">↑</span><span className="upload-title">{isUploading ? "Parsing statement..." : "Upload a statement"}</span><span className="upload-hint">PDF, DOCX, CSV, or TXT · select a file to begin</span></button><input ref={fileInput} type="file" accept=".pdf,.docx,.csv,.txt" hidden onChange={(event) => upload(event.target.files?.[0])} />{message && <p className="notice" role="status">{message}</p>}<div className="section-heading"><div><p className="eyebrow">Statement archive</p><h2>All statements <span>{statements.length}</span></h2></div><span className="sort-label">Newest first</span></div><div className="statement-list">{statements.length === 0 && <div className="empty-state">No statements yet. Upload one to start a review.</div>}{statements.map((statement) => <StatementCard key={statement.id} statement={statement} reviewing={reviewingId === statement.id} finalizing={finalizingId === statement.id} onReview={() => setReviewingId(reviewingId === statement.id ? null : statement.id)} onFinalize={finalize} onReparse={reparse} onDelete={deleteStatement} />)}</div></div><aside className="side-panel"><p className="eyebrow">Ledger health</p><h2>All caught up?</h2><div className="health-ring"><strong>{statements.length ? Math.round((finals.length / statements.length) * 100) : 0}%</strong><span>committed</span></div><p className="side-copy">Finalized statements are locked into your local ledger. Drafts remain editable until you commit them.</p><div className="legend"><span><i className="dot draft" /> Draft review</span><span><i className="dot final" /> Finalized</span></div></aside></section>
  </main>;
}

function StatementCard({ statement, reviewing, finalizing, onReview, onFinalize, onReparse, onDelete }) { const isFinal = statement.status === "FINAL"; return <article className="statement-card"><div className="card-top"><div className="file-badge">{statement.file_name.split(".").pop()?.toUpperCase() || "FILE"}</div><div className="file-info"><h3>{statement.file_name}</h3><p>{statement.account_name || "Account name not detected"} <span>·</span> {statement.statement_period || "Period not detected"}</p></div><span className={`status ${isFinal ? "final-status" : "draft-status"}`}>{isFinal ? "Final" : "Draft"}</span></div><div className="metrics"><div><span>Total rows</span><strong>{statement.transaction_count}</strong></div><div><span>New here</span><strong className="new-count">{statement.new_transaction_count}</strong></div><div><span>Already known</span><strong className="duplicate-count">{statement.duplicate_transaction_count}</strong></div><div><span>Holdings</span><strong>{statement.inventory?.length || 0}</strong></div></div><div className="card-footer"><span>Parsed {new Date(statement.created_at + "Z").toLocaleDateString()}</span><div className="card-actions"><button onClick={onReview}>{reviewing ? "Hide data" : "Review data"} <span>→</span></button><a className="export-action" href={`/api/statements/${statement.id}/export`} download>Export Excel</a><button className="quiet-action" onClick={() => onReparse(statement.id)}>Reparse</button><button className="delete-action" onClick={() => onDelete(statement.id)}>Delete</button></div></div>{reviewing && <ReviewTables statement={statement} onFinalize={onFinalize} isFinalizing={finalizing} showCommit={!isFinal} />}</article>; }

function ReviewTables({ statement, onFinalize, isFinalizing, showCommit }) { return <div className="review-data"><div className="review-header"><div><p className="eyebrow">Parsed data</p><h3>{showCommit ? "Review before committing" : "Finalized statement"}</h3></div>{showCommit && <button className="commit-button" disabled={isFinalizing} onClick={() => onFinalize(statement.id)}>{isFinalizing ? "Committing..." : "Commit as final"}</button>}</div><div className="table-block"><div className="table-title"><strong>Transactions</strong><span>{statement.new_transaction_count} new · {statement.duplicate_transaction_count} already known</span></div><div className="table-scroll"><table><thead><tr><th>Entry</th><th>Trade date</th><th>Narration</th><th>Debit</th><th>Credit</th><th>Balance</th><th>Effect</th><th>Status</th></tr></thead><tbody>{(statement.transactions || []).map((transaction) => <tr key={transaction.id}><td>{transaction.entry_number}</td><td>{transaction.transaction_date}</td><td>{transaction.narration}</td><td>{formatMoney(transaction.debit)}</td><td>{formatMoney(transaction.credit)}</td><td>{formatMoney(transaction.balance)}</td><td>{transaction.effect_date || "--"}</td><td>{transaction.transaction_status === "DUPLICATE" ? "Already known" : "New"}</td></tr>)}</tbody></table></div></div><div className="table-block"><div className="table-title"><strong>Inventory position</strong><span>{statement.inventory?.length || 0} holdings</span></div><div className="table-scroll"><table><thead><tr><th>Symbol</th><th>Item name</th><th>Quantity</th><th>Closing rate</th><th>Amount</th></tr></thead><tbody>{(statement.inventory || []).map((item) => <tr key={item.id}><td>{item.symbol}</td><td>{item.item_name}</td><td>{item.quantity}</td><td>{formatMoney(item.closing_rate)}</td><td>{formatMoney(item.amount)}</td></tr>)}</tbody></table></div></div></div>; }

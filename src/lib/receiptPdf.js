// src/lib/receiptPdf.js
/**
 * Branded PDF Invoice & Receipt Generator for ExamiTop Examiner Purchases
 */
import jsPDF from "jspdf";

export function downloadPaymentReceiptPdf(receipt, customer = {}) {
  if (!receipt || typeof window === "undefined") return;

  const doc = new jsPDF();
  const txId = String(receipt.txId || receipt.paymentId || receipt.txnId || "N/A");
  const receiptNo = String(receipt.receiptNo || txId);
  const orderId = String(receipt.orderId || "N/A");
  const amount = Math.max(0, Math.round(Number(receipt.amount) || 0));
  const planName = String(receipt.plan || "ExamiTop Plan");
  const rawDate = receipt.date ? new Date(receipt.date) : new Date();
  const dateLabel = Number.isNaN(rawDate.getTime())
    ? String(receipt.date || "")
    : rawDate.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

  // Top Brand Banner
  doc.setFillColor(24, 95, 165);
  doc.rect(0, 0, 210, 32, "F");

  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.setFont(undefined, "bold");
  doc.text("ExamiTop", 20, 18);

  doc.setFontSize(10);
  doc.setFont(undefined, "normal");
  doc.text("Official Payment Receipt & Token Ledger", 20, 25);

  doc.setFontSize(10);
  doc.setFont(undefined, "bold");
  doc.text(`STATUS: ${String(receipt.status || "PAID").toUpperCase()}`, 155, 20);

  // Invoice Metadata
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont(undefined, "bold");
  doc.text("Receipt No:", 20, 46);
  doc.text("Date & Time:", 20, 53);
  doc.text("Payment ID:", 20, 60);
  doc.text("Order ID:", 20, 67);
  doc.text("Gateway / Source:", 20, 74);

  doc.setFont(undefined, "normal");
  doc.text(receiptNo, 62, 46);
  doc.text(dateLabel, 62, 53);
  doc.text(txId, 62, 60);
  doc.text(orderId, 62, 67);
  doc.text(String(receipt.source || "Razorpay Gateway"), 62, 74);

  // Billed To Box
  doc.setFillColor(248, 250, 252);
  doc.rect(20, 82, 170, 24, "F");
  doc.setDrawColor(226, 232, 240);
  doc.rect(20, 82, 170, 24, "S");

  doc.setFont(undefined, "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("BILLED TO EDUCATOR", 25, 89);

  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${customer.name || "Examiner"}${customer.examinerId ? ` (${customer.examinerId})` : ""}`,
    25,
    96,
  );
  doc.setFont(undefined, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(String(customer.email || "N/A"), 25, 102);

  // Line Item Header
  doc.setFillColor(241, 245, 249);
  doc.rect(20, 115, 170, 10, "F");
  doc.setFont(undefined, "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Plan & Bucket Allocation", 25, 121.5);
  doc.text("Amount", 164, 121.5);

  // Line Item Row
  const creditDetail =
    receipt.tokenBucket === "subscription" || receipt.type === "Subscription"
      ? "30-Day (1 Month) Unlimited PRO Access"
      : `+${Number(receipt.tokensAdded) || 0} Premium Tokens (Unlimited students/test)`;

  doc.setFont(undefined, "bold");
  doc.setFontSize(11);
  doc.text(planName, 25, 134);
  doc.setFont(undefined, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(creditDetail, 25, 140);

  doc.setFont(undefined, "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Rs. ${amount}`, 164, 134);

  // Balance Snapshot if recorded
  if (receipt.balanceAfter !== null && receipt.balanceAfter !== undefined) {
    doc.setDrawColor(226, 232, 240);
    doc.line(20, 149, 190, 149);
    doc.setFontSize(9.5);
    doc.setFont(undefined, "normal");
    doc.setTextColor(71, 85, 105);
    const freeStr = receipt.freeAfter !== null && receipt.freeAfter !== undefined ? receipt.freeAfter : "-";
    const premStr = receipt.premiumAfter !== null && receipt.premiumAfter !== undefined ? receipt.premiumAfter : "-";
    doc.text(
      `Account Balance After Transaction -> Free: ${freeStr}  |  Premium: ${premStr}  |  Total: ${receipt.balanceAfter}`,
      20,
      157,
    );
  }

  if (receipt.validUntil) {
    const exp = new Date(receipt.validUntil);
    const expStr = Number.isNaN(exp.getTime())
      ? String(receipt.validUntil)
      : exp.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    doc.setFontSize(9.5);
    doc.setTextColor(16, 185, 129);
    doc.text(`PRO Unlimited Valid Until: ${expStr}`, 20, 165);
  }

  // Total Paid Summary Box
  doc.setDrawColor(203, 213, 225);
  doc.line(20, 174, 190, 174);
  doc.setFontSize(13);
  doc.setFont(undefined, "bold");
  doc.setTextColor(15, 23, 42);
  doc.text("Total Paid:", 122, 184);
  doc.setTextColor(16, 185, 129);
  doc.text(`Rs. ${amount} INR`, 156, 184);

  // Footer
  doc.setFontSize(9);
  doc.setFont(undefined, "normal");
  doc.setTextColor(148, 163, 184);
  doc.text(
    "This is a computer-generated receipt verified server-side by ExamiTop.",
    20,
    272,
  );
  doc.text("Support: support.examitop@gmail.com", 20, 278);

  doc.save(`ExamiTop_Receipt_${receiptNo}.pdf`);
}

import { formatInTimeZone } from "date-fns-tz";
import { Invoice, InvoiceItem } from '../types/billing';

export const CAMBODIA_TZ = "Asia/Phnom_Penh";

// Helper to get the current date/time exactly as it is in Cambodia
export const getCurrentCambodiaDate = () => {
  return new Date(formatInTimeZone(new Date(), CAMBODIA_TZ, "yyyy-MM-dd'T'HH:mm:ss.SSSxxx"));
};

// Helper to manually get current formatted date in Cambodia time
export const getCambodiaNowStr = (formatStr: string) => {
  return formatInTimeZone(new Date(), CAMBODIA_TZ, formatStr);
};

export const calculateTotal = (invoice: Invoice | Partial<Invoice>): number => {
  const altTotal =
    parseFloat(
      ((invoice as any).totalAmount ||
        (invoice as any).amount ||
        (invoice as any).total ||
        (invoice as any).total_amount) as any,
    ) || 0;

  // Safely parse items
  let safeItems: InvoiceItem[] = [];
  if (Array.isArray(invoice.items)) {
    safeItems = invoice.items;
  }

  const itemsTotal =
    safeItems.reduce((sum, item) => {
      let price =
        Number(item.priceUsd) ||
        Number((item as any).price) ||
        Number((item as any).price_usd) ||
        Number((item as any).rate) ||
        0;
      const qty = Number(item.quantity) || Number((item as any).qty) || 1;

      if (price === 0 && altTotal > 0 && safeItems.length > 0) {
        price = altTotal / safeItems.length / qty;
      }

      return sum + price * qty;
    }, 0) || 0;

  if (itemsTotal === 0 && altTotal) {
    return altTotal;
  }
  return itemsTotal;
};

export const getInvoicePaidAmount = (inv: Invoice): number => {
  const paidInitial = inv.amountReceivedUsd || 0;
  const paidHistory = inv.paymentHistory?.reduce((sum, p) => sum + p.amount, 0) || 0;
  return paidInitial + paidHistory;
};

export const getInvoiceBalance = (inv: Invoice): number => {
  return calculateTotal(inv) - getInvoicePaidAmount(inv);
};

export const formatCurrency = (amount: number): string => {
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
};

export const usdToKhr = (usd: number, rate: number = 4000): number => {
  return Math.round(usd * rate / 100) * 100;
};

export const distributeBulkPayment = (invoices: Invoice[], amount: number, cashier: string, note?: string): Invoice[] => {
  let remainingPayment = amount;
  const updatedInvoices: Invoice[] = [];
  
  // Sort by date ascending to pay oldest first
  const sortedDebtInvoices = [...invoices].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  for (const inv of sortedDebtInvoices) {
    if (remainingPayment <= 0) break;

    const balance = getInvoiceBalance(inv);
    if (balance <= 0) continue;

    const paymentForThisInvoice = Math.min(remainingPayment, balance);
    const newPayment = {
      date: getCurrentCambodiaDate().toISOString(),
      amount: paymentForThisInvoice,
      cashier: cashier,
      note: note || "Bulk Repayment"
    };

    const isFullyPaid = Math.abs(balance - paymentForThisInvoice) < 0.01;

    updatedInvoices.push({
      ...inv,
      paymentHistory: [...(inv.paymentHistory || []), newPayment],
      paymentType: isFullyPaid ? 'បង់ពេញថ្លៃ' : inv.paymentType,
      updatedAt: getCurrentCambodiaDate().toISOString()
    });

    remainingPayment -= paymentForThisInvoice;
  }

  return updatedInvoices;
};

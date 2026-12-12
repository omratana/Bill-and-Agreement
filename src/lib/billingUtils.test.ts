import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTotal,
  distributeBulkPayment,
  getInvoiceBalance,
  getInvoicePaidAmount,
  usdToKhr,
} from './billingUtils';
import { Invoice } from '../types/billing';

const makeInvoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: 'inv_1',
  invoiceNumber: 'INV-0001',
  date: '2026-05-01T10:00:00.000Z',
  patientId: 'P001',
  patientName: 'Test Patient',
  gender: 'Masculin',
  age: 30,
  guichet: 'G1',
  cashier: 'OM RATANA',
  paymentType: 'បណ្តាក់',
  items: [
    {
      id: 'item_1',
      service: 'Consultation',
      prestation: 'General',
      priceUsd: 25,
      quantity: 2,
      unit: 'unit',
    },
  ],
  amountReceivedUsd: 10,
  exchangeRate: 4000,
  ...overrides,
});

test('calculateTotal sums item prices multiplied by quantity', () => {
  const inv = makeInvoice();
  assert.equal(calculateTotal(inv), 50);
});

test('getInvoicePaidAmount and getInvoiceBalance account for initial and history payments', () => {
  const inv = makeInvoice({
    paymentHistory: [{ date: '2026-05-02T10:00:00.000Z', amount: 15, cashier: 'OM RATANA' }],
  });
  assert.equal(getInvoicePaidAmount(inv), 25);
  assert.equal(getInvoiceBalance(inv), 25);
});

test('usdToKhr rounds to nearest 100 KHR', () => {
  assert.equal(usdToKhr(12.5, 4000), 50000);
  assert.equal(usdToKhr(1.01, 4050), 4100);
});

test('distributeBulkPayment pays oldest invoices first and marks fully settled ones paid', () => {
  const older = makeInvoice({
    id: 'inv_old',
    invoiceNumber: 'INV-0001',
    date: '2026-04-01T10:00:00.000Z',
    amountReceivedUsd: 0,
    items: [{ id: '1', service: 'A', prestation: 'A', priceUsd: 20, quantity: 1, unit: 'u' }],
  });
  const newer = makeInvoice({
    id: 'inv_new',
    invoiceNumber: 'INV-0002',
    date: '2026-05-01T10:00:00.000Z',
    amountReceivedUsd: 0,
    items: [{ id: '2', service: 'B', prestation: 'B', priceUsd: 30, quantity: 1, unit: 'u' }],
  });

  const updated = distributeBulkPayment([newer, older], 35, 'OM RATANA', 'Bulk');
  assert.equal(updated.length, 2);
  assert.equal(updated[0].id, 'inv_old');
  assert.equal(updated[0].paymentType, 'បង់ពេញថ្លៃ');
  assert.equal(getInvoiceBalance(updated[0]), 0);
  assert.equal(updated[1].id, 'inv_new');
  assert.equal(updated[1].paymentType, 'បណ្តាក់');
  assert.equal(getInvoiceBalance(updated[1]), 15);
});

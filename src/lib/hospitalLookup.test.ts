import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHospitalLookupUrl,
  computeAgeFromDob,
  findPatientInHistory,
  normalizeGender,
  normalizePaymentTypeHint,
  parseHospitalApiPatient,
} from './hospitalLookup';
import { Invoice } from '../types/billing';

test('parseHospitalApiPatient normalizes nested hospital payload', () => {
  const raw = {
    status: 'ok',
    data: {
      card_no: 'MOHSPRH001234',
      full_name: 'សុខ ដារ៉ា',
      sex: 'F',
      age: '29',
      village: 'ភូមិ១',
      commune: 'សង្កាត់លេខ ៤',
      district: 'ក្រុងព្រះសីហនុ',
      province: 'ព្រះសីហនុ',
      insurance_type: 'NSSF',
      phone_number: '012345678',
    },
  };

  const parsed = parseHospitalApiPatient(raw);
  assert.ok(parsed);
  assert.equal(parsed.patientId, 'MOHSPRH001234');
  assert.equal(parsed.patientName, 'សុខ ដារ៉ា');
  assert.equal(parsed.gender, 'Féminin');
  assert.equal(parsed.age, 29);
  assert.equal(parsed.residence, 'ភូមិ១, សង្កាត់លេខ ៤, ក្រុងព្រះសីហនុ, ព្រះសីហនុ');
  assert.equal(parsed.paymentType, 'បសស');
  assert.equal(parsed.phone, '012345678');
});

test('computeAgeFromDob and normalizeGender handle edge cases', () => {
  const refDate = new Date('2026-12-11T00:00:00Z');
  assert.equal(computeAgeFromDob('1990-05-10', refDate), 36);
  assert.equal(computeAgeFromDob('1990-12-20', refDate), 35);
  assert.equal(normalizeGender('ប្រុស'), 'Masculin');
  assert.equal(normalizeGender('ស្រី'), 'Féminin');
  assert.equal(normalizePaymentTypeHint('HEF Equity Fund'), 'មូលនិធិ');
});

test('buildHospitalLookupUrl supports placeholder and query fallback', () => {
  assert.equal(
    buildHospitalLookupUrl('https://api.hospital.org/patients/{cardNo}', 'MOHSPRH 01'),
    'https://api.hospital.org/patients/MOHSPRH%2001'
  );
  assert.equal(
    buildHospitalLookupUrl('https://api.hospital.org/lookup', 'MOHSPRH01'),
    'https://api.hospital.org/lookup?cardNo=MOHSPRH01'
  );
});

test('findPatientInHistory finds latest active invoice matching card number', () => {
  const invoices: Invoice[] = [
    {
      id: '1',
      invoiceNumber: 'INV-1',
      date: '2026-01-01',
      patientId: 'MOHSPRH99',
      patientName: 'Old Name',
      gender: 'Masculin',
      age: 40,
      guichet: 'G1',
      cashier: 'C1',
      paymentType: 'បង់ពេញថ្លៃ',
      items: [],
      amountReceivedUsd: 10,
      exchangeRate: 4000,
    },
    {
      id: '2',
      invoiceNumber: 'INV-2',
      date: '2026-06-01',
      patientId: 'MOHSPRH99',
      patientName: 'Latest Name',
      gender: 'Masculin',
      age: 41,
      residence: 'Preah Sihanouk',
      guichet: 'G1',
      cashier: 'C1',
      paymentType: 'បសស',
      items: [],
      amountReceivedUsd: 10,
      exchangeRate: 4000,
    },
  ];
  const match = findPatientInHistory('mohsprh99', invoices);
  assert.ok(match);
  assert.equal(match.patientName, 'Latest Name');
  assert.equal(match.age, 41);
  assert.equal(match.source, 'history');
});

test('parseHospitalApiPatient handles Visit Reader contract and ok:false errors', () => {
  const vrPayload = {
    ok: true,
    patient: {
      patient_no: 'MOHSPRH000040009',
      name_kh: 'យាន មករា',
      name_en: 'YEAN MAKARA',
      gender: 'ប្រុស',
      age: '36',
      dob: '1990-01-15',
      phone: '011456987',
      id_card: '012345678',
      nssf_card: '9988776655',
      village: 'ភូមិ១',
      commune: 'សង្កាត់លេខ ៤',
      district: 'ក្រុងព្រះសីហនុ',
      province: 'ព្រះសីហនុ',
      address_detail: '',
      department: 'សង្គ្រោះបន្ទាន់',
      last_visit_date: '2026-12-12',
      payment_type: 'បសស',
    },
  };

  const parsed = parseHospitalApiPatient(vrPayload);
  assert.ok(parsed);
  assert.equal(parsed.patientId, 'MOHSPRH000040009');
  assert.equal(parsed.patientName, 'យាន មករា');
  assert.equal(parsed.gender, 'Masculin');
  assert.equal(parsed.age, 36);
  assert.equal(parsed.nssfCard, '9988776655');
  assert.equal(parsed.nationalId, '012345678');
  assert.equal(parsed.department, 'សង្គ្រោះបន្ទាន់');
  assert.equal(parsed.paymentType, 'បសស');
  assert.equal(parsed.village, 'ភូមិ១');
  assert.equal(parsed.province, 'ព្រះសីហនុ');

  assert.equal(parseHospitalApiPatient({ ok: false, error: 'រកមិនឃើញលេខប័ណ្ណ' }), null);
  assert.equal(
    buildHospitalLookupUrl('http://127.0.0.1:8000', 'MOHSPRH000040009'),
    'http://127.0.0.1:8000/api/patient/MOHSPRH000040009'
  );
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapAgreementToInvoicePatch,
  resolveAgreementPayableSummary,
  mapKhmerGenderToInvoice,
  parseKhmerAge,
} from './agreementToInvoice';
import { createEmptyAgreement } from '../utils/khmer';
import { ServiceConfig, PaymentRestriction } from '../types/settings';

const SAMPLE_SERVICES: ServiceConfig[] = [
  {
    id: 's_room',
    name: 'បន្ទប់ពិសេស',
    prestations: [{ id: 'p1', name: 'បន្ទប់ពិសេស ១នាក់', priceUsd: 40 }],
  },
  {
    id: 's_vip_nssf',
    name: 'បន្ទប់VIP (បន្ថែមពីបសស)',
    prestations: [],
  },
  {
    id: 's_scan',
    name: 'ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យុសាស្ត្រ/ស្កែន',
    prestations: [{ id: 'p2', name: 'CT-SCAN IN', priceUsd: 100 }],
  },
];

const SAMPLE_RESTRICTIONS: PaymentRestriction[] = [
  {
    id: 'r1',
    label: 'Full Pay',
    triggerNames: ['បន្ទប់ពិសេស'],
    disabledPaymentTypes: ['បសស', 'មូលនិធិ', 'លើកលែង'],
  },
];

test('maps Khmer genders and ages cleanly including Khmer digits', () => {
  assert.equal(mapKhmerGenderToInvoice('ប្រុស'), 'Masculin');
  assert.equal(mapKhmerGenderToInvoice('ស្រី'), 'Féminin');
  assert.equal(parseKhmerAge('36'), 36);
  assert.equal(parseKhmerAge('៣៦'), 36);
});

test('calculates payable USD and KHR from KHR additional fee and exchange rate', () => {
  const agr = {
    ...createEmptyAgreement(),
    coverageType: 'nssf' as const,
    currencyUnit: 'រៀល' as const,
    hospitalFee: '160000',
    nssfFee: '60000',
    additionalFee: '100000',
    autoCalculateBalance: true,
  };
  const summary = resolveAgreementPayableSummary(agr, 4000);
  assert.equal(summary.hasFee, true);
  assert.equal(summary.rawAdditional, 100000);
  assert.equal(summary.payableUsd, 25);
  assert.equal(summary.payableKhr, 100000);
});

test('calculates payable from hospitalFee minus nssfFee even with Khmer digits or USD', () => {
  const agr = {
    ...createEmptyAgreement(),
    coverageType: 'nssf' as const,
    currencyUnit: '$' as const,
    hospitalFee: '40',
    nssfFee: '15',
    additionalFee: '',
    autoCalculateBalance: true,
  };
  const summary = resolveAgreementPayableSummary(agr, 4000);
  assert.equal(summary.hasFee, true);
  assert.equal(summary.payableUsd, 25);
  assert.equal(summary.payableKhr, 100000);
});

test('fills invoice fields, chooses non-restricted NSSF VIP service, and sets calculated priceUsd', () => {
  const agr = {
    ...createEmptyAgreement(),
    id: 'agr-12345678',
    relationship: 'ខ្លួនឯង',
    patientName: 'យាន មករា',
    patientGender: 'ប្រុស',
    patientAge: '36',
    nssfCardNumber: 'NSSF-889900',
    patientPhone: '011456987',
    department: 'សង្គ្រោះបន្ទាន់',
    village: 'ភូមិ១',
    commune: 'សង្កាត់លេខ៤',
    district: 'ក្រុងព្រះសីហនុ',
    province: 'ព្រះសីហនុ',
    coverageType: 'nssf' as const,
    serviceName: 'បន្ទប់សម្រាកពិសេស',
    currencyUnit: 'រៀល' as const,
    hospitalFee: '160000',
    nssfFee: '60000',
    additionalFee: '100000',
    autoCalculateBalance: true,
  };

  const patched = mapAgreementToInvoicePatch(
    agr,
    {
      patientName: '',
      patientId: '',
      gender: 'Féminin',
      age: 0,
      paymentType: 'បង់ពេញថ្លៃ',
      exchangeRate: 4000,
      items: [{ id: 'row1', service: '', prestation: '', priceUsd: 0, quantity: 1, unit: '' }],
    },
    {
      paymentTypes: ['បង់ពេញថ្លៃ', 'បសស', 'មូលនិធិ'],
      services: SAMPLE_SERVICES,
      paymentRestrictions: SAMPLE_RESTRICTIONS,
    }
  );

  assert.equal(patched.patientName, 'យាន មករា');
  assert.equal(patched.patientId, 'NSSF-889900');
  assert.equal(patched.gender, 'Masculin');
  assert.equal(patched.age, 36);
  assert.equal(patched.residence, 'ភូមិ១, សង្កាត់លេខ៤, ក្រុងព្រះសីហនុ, ព្រះសីហនុ');
  assert.equal(patched.paymentType, 'បសស');
  assert.equal(patched.agreementId, 'agr-12345678');
  assert.equal(patched.agreementStatus, 'signed');
  assert.equal(patched.items?.[0].service, 'បន្ទប់VIP (បន្ថែមពីបសស)');
  assert.equal(patched.items?.[0].priceUsd, 25);
  assert.equal(patched.items?.[0].allowCustomPrice, true);
  assert.match(patched.notes || '', /ត្រូវបង់បន្ថែម: 100,000 រៀល \(\$25\.00\)/);

  // Re-applying should replace the [Agreement] line without duplicating it
  const rePatched = mapAgreementToInvoicePatch(
    { ...agr, hospitalFee: '200000', nssfFee: '60000', additionalFee: '140000' },
    patched,
    {
      paymentTypes: ['បង់ពេញថ្លៃ', 'បសស', 'មូលនិធិ'],
      services: SAMPLE_SERVICES,
      paymentRestrictions: SAMPLE_RESTRICTIONS,
    }
  );
  assert.equal(rePatched.items?.[0].priceUsd, 35);
  assert.equal((rePatched.notes || '').match(/\[Agreement\]/g)?.length, 1);
});

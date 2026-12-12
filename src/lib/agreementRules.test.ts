import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AGREEMENT_RULES, evaluateAgreementRequirement } from './agreementRules';

test('evaluateAgreementRequirement triggers for បសស and មូលនិធិ by default', () => {
  const nssf = evaluateAgreementRequirement({ paymentType: 'បសស', items: [] });
  assert.equal(nssf.shouldPrompt, true);
  assert.equal(nssf.reasonText, 'Payment type បសស: the payer may need to sign an agreement first.');

  const hef = evaluateAgreementRequirement({ paymentType: 'មូលនិធិ', items: [] });
  assert.equal(hef.shouldPrompt, true);
  assert.equal(hef.reasonText, 'Payment type មូលនិធិ: the payer may need to sign an agreement first.');

  const cash = evaluateAgreementRequirement({ paymentType: 'បង់ពេញថ្លៃ', items: [] });
  assert.equal(cash.shouldPrompt, false);
});

test('evaluateAgreementRequirement supports service-gated and signed/dismissed states', () => {
  const rules = {
    ...DEFAULT_AGREEMENT_RULES,
    triggerServices: ['បន្ទប់ពិសេស', 'CT-SCAN'],
    matchMode: 'payment_type_and_service' as const,
  };

  const withoutService = evaluateAgreementRequirement(
    { paymentType: 'បសស', items: [{ id: '1', service: 'Consultation', prestation: 'General', priceUsd: 5, quantity: 1, unit: '' }] },
    rules
  );
  assert.equal(withoutService.shouldPrompt, false);

  const withService = evaluateAgreementRequirement(
    {
      paymentType: 'បសស',
      items: [{ id: '1', service: 'បន្ទប់ពិសេស', prestation: 'VIP', priceUsd: 40, quantity: 1, unit: '' }],
      agreementStatus: 'signed',
      agreementId: 'agr_123',
    },
    rules
  );
  assert.equal(withService.shouldPrompt, true);
  assert.equal(withService.isSigned, true);
  assert.deepEqual(withService.matchedServices, ['VIP']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toKhmerDigits,
  fromKhmerDigits,
  computeAdditionalFee,
  formatFeeDisplay,
  resolveSmartAgeInput,
  calculateAgeFromDobInput,
} from './khmer';

test('converts between Latin and Khmer numerals', () => {
  assert.equal(toKhmerDigits('2026-05'), '២០២៦-០៥');
  assert.equal(fromKhmerDigits('១៩៩០'), '1990');
});

test('computes additional fee for NSSF and Equity Fund coverage', () => {
  assert.equal(computeAdditionalFee('120000', '80000', '0', 'nssf'), '40000');
  assert.equal(computeAdditionalFee('120000', '0', '150000', 'equity'), '0');
  assert.equal(computeAdditionalFee('', '50000', '0', 'nssf'), '');
});

test('formats currency displays cleanly in Riel and USD', () => {
  assert.equal(formatFeeDisplay('45000', 'រៀល'), '45,000 រៀល');
  assert.equal(formatFeeDisplay('25.5', '$'), '$ 25.5');
});

test('resolves smart 4-digit birth year vs direct age input', () => {
  const refDate = new Date(2026, 4, 1);
  const yearRes = resolveSmartAgeInput('១៩៩០', refDate);
  assert.equal(yearRes.convertedFromYear, true);
  assert.equal(yearRes.age, '36');

  const directRes = resolveSmartAgeInput('35', refDate);
  assert.equal(directRes.convertedFromYear, false);
  assert.equal(directRes.age, '35');
});

test('calculates age accurately from full DOB string', () => {
  const refDate = new Date(2026, 4, 1); // May 1, 2026
  const res = calculateAgeFromDobInput('15/06/1990', refDate);
  assert.ok(res);
  assert.equal(res.age, '35');
});

import { AgreementData } from '../types/agreement';
import { Invoice, InvoiceItem } from '../types/billing';
import { PaymentRestriction, ServiceConfig } from '../types/settings';
import { computeAdditionalFee, fromKhmerDigits, parseNumericFee } from '../utils/khmer';
import { usdToKhr } from './billingUtils';

export interface PayableSummary {
  hasFee: boolean;
  hospitalFeeNum: number | null;
  coveredFeeNum: number | null;
  rawAdditional: number;
  payableUsd: number;
  payableKhr: number;
}

export interface MapAgreementOptions {
  paymentTypes?: string[];
  services?: ServiceConfig[];
  paymentRestrictions?: PaymentRestriction[];
}

export function mapKhmerGenderToInvoice(gender?: string): Invoice['gender'] | undefined {
  const s = (gender || '').trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'ប្រុស' || s === 'm' || s === 'male' || s === 'masculin') {
    return 'Masculin';
  }
  if (s === 'ស្រី' || s === 'f' || s === 'female' || s === 'féminin' || s === 'feminin') {
    return 'Féminin';
  }
  return undefined;
}

export function parseKhmerAge(ageStr?: string): number | undefined {
  const normalized = fromKhmerDigits(ageStr || '').replace(/[^\d]/g, '');
  if (!normalized) return undefined;
  const parsed = parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 150) return undefined;
  return parsed;
}

export function formatAgreementResidence(
  agreement: Pick<AgreementData, 'village' | 'commune' | 'district' | 'province'>
): string {
  return [agreement.village, agreement.commune, agreement.district, agreement.province]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function resolveAgreementPayableSummary(
  agreement: Pick<
    AgreementData,
    | 'hospitalFee'
    | 'nssfFee'
    | 'equityFee'
    | 'additionalFee'
    | 'coverageType'
    | 'currencyUnit'
    | 'autoCalculateBalance'
  >,
  exchangeRate: number = 4000
): PayableSummary {
  const safeRate = exchangeRate > 0 ? exchangeRate : 4000;
  const hospitalFeeNum = parseNumericFee(agreement.hospitalFee || '');
  const covRaw =
    agreement.coverageType === 'equity' ? agreement.equityFee || '' : agreement.nssfFee || '';
  const coveredFeeNum = parseNumericFee(covRaw);
  const manualAdditionalNum = parseNumericFee(agreement.additionalFee || '');

  let rawAdditional: number | null = manualAdditionalNum;
  if (agreement.autoCalculateBalance && hospitalFeeNum !== null) {
    const computedStr = computeAdditionalFee(
      agreement.hospitalFee || '',
      agreement.nssfFee || '',
      agreement.equityFee || '',
      agreement.coverageType
    );
    const computedNum = parseNumericFee(computedStr);
    if (computedNum !== null) {
      rawAdditional = computedNum;
    }
  } else if (rawAdditional === null && hospitalFeeNum !== null) {
    const computedStr = computeAdditionalFee(
      agreement.hospitalFee || '',
      agreement.nssfFee || '',
      agreement.equityFee || '',
      agreement.coverageType
    );
    rawAdditional = parseNumericFee(computedStr);
  }

  if (rawAdditional === null) {
    return {
      hasFee: false,
      hospitalFeeNum,
      coveredFeeNum,
      rawAdditional: 0,
      payableUsd: 0,
      payableKhr: 0,
    };
  }

  const payableUsd =
    agreement.currencyUnit === '$'
      ? Math.round(rawAdditional * 100) / 100
      : Math.round((rawAdditional / safeRate) * 100) / 100;

  const payableKhr =
    agreement.currencyUnit === 'រៀល'
      ? Math.round(rawAdditional)
      : usdToKhr(payableUsd, safeRate);

  return {
    hasFee: true,
    hospitalFeeNum,
    coveredFeeNum,
    rawAdditional,
    payableUsd,
    payableKhr,
  };
}

export function resolvePaymentTypeForAgreement(
  coverageType: AgreementData['coverageType'],
  paymentTypes: string[] = []
): string | undefined {
  if (paymentTypes.length === 0) {
    return coverageType === 'equity' ? 'មូលនិធិ' : 'បសស';
  }
  if (coverageType === 'nssf') {
    return (
      paymentTypes.find((pt) => pt.trim() === 'បសស') ||
      paymentTypes.find((pt) => pt.includes('បសស') || pt.toLowerCase().includes('nssf'))
    );
  }
  return (
    paymentTypes.find((pt) => pt.trim() === 'មូលនិធិ') ||
    paymentTypes.find((pt) => pt.includes('មូលនិធិ') || pt.toLowerCase().includes('equity'))
  );
}

export function isServiceRestrictedForPaymentType(
  serviceName: string,
  prestationName: string,
  targetPaymentType: string | undefined,
  restrictions: PaymentRestriction[] = []
): boolean {
  if (!targetPaymentType) return false;
  return restrictions.some((r) => {
    if (!r.disabledPaymentTypes.includes(targetPaymentType)) return false;
    return (
      (serviceName !== '' && r.triggerNames.includes(serviceName)) ||
      (prestationName !== '' && r.triggerNames.includes(prestationName))
    );
  });
}

function normalizeKhmerSearch(text: string): string {
  return text.trim().toLowerCase().replace(/[\s().]+/g, '');
}

function matchBillingService(
  agreement: AgreementData,
  prevItems: InvoiceItem[],
  services: ServiceConfig[],
  targetPaymentType: string | undefined,
  restrictions: PaymentRestriction[]
): { service: string; prestation: string } {
  const svcText = (agreement.serviceName || '').trim();
  const deptText = (agreement.department || '').trim();
  const normSvc = normalizeKhmerSearch(svcText);
  const firstPrev = prevItems[0];

  if (svcText && services.length > 0) {
    // 1. Exact ServiceConfig name match (preferring unrestricted)
    const exactSvc = services.find((s) => normalizeKhmerSearch(s.name) === normSvc);
    if (
      exactSvc &&
      !isServiceRestrictedForPaymentType(exactSvc.name, '', targetPaymentType, restrictions)
    ) {
      const exactPres =
        exactSvc.prestations.find((p) => normalizeKhmerSearch(p.name) === normSvc)?.name ||
        (deptText ? `${svcText} (${deptText})` : exactSvc.prestations[0]?.name || svcText);
      return {
        service: exactSvc.name,
        prestation: exactSvc.prestations.length === 1 ? exactSvc.prestations[0].name : exactPres,
      };
    }

    // 2. Exact PrestationConfig name match inside a non-restricted ServiceConfig
    for (const s of services) {
      const matchedPres = s.prestations.find((p) => normalizeKhmerSearch(p.name) === normSvc);
      if (
        matchedPres &&
        !isServiceRestrictedForPaymentType(s.name, matchedPres.name, targetPaymentType, restrictions)
      ) {
        return { service: s.name, prestation: matchedPres.name };
      }
    }

    // 3. Semantic match for NSSF / Equity additional services (e.g. "បន្ទប់VIP (បន្ថែមពីបសស)" matching "បន្ទប់សម្រាកពិសេស")
    const isRoomRelated =
      svcText.includes('បន្ទប់') || svcText.toLowerCase().includes('vip');
    const isScanRelated =
      svcText.toLowerCase().includes('ct') ||
      svcText.toLowerCase().includes('scan') ||
      svcText.includes('អេកូ') ||
      svcText.includes('វិទ្យុ');

    const unrestrictedServices = services.filter(
      (s) => !isServiceRestrictedForPaymentType(s.name, '', targetPaymentType, restrictions)
    );

    if (isRoomRelated) {
      const nssfRoomService =
        unrestrictedServices.find(
          (s) =>
            (s.name.includes('បន្ទប់') || s.name.toLowerCase().includes('vip')) &&
            (s.name.includes('បសស') || s.name.includes('បន្ថែម') || s.name.includes('មូលនិធិ'))
        ) ||
        unrestrictedServices.find(
          (s) => s.name.includes('បន្ទប់') || s.name.toLowerCase().includes('vip')
        );
      if (nssfRoomService) {
        return {
          service: nssfRoomService.name,
          prestation: deptText ? `${svcText} - ${deptText}` : svcText,
        };
      }
    }

    if (isScanRelated) {
      const scanService = unrestrictedServices.find(
        (s) =>
          s.name.includes('អេកូ') ||
          s.name.includes('ស្កែន') ||
          s.name.toLowerCase().includes('scan')
      );
      if (scanService) {
        const matchedPres = scanService.prestations.find(
          (p) =>
            svcText.toLowerCase().includes('ct') &&
            p.name.toLowerCase().includes('ct') &&
            !isServiceRestrictedForPaymentType(
              scanService.name,
              p.name,
              targetPaymentType,
              restrictions
            )
        );
        return {
          service: scanService.name,
          prestation: matchedPres?.name || svcText,
        };
      }
    }
  }

  // 4. Preserve existing selected non-restricted service on the invoice if appropriate
  if (
    firstPrev?.service &&
    !isServiceRestrictedForPaymentType(
      firstPrev.service,
      firstPrev.prestation || '',
      targetPaymentType,
      restrictions
    )
  ) {
    return {
      service: firstPrev.service,
      prestation: svcText || firstPrev.prestation || deptText,
    };
  }

  // 5. Fallback directly to the Agreement's serviceName / department
  const fallbackService = svcText || deptText || firstPrev?.service || 'សេវាបន្ថែម (Agreement)';
  const fallbackPrestation =
    svcText && deptText && svcText !== deptText
      ? `${svcText} (${deptText})`
      : svcText || deptText || firstPrev?.prestation || '';

  return {
    service: fallbackService,
    prestation: fallbackPrestation,
  };
}

function upsertAgreementNote(
  existingNotes: string | undefined,
  agreement: AgreementData,
  summary: PayableSummary
): string {
  const cleanedExisting = (existingNotes || '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('[Agreement]'))
    .join('\n')
    .trim();

  const unitLabel = agreement.currencyUnit === '$' ? '$' : 'រៀល';
  const fmtAmt = (val: number) =>
    agreement.currencyUnit === '$' ? `$${val.toFixed(2)}` : `${val.toLocaleString('en-US')} ${unitLabel}`;

  const parts: string[] = [];
  if (summary.hospitalFeeNum !== null) {
    parts.push(`តម្លៃមន្ទីរពេទ្យ: ${fmtAmt(summary.hospitalFeeNum)}`);
  }
  if (summary.coveredFeeNum !== null) {
    const covLabel = agreement.coverageType === 'equity' ? 'មូលនិធិ' : 'ប.ស.ស';
    parts.push(`${covLabel}បង់: ${fmtAmt(summary.coveredFeeNum)}`);
  }
  if (summary.hasFee) {
    parts.push(`ត្រូវបង់បន្ថែម: ${fmtAmt(summary.rawAdditional)} ($${summary.payableUsd.toFixed(2)})`);
  }
  const phone = (agreement.patientPhone || agreement.payerPhone || '').trim();
  if (phone) {
    parts.push(`Tel: ${phone}`);
  }

  if (parts.length === 0) return cleanedExisting;
  const agreementLine = `[Agreement] ${parts.join(' | ')}`;
  return cleanedExisting ? `${cleanedExisting}\n${agreementLine}` : agreementLine;
}

export function mapAgreementToInvoicePatch(
  agreement: AgreementData,
  prevFormData: Partial<Invoice>,
  options: MapAgreementOptions = {}
): Partial<Invoice> {
  const exchangeRate =
    prevFormData.exchangeRate && prevFormData.exchangeRate > 0
      ? prevFormData.exchangeRate
      : 4000;

  const summary = resolveAgreementPayableSummary(agreement, exchangeRate);
  const targetPaymentType = resolvePaymentTypeForAgreement(
    agreement.coverageType,
    options.paymentTypes
  );

  const mappedGender = mapKhmerGenderToInvoice(
    agreement.patientGender || agreement.payerGender
  );
  const mappedAge = parseKhmerAge(agreement.patientAge || agreement.payerAge);
  const mappedResidence = formatAgreementResidence(agreement);

  const prevItems = Array.isArray(prevFormData.items) ? prevFormData.items : [];
  const matched = matchBillingService(
    agreement,
    prevItems,
    options.services || [],
    targetPaymentType || prevFormData.paymentType,
    options.paymentRestrictions || []
  );

  const hasContentForItem =
    Boolean(agreement.serviceName.trim() || agreement.department.trim()) || summary.hasFee;

  let nextItems = prevItems;
  if (hasContentForItem) {
    const existingAgreementItemIndex = prevItems.findIndex((it) =>
      it.id?.startsWith('agr_')
    );
    const targetIdx =
      existingAgreementItemIndex >= 0
        ? existingAgreementItemIndex
        : prevItems.length > 0
          ? 0
          : -1;

    const existingItem = targetIdx >= 0 ? prevItems[targetIdx] : undefined;
    const updatedItem: InvoiceItem = {
      id: existingItem?.id || `agr_${agreement.id.slice(0, 8)}`,
      service: matched.service,
      prestation: matched.prestation,
      priceUsd: summary.hasFee ? summary.payableUsd : existingItem?.priceUsd || 0,
      quantity: existingItem && existingItem.quantity > 0 ? existingItem.quantity : 1,
      unit: existingItem?.unit || '',
      allowCustomPrice: summary.hasFee ? true : existingItem?.allowCustomPrice,
    };

    if (targetIdx >= 0) {
      nextItems = prevItems.map((it, idx) => (idx === targetIdx ? updatedItem : it));
    } else {
      nextItems = [updatedItem];
    }
  }

  const nextPatientName =
    agreement.patientName.trim() || agreement.payerName.trim() || prevFormData.patientName || '';
  const nextPatientId =
    prevFormData.patientId ||
    agreement.nssfCardNumber.trim() ||
    agreement.payerIdNumber.trim() ||
    '';

  const nextPaymentType =
    targetPaymentType &&
    !isServiceRestrictedForPaymentType(
      matched.service,
      matched.prestation,
      targetPaymentType,
      options.paymentRestrictions
    )
      ? targetPaymentType
      : prevFormData.paymentType;

  return {
    ...prevFormData,
    agreementId: agreement.id,
    agreementStatus: 'signed',
    patientName: nextPatientName,
    patientId: nextPatientId,
    gender: mappedGender || prevFormData.gender,
    age: mappedAge !== undefined ? mappedAge : prevFormData.age,
    residence: mappedResidence || prevFormData.residence,
    paymentType: nextPaymentType,
    items: nextItems,
    notes: upsertAgreementNote(prevFormData.notes, agreement, summary),
  };
}

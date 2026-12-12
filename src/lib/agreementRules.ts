import { AgreementRulesConfig } from '../types/agreement';
import { InvoiceItem } from '../types/billing';

export interface AgreementEvaluation {
  shouldPrompt: boolean;
  isSigned: boolean;
  isDismissed: boolean;
  paymentType: string;
  matchedServices: string[];
  reasonText: string;
}

const AGREEMENT_RULES_KEY = 'agreement_condition_rules_v1';

export const DEFAULT_AGREEMENT_RULES: AgreementRulesConfig = {
  enabled: true,
  triggerPaymentTypes: ['បសស', 'មូលនិធិ'],
  triggerServices: [],
  matchMode: 'payment_type_or_service',
  externalAgreementUrl: 'https://aistudio.google.com/apps/87e5a965-ee0b-4bd0-a986-ff9e72e70e87?showPreview=true&showAssistant=true',
};

export function loadAgreementRules(): AgreementRulesConfig {
  try {
    const raw = localStorage.getItem(AGREEMENT_RULES_KEY);
    if (raw) {
      return { ...DEFAULT_AGREEMENT_RULES, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_AGREEMENT_RULES;
}

export function saveAgreementRules(rules: AgreementRulesConfig): void {
  try {
    localStorage.setItem(AGREEMENT_RULES_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage errors
  }
}

export function evaluateAgreementRequirement(
  input: {
    paymentType?: string;
    items?: InvoiceItem[];
    agreementStatus?: 'signed' | 'not_needed';
    agreementId?: string;
  },
  rules: AgreementRulesConfig = DEFAULT_AGREEMENT_RULES
): AgreementEvaluation {
  const paymentType = (input.paymentType || '').trim();
  const items = Array.isArray(input.items) ? input.items : [];
  const isSigned = input.agreementStatus === 'signed' || Boolean(input.agreementId);
  const isDismissed = input.agreementStatus === 'not_needed';

  if (!rules.enabled) {
    return {
      shouldPrompt: false,
      isSigned,
      isDismissed,
      paymentType,
      matchedServices: [],
      reasonText: '',
    };
  }

  const paymentTypeMatched = rules.triggerPaymentTypes.some(
    (pt) => pt.trim() !== '' && pt.trim() === paymentType
  );

  const matchedServicesSet = new Set<string>();
  if (rules.triggerServices.length > 0) {
    items.forEach((item) => {
      const svc = (item.service || '').trim();
      const pres = (item.prestation || '').trim();
      rules.triggerServices.forEach((trig) => {
        const t = trig.trim().toLowerCase();
        if (!t) return;
        if (svc.toLowerCase().includes(t) || pres.toLowerCase().includes(t)) {
          matchedServicesSet.add(pres || svc);
        }
      });
    });
  }
  const matchedServices = Array.from(matchedServicesSet);
  const serviceMatched = matchedServices.length > 0;

  let conditionMatched = false;
  if (rules.matchMode === 'payment_type_and_service' && rules.triggerServices.length > 0) {
    conditionMatched = paymentTypeMatched && serviceMatched;
  } else {
    conditionMatched = paymentTypeMatched || serviceMatched;
  }

  const reasonText = paymentTypeMatched
    ? `Payment type ${paymentType}: the payer may need to sign an agreement first.`
    : serviceMatched
      ? `Service ${matchedServices.join(', ')}: the payer may need to sign an agreement first.`
      : '';

  return {
    shouldPrompt: conditionMatched,
    isSigned,
    isDismissed,
    paymentType,
    matchedServices,
    reasonText,
  };
}

export const CAMBODIA_PROVINCE_PRESETS: Record<string, string[]> = {
  'ព្រះសីហនុ': ['ក្រុងព្រះសីហនុ', 'ស្រុកព្រៃនប់', 'ស្រុកស្ទឹងហាវ', 'ស្រុកកំពង់សិលា', 'ក្រុងកោះរ៉ុង'],
  'ភ្នំពេញ': ['ខណ្ឌចំការមន', 'ខណ្ឌដូនពេញ', 'ខណ្ឌ៧មករា', 'ខណ្ឌទួលគោក', 'ខណ្ឌដង្កោ', 'ខណ្ឌមានជ័យ', 'ខណ្ឌឬស្សីកែវ', 'ខណ្ឌសែនសុខ', 'ខណ្ឌពោធិ៍សែនជ័យ', 'ខណ្ឌជ្រោយចង្វារ', 'ខណ្ឌព្រែកព្នៅ', 'ខណ្ឌច្បារអំពៅ', 'ខណ្ឌបឹងកេងកង', 'ខណ្ឌកំបូល'],
  'កំពត': ['ក្រុងកំពត', 'ស្រុកអង្គរជ័យ', 'ស្រុកបន្ទាយមាស', 'ស្រុកឈូក', 'ស្រុកជុំគិរី', 'ស្រុកដងទង់', 'ស្រុកកំពង់ត្រាច', 'ស្រុកទឹកឈូ'],
  'កែប': ['ក្រុងកែប', 'ស្រុកដំណាក់ចង្អើរ'],
  'កោះកុង': ['ក្រុងខេមរភូមិន្ទ', 'ស្រុកបុទុមសាគរ', 'ស្រុកគិរីសាគរ', 'ស្រុកកោះកុង', 'ស្រុកស្រែអំបិល', 'ស្រុកថ្មបាំង', 'ស្រុកមណ្ឌលសីមា'],
  'កណ្តាល': ['ក្រុងតាខ្មៅ', 'ស្រុកកណ្តាលស្ទឹង', 'ស្រុកកៀនស្វាយ', 'ស្រុកខ្សាច់កណ្តាល', 'ស្រុកកោះធំ', 'ស្រុកលើកដែក', 'ស្រុកល្វាឯម', 'ស្រុកមុខកំពូល', 'ស្រុកអង្គស្នួល', 'ស្រុកពញាឮ', 'ស្រុកស្អាង'],
  'សៀមរាប': ['ក្រុងសៀមរាប', 'ស្រុកអង្គរជុំ', 'ស្រុកអង្គរធំ', 'ស្រុកបន្ទាយស្រី', 'ស្រុកប្រាសាទបាគង', 'ស្រុកពួក', 'ស្រុកសូទ្រនិគម'],
  'បាត់ដំបង': ['ក្រុងបាត់ដំបង', 'ស្រុកបាណន់', 'ស្រុកថ្មគោល', 'ស្រុកមោងឫស្សី', 'ស្រុកសង្កែ'],
  'កំពង់ស្ពឺ': ['ក្រុងច្បារមន', 'ស្រុកបសេដ្ឋ', 'ស្រុកគងពិសី', 'ស្រុកឱរ៉ាល់', 'ស្រុកភ្នំស្រួច', 'ស្រុកសំរោងទង', 'ស្រុកថ្ពង'],
  'កំពង់ចាម': ['ក្រុងកំពង់ចាម', 'ស្រុកបាធាយ', 'ស្រុកចំការលើ', 'ស្រុកជើងព្រៃ', 'ស្រុកកំពង់សៀម', 'ស្រុកកោះសូទិន', 'ស្រុកព្រៃឈរ', 'ស្រុកស្រីសន្ធរ'],
  'តាកែវ': ['ក្រុងដូនកែវ', 'ស្រុកអង្គរបូរី', 'ស្រុកបាទី', 'ស្រុកបូរីជលសារ', 'ស្រុកគិរីវង់', 'ស្រុកសំរោង', 'ស្រុកត្រាំកក់'],
  'ព្រៃវែង': ['ក្រុងព្រៃវែង', 'ស្រុកបាភ្នំ', 'ស្រុកកំចាយមារ', 'ស្រុកកំពង់ត្របែក', 'ស្រុកពាមរក៍'],
  'ស្វាយរៀង': ['ក្រុងស្វាយរៀង', 'ក្រុងបាវិត', 'ស្រុកចន្ទ្រា', 'ស្រុកកំពង់រោទិ៍', 'ស្រុកស្វាយជ្រំ'],
  'បន្ទាយមានជ័យ': ['ក្រុងសិរីសោភ័ណ', 'ក្រុងប៉ោយប៉ែត', 'ស្រុកមង្គលបូរី', 'ស្រុកព្រះនេត្រព្រះ'],
  'ពោធិ៍សាត់': ['ក្រុងពោធិ៍សាត់', 'ស្រុកបាកាន', 'ស្រុកក្រគរ', 'ស្រុកភ្នំក្រវាញ'],
  'កំពង់ធំ': ['ក្រុងស្ទឹងសែន', 'ស្រុកបារាយណ៍', 'ស្រុកកំពង់ស្វាយ', 'ស្រុកសន្ទុក'],
  'កំពង់ឆ្នាំង': ['ក្រុងកំពង់ឆ្នាំង', 'ស្រុកបរិបូណ៌', 'ស្រុកកំពង់ត្រឡាច', 'ស្រុករលាប្អៀរ'],
  'ក្រចេះ': ['ក្រុងក្រចេះ', 'ស្រុកឆ្លូង', 'ស្រុកស្នួល'],
  'ស្ទឹងត្រែង': ['ក្រុងស្ទឹងត្រែង', 'ស្រុកសៀមប៉ាង'],
  'រតនគិរី': ['ក្រុងបានលុង', 'ស្រុកបរកែវ'],
  'មណ្ឌលគិរី': ['ក្រុងសែនមនោរម្យ', 'ស្រុកកែវសីមា'],
  'ឧត្តរមានជ័យ': ['ក្រុងសំរោង', 'ស្រុកអន្លង់វែង'],
  'ព្រះវិហារ': ['ក្រុងព្រះវិហារ', 'ស្រុកជាំក្សាន្ត'],
  'ប៉ៃលិន': ['ក្រុងប៉ៃលិន', 'ស្រុកសាលាក្រៅ'],
  'ត្បូងឃ្មុំ': ['ក្រុងសួង', 'ស្រុកមេមត់', 'ស្រុកពញាក្រែក'],
};

export const SIHANOUKVILLE_COMMUNE_PRESETS: Record<string, string[]> = {
  'ក្រុងព្រះសីហនុ': ['សង្កាត់លេខ ១', 'សង្កាត់លេខ ២', 'សង្កាត់លេខ ៣', 'សង្កាត់លេខ ៤'],
  'ស្រុកព្រៃនប់': ['អណ្តូងថ្ម', 'បិតត្រាំង', 'បឹងតាព្រហ្ម', 'ជើងគោ', 'អូរជ្រៅ', 'អូរឧកញ៉ាហេង', 'ព្រៃនប់', 'រាម', 'សាមគ្គី', 'សំរុង', 'ទឹកថ្លា', 'ទឹកល្អក់', 'ទួលទទឹង', 'វាលរេញ'],
  'ស្រុកស្ទឹងហាវ': ['កំពង់សីលា', 'កំពេញ', 'អូរត្រេះ', 'ទំនប់រលក', 'កែវផុស'],
  'ស្រុកកំពង់សិលា': ['ចំការហ្លួង', 'កំពង់សីលា', 'អូរបាក់រទេះ', 'ស្ទឹងឆាយ'],
  'ក្រុងកោះរ៉ុង': ['សង្កាត់កោះរ៉ុង', 'សង្កាត់កោះរ៉ុងសន្លឹម'],
};

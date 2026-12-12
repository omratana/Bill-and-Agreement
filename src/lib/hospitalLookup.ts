import { HospitalApiConfig } from '../types/agreement';
import { Invoice } from '../types/billing';

export interface HospitalPatientData {
  patientId: string;
  patientName: string;
  nameEn?: string;
  gender: 'Masculin' | 'Féminin';
  age: number;
  dob?: string;
  residence: string;
  village?: string;
  commune?: string;
  district?: string;
  province?: string;
  addressDetail?: string;
  phone?: string;
  nationalId?: string;
  nssfCard?: string;
  paymentType?: string;
  rawPaymentType?: string;
  ward?: string;
  department?: string;
  lastVisitDate?: string;
  doctor?: string;
  source: 'api' | 'history';
}

export interface HospitalLookupResult {
  ok: boolean;
  patient?: HospitalPatientData;
  error?: string;
  notConfigured?: boolean;
}

const HOSPITAL_CONFIG_KEY = 'hospital_lookup_api_config_v1';

export const DEFAULT_HOSPITAL_API_CONFIG: HospitalApiConfig = {
  apiUrl: '',
  method: 'GET',
  authHeader: '',
  useProxy: true,
};

export function loadHospitalApiConfig(): HospitalApiConfig {
  try {
    const raw = localStorage.getItem(HOSPITAL_CONFIG_KEY);
    if (raw) {
      return { ...DEFAULT_HOSPITAL_API_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // ignore invalid localStorage JSON
  }
  return DEFAULT_HOSPITAL_API_CONFIG;
}

export function saveHospitalApiConfig(config: HospitalApiConfig): void {
  try {
    localStorage.setItem(HOSPITAL_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage failures
  }
}

function unwrapPatientPayload(raw: unknown): Record<string, any> | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.length > 0 ? unwrapPatientPayload(raw[0]) : null;
  }
  if (typeof raw !== 'object') return null;

  const obj = raw as Record<string, any>;
  if (obj.ok === false) return null;

  for (const key of ['data', 'patient', 'result', 'record', 'item', 'payload']) {
    if (obj[key] && typeof obj[key] === 'object') {
      const inner = unwrapPatientPayload(obj[key]);
      if (inner) return inner;
    }
  }
  return obj;
}

function pickString(obj: Record<string, any>, keys: string[]): string {
  for (const k of keys) {
    const val = obj[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export function normalizeGender(raw: unknown): 'Masculin' | 'Féminin' {
  const s = String(raw ?? '').trim().toLowerCase();
  if (['f', 'female', 'féminin', 'feminin', 'ស្រី', '2', 'w', 'woman'].includes(s)) {
    return 'Féminin';
  }
  return 'Masculin';
}

export function computeAgeFromDob(dobStr: string, now: Date = new Date()): number | undefined {
  if (!dobStr) return undefined;
  const parsed = new Date(dobStr);
  if (isNaN(parsed.getTime())) return undefined;
  let age = now.getFullYear() - parsed.getFullYear();
  const monthDiff = now.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < parsed.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : undefined;
}

export function normalizePaymentTypeHint(raw: string): string | undefined {
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s.includes('បសស') || s.includes('ប.ស.ស') || s.includes('nssf')) return 'បសស';
  if (s.includes('មូលនិធិ') || s.includes('hef') || s.includes('equity') || s.includes('poor')) return 'មូលនិធិ';
  if (s.includes('លើកលែង') || s.includes('exempt') || s.includes('free')) return 'លើកលែង';
  if (s.includes('បណ្តាក់') || s.includes('credit') || s.includes('debt')) return 'បណ្តាក់';
  if (s.includes('បង់ពេញ') || s.includes('cash') || s.includes('full')) return 'បង់ពេញថ្លៃ';
  return undefined;
}

export function parseHospitalApiPatient(raw: unknown, fallbackCardNo = ''): HospitalPatientData | null {
  const obj = unwrapPatientPayload(raw);
  if (!obj) return null;

  const patientId =
    pickString(obj, [
      'patient_no', 'patientNo', 'patientId', 'patient_id', 'cardNo', 'card_no',
      'hospitalCardNo', 'hospital_card_no', 'cardNumber', 'card_number', 'mrn', 'code', 'id',
    ]) || fallbackCardNo.trim();

  let patientName = pickString(obj, [
    'name_kh', 'khmerName', 'khmer_name', 'patientName', 'patient_name',
    'fullName', 'full_name', 'name', 'name_en', 'latinName', 'latin_name',
  ]);
  const nameEn = pickString(obj, ['name_en', 'latinName', 'latin_name']);

  if (!patientName) {
    const first = pickString(obj, ['firstName', 'first_name', 'given_name']);
    const last = pickString(obj, ['lastName', 'last_name', 'family_name']);
    patientName = [last, first].filter(Boolean).join(' ').trim();
  }

  if (!patientName && !patientId) return null;

  const dob = pickString(obj, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate', 'birth_date']);
  const rawAge = pickString(obj, ['age', 'patientAge', 'patient_age']);
  let age = rawAge ? parseInt(rawAge, 10) : NaN;
  if (isNaN(age)) {
    age = computeAgeFromDob(dob) ?? 0;
  }
  age = Math.max(0, Math.min(120, isNaN(age) ? 0 : age));

  const genderRaw = pickString(obj, ['gender', 'sex', 'patientGender', 'patient_gender']);
  const gender = normalizeGender(genderRaw);

  const village = pickString(obj, ['village', 'phum']);
  const commune = pickString(obj, ['commune', 'sangkat', 'khum']);
  const district = pickString(obj, ['district', 'srok', 'khan']);
  const province = pickString(obj, ['province', 'city', 'khet']);
  const addressDetail = pickString(obj, ['address_detail', 'addressDetail']);

  let residence = pickString(obj, ['residence', 'address', 'fullAddress', 'full_address', 'currentAddress', 'address_detail']);
  if (!residence) {
    const parts = [village, commune, district, province, addressDetail].filter(Boolean);
    residence = parts.join(', ');
  }

  const phone = pickString(obj, ['phone', 'phoneNumber', 'phone_number', 'tel', 'mobile']);
  const nationalId = pickString(obj, ['id_card', 'nationalId', 'national_id', 'nid', 'idCard']);
  const nssfCard = pickString(obj, ['nssf_card', 'nssfCard', 'nssf_number', 'nssfNumber']);
  const paymentRaw = pickString(obj, ['payment_type', 'paymentType', 'insuranceType', 'insurance_type', 'scheme', 'payerType']);
  const department = pickString(obj, ['department', 'ward', 'service']);
  const lastVisitDate = pickString(obj, ['last_visit_date', 'lastVisitDate']);
  const doctor = pickString(obj, ['doctor', 'physician', 'doctorName']);

  return {
    patientId,
    patientName,
    nameEn: nameEn || undefined,
    gender,
    age,
    dob: dob || undefined,
    residence,
    village: village || undefined,
    commune: commune || undefined,
    district: district || undefined,
    province: province || undefined,
    addressDetail: addressDetail || undefined,
    phone: phone || undefined,
    nationalId: nationalId || undefined,
    nssfCard: nssfCard || undefined,
    paymentType: normalizePaymentTypeHint(paymentRaw),
    rawPaymentType: paymentRaw || undefined,
    ward: department || undefined,
    department: department || undefined,
    lastVisitDate: lastVisitDate || undefined,
    doctor: doctor || undefined,
    source: 'api',
  };
}

export function buildHospitalLookupUrl(templateUrl: string, cardNo: string): string {
  const cleanCard = cardNo.trim();
  if (templateUrl.includes('{cardNo}')) {
    return templateUrl.replace(/\{cardNo\}/g, encodeURIComponent(cleanCard));
  }
  if (templateUrl.includes('{card_no}')) {
    return templateUrl.replace(/\{card_no\}/g, encodeURIComponent(cleanCard));
  }
  // Bare Visit Reader origin URL (e.g. http://127.0.0.1:8000 or http://127.0.0.1:8000/)
  if (/^https?:\/\/[^/]+\/?$/i.test(templateUrl.trim())) {
    return `${templateUrl.trim().replace(/\/+$/, '')}/api/patient/${encodeURIComponent(cleanCard)}`;
  }
  const sep = templateUrl.includes('?') ? '&' : '?';
  return `${templateUrl}${sep}cardNo=${encodeURIComponent(cleanCard)}`;
}

export function findPatientInHistory(cardNo: string, invoices: Invoice[]): HospitalPatientData | null {
  const clean = cardNo.trim().toLowerCase();
  if (!clean) return null;

  const matches = invoices
    .filter((inv) => !inv.isDeleted && !inv.pendingDeletion && (inv.patientId || '').trim().toLowerCase() === clean)
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  if (matches.length === 0) return null;
  const latest = matches[0];
  return {
    patientId: latest.patientId,
    patientName: latest.patientName || '',
    gender: normalizeGender(latest.gender || (latest as any).patientGender),
    age: typeof latest.age === 'number' ? latest.age : Number((latest as any).patientAge) || 0,
    residence: latest.residence || '',
    paymentType: latest.paymentType,
    doctor: latest.doctor,
    source: 'history',
  };
}

export async function lookupHospitalPatient(
  cardNo: string,
  config: HospitalApiConfig,
  fallbackInvoices: Invoice[] = []
): Promise<HospitalLookupResult> {
  const cleanCard = cardNo.trim();
  if (!cleanCard) {
    return { ok: false, error: 'Please enter a hospital card number.' };
  }

  const trimmedUrl = (config.apiUrl || '').trim();

  // Proxy mode: uses /api/hospital/lookup (or /api/hospital/patient/:no when pointing at Visit Reader)
  if (config.useProxy || !trimmedUrl) {
    try {
      const response = await fetch('/api/hospital/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardNo: cleanCard,
          apiUrl: trimmedUrl || undefined,
          method: config.method || 'GET',
          authHeader: config.authHeader || undefined,
        }),
      });

      const body = await response.json().catch(() => ({}));

      if (body?.ok === false && !body?.notConfigured && response.ok) {
        // Explicit Visit Reader NeedsReview message (e.g. multiple matches or card not found)
        const errorText = String(body?.error || '');
        if (!errorText.includes('រកឃើញអ្នកជំងឺ')) {
          const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
          if (fromHistory) return { ok: true, patient: fromHistory };
        }
        return {
          ok: false,
          error: errorText || 'Patient not found in hospital system.',
        };
      }

      if (response.ok && body?.patient) {
        const parsed = parseHospitalApiPatient(body.patient, cleanCard);
        if (parsed) return { ok: true, patient: parsed };
      }

      if (body?.notConfigured) {
        const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
        if (fromHistory) return { ok: true, patient: fromHistory };
        return {
          ok: false,
          notConfigured: true,
          error: 'Hospital network API URL is not configured yet.',
        };
      }

      if (!response.ok) {
        const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
        if (fromHistory) return { ok: true, patient: fromHistory };
        return {
          ok: false,
          error: body?.error || `Hospital lookup failed (${response.status}).`,
        };
      }

      const parsed = parseHospitalApiPatient(body, cleanCard);
      if (parsed) return { ok: true, patient: parsed };
      return { ok: false, error: body?.error || 'No patient record returned by hospital API.' };
    } catch (err: any) {
      const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
      if (fromHistory) return { ok: true, patient: fromHistory };
      return { ok: false, error: err?.message || 'Failed to reach hospital lookup service.' };
    }
  }

  // Direct browser fetch (useful for local hospital intranet / Visit Reader reachable from client PC)
  try {
    const headers: Record<string, string> = {};
    if (config.authHeader?.trim()) {
      headers['Authorization'] = config.authHeader.trim();
    }

    let res: Response;
    if (config.method === 'POST') {
      headers['Content-Type'] = 'application/json';
      res = await fetch(trimmedUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ cardNo: cleanCard, card_no: cleanCard, patientId: cleanCard, patient_no: cleanCard }),
      });
    } else {
      const targetUrl = buildHospitalLookupUrl(trimmedUrl, cleanCard);
      res = await fetch(targetUrl, { method: 'GET', headers });
    }

    if (!res.ok) {
      throw new Error(`Hospital API returned ${res.status}`);
    }
    const json = await res.json();
    if (json?.ok === false) {
      const errMsg = String(json.error || 'Patient not found.');
      if (!errMsg.includes('រកឃើញអ្នកជំងឺ')) {
        const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
        if (fromHistory) return { ok: true, patient: fromHistory };
      }
      return { ok: false, error: errMsg };
    }
    const parsed = parseHospitalApiPatient(json, cleanCard);
    if (!parsed) {
      return { ok: false, error: 'Patient record format not recognized from hospital API.' };
    }
    return { ok: true, patient: parsed };
  } catch (err: any) {
    const fromHistory = findPatientInHistory(cleanCard, fallbackInvoices);
    if (fromHistory) return { ok: true, patient: fromHistory };
    return { ok: false, error: err?.message || 'Unable to connect to hospital API.' };
  }
}

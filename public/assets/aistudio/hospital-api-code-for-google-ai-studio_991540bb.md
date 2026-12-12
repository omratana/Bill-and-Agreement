# Hospital patient lookup: code pack for Google AI Studio

## Prompt to paste first
I have two web apps (agreement app and billing app) for a hospital in Cambodia. A local Python service called Visit Reader logs in to the hospital web system and reads a patient's data, then exposes it as a small JSON API. Both apps call that API through their own Node/Express server. Please read the code below and (1) explain how the data flows, (2) keep the same API contract, (3) help me change or extend it. Do not change the response field names.

## Architecture
Browser (React) -> Node server `/api/hospital/patient/:no` -> Visit Reader `GET http://127.0.0.1:8000/api/patient/:no` -> hospital web system (read on screen with a browser automation tool).

## API contract
Request: `GET /api/patient/{card_no}` (card no. like MOHSPRH000040009). Optional HTTP Basic auth.

Success response:
```json
{"ok": true, "patient": {
  "patient_no": "", "name_kh": "", "name_en": "", "gender": "ប្រុស|ស្រី", "age": "36",
  "dob": "", "phone": "", "id_card": "", "nssf_card": "", "village": "", "commune": "",
  "district": "", "province": "", "address_detail": "", "department": "",
  "last_visit_date": "", "payment_type": ""}}
```
Not found: `{"ok": false, "error": "..."}`. Upstream failure: HTTP 502 with a short message.
`payment_type` equal to បសស means the NSSF payer; the billing app then offers "Make agreement".

## Important limits of Google AI Studio
AI Studio builds browser apps. It cannot run the Python/browser-automation reader and cannot reach `127.0.0.1` on my PC. So keep Visit Reader on my PC and give AI Studio only the API contract, the Node proxy and the React component. Credentials (APP_USER, APP_PASS) are NOT included on purpose; use environment variables.

## server.py (API endpoint)
```python
@app.get("/api/patient/{patient_no}")
async def api_patient(patient_no: str):
    """Used by the payment-agreement app: card number -> name, sex, age, phone, address, ward."""
    no = check_no(patient_no)
    try:
        return {"ok": True, "patient": await jobs.patient_profile(no)}
    except NeedsReview as e:
        return {"ok": False, "error": str(e)}
    except Exception as e:
        raise HTTPException(502, f"{type(e).__name__}: {e}"[:200])
```

## jobs.py patient_profile
```python
async def patient_profile(patient_no: str) -> dict:
    return await (mock.patient(patient_no) if config.MOCK else reader.lookup_patient(patient_no))
```

## scraper/reader.py _find_patient
```python
async def _find_patient(patient_no: str) -> dict:
    no = patient_no.strip().upper()
    queries = [no]
    if no.startswith("MOHSPRH"):
        queries.append(no.replace("MOHSPRH", "", 1))

    matches = []
    for q in queries:
        res = await browser.api_get(
            f"{API_BASE}/apps/patient/all?filter=true&search={browser.url_quote(q)}&page=1&itemsPerPage=20"
        )
        rows = res.get("data") or []
        exact = [r for r in rows if (r.get("public_id") or "").strip().upper() == no]
        if exact:
            return exact[0]
        if rows:
            matches = rows
            break

    if not matches:
        raise NeedsReview(f"រកមិនឃើញលេខប័ណ្ណ {no}")
    if len(matches) == 1:
        return matches[0]
    raise NeedsReview(f"រកឃើញអ្នកជំងឺ {len(matches)} នាក់ សូមវាយលេខប័ណ្ណឱ្យពេញលេញ (ឧ. MOHSPRH...)")
```

## scraper/reader.py lookup_patient
```python
async def lookup_patient(patient_no: str) -> dict:
    """Fast lookup for the agreement form: only 3 API calls (search, demographic, latest encounters)."""
    for _ in range(2):
        try:
            patient = await _find_patient(patient_no)
            uid = patient["id"]
            demo, enc_json = await asyncio.gather(
                browser.api_get(f"{API_BASE}/echart/patient/demographic/{uid}", optional=True),
                browser.api_get(f"{API_BASE}/apps/patient/encounter/{uid}?page=1&per_page=10", optional=True),
            )
            return build_patient_profile(patient, demo, _extract_encounters(enc_json))
        except SessionExpired:
            await browser.relogin()
    raise RuntimeError("Session expired")
```

## scraper/fields.py build_patient_profile
```python
def build_patient_profile(patient_summary: dict, demographic: dict, encounters: list) -> dict:
    """Small record for the payment-agreement form: name, sex, age, phone, address, current ward."""
    demo = (demographic or {}).get("data") or {}
    basic = demo.get("basic") or {}
    contact = demo.get("contact") or {}

    # newest encounter first (its embedded patient has the up-to-date age / sex)
    encs = sorted([e for e in encounters if isinstance(e, dict)], key=lambda e: e.get("date") or "", reverse=True)
    last = encs[0] if encs else {}
    ep = last.get("patient") or {}

    subs = sorted(last.get("sub_encounters") or [], key=lambda x: int(x.get("id") or 0))
    dept = ""
    if subs:
        dept = _txt(subs[-1].get("facility_kh")) or _txt(subs[-1].get("facility"))
    dept = dept or _txt(last.get("facility_kh")) or _txt(last.get("facility"))

    dob = basic.get("dob") or ep.get("dob") or patient_summary.get("dob") or ""
    insurances = demo.get("insurances") or patient_summary.get("insurances") or []
    return {
        "patient_no": _txt(patient_summary.get("public_id")),
        "name_kh": _txt(basic.get("name_kh") or ep.get("name_kh") or patient_summary.get("name_kh")),
        "name_en": _txt(basic.get("name_en") or ep.get("name_en") or patient_summary.get("name_en")),
        "gender": _gender_kh(ep.get("sex") or basic.get("gender") or patient_summary.get("gender")),
        "age": _age_years(ep.get("age"), dob),
        "dob": str(dob or ""),
        "phone": _txt(contact.get("phone") or ep.get("phone") or patient_summary.get("phone")),
        "id_card": _txt(basic.get("id_card") or ep.get("id_card") or patient_summary.get("id_card")),
        "nssf_card": _nssf_number(insurances),
        "village": _txt(contact.get("village")),
        "commune": _txt(contact.get("commune")),
        "district": _txt(contact.get("district")),
        "province": _txt(contact.get("province")),
        "address_detail": _txt(contact.get("address")),
        "department": dept,
        "last_visit_date": str(last.get("date") or ""),
        "payment_type": _txt((last.get("payment_type") or {})),
    }
```

## billing server.ts (proxy route)
```typescript
  // --- Hospital patient lookup (via Visit Reader, same service the agreement app uses) ---
  apiRouter.get('/hospital/patient/:no', async (req, res) => {
    const no = String(req.params.no || '').trim();
    if (!/^[A-Za-z0-9._\/\-]{1,30}$/.test(no)) {
      return res.status(422).json({ ok: false, error: 'Invalid patient card number' });
    }
    const base = (process.env.VISIT_READER_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
    const user = process.env.VISIT_READER_USER || 'admin';
    const pass = process.env.VISIT_READER_PASS || '';
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (pass) headers.Authorization = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
      const upstream = await axios.get(`${base}/api/patient/${encodeURIComponent(no)}`, {
        headers, timeout: 45000, validateStatus: () => true,
      });
      if (upstream.status >= 400) {
        return res.status(502).json({
          ok: false,
          error: upstream.status === 401
            ? 'Visit Reader needs a password (set VISIT_READER_PASS in .env)'
            : upstream.data?.detail || `Visit Reader HTTP ${upstream.status}`,
        });
      }
      return res.json(upstream.data);
    } catch {
      return res.status(503).json({ ok: false, error: 'Cannot reach Visit Reader. Start it first.' });
    }
  });
```

## React component: HospitalPatientLookup.tsx
```tsx
import React, { useState } from 'react';
import { Search, FileSignature, Loader2, CheckCircle2, X } from 'lucide-react';

export interface HospitalPatient {
  patient_no: string; name_kh: string; name_en: string; gender: string; age: string;
  phone: string; nssf_card: string; village: string; commune: string; district: string;
  province: string; department: string; payment_type: string;
}

interface Props {
  onFill: (p: HospitalPatient, isNssf: boolean) => void;
  patientId: string;
  isNssf: boolean;
  agreementId?: string;
  agreementFee?: number;
  agreementCurrency?: string;
  onClearAgreement: () => void;
}

const AGREEMENT_URL = (import.meta as any).env?.VITE_AGREEMENT_APP_URL || 'http://localhost:3001';
export const isNssfType = (t: string) => /បសស|ប\.ស\.ស|nssf/i.test(t || '');

export const HospitalPatientLookup: React.FC<Props> = ({
  onFill, patientId, isNssf, agreementId, agreementFee, agreementCurrency, onClearAgreement,
}) => {
  const [no, setNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [patient, setPatient] = useState<HospitalPatient | null>(null);
  const [skipAgreement, setSkipAgreement] = useState(false);

  const lookup = async () => {
    const q = no.trim();
    if (!q) return;
    setBusy(true); setError(''); setSkipAgreement(false);
    try {
      const res = await fetch(`/api/hospital/patient/${encodeURIComponent(q)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body?.ok === false || !body?.patient) {
        setError(body?.error || 'Patient not found');
        setPatient(null);
      } else {
        setPatient(body.patient);
        onFill(body.patient, isNssfType(body.patient.payment_type));
      }
    } catch { setError('Lookup failed'); }
    setBusy(false);
  };

  const makeAgreement = () => {
    const ret = encodeURIComponent(window.location.origin);
    window.open(`${AGREEMENT_URL}/?card=${encodeURIComponent(patient?.patient_no || patientId)}&returnTo=${ret}`, '_blank');
  };

  const showNssfBox = (patient ? isNssfType(patient.payment_type) : isNssf) && !agreementId && !skipAgreement;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input value={no} onChange={(e) => setNo(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lookup(); } }}
          placeholder="Hospital card no. (MOHSPRH...)" aria-label="Hospital card number"
          className="flex-1 px-4 py-2.5 bg-emerald-50/50 border border-emerald-100 rounded-xl text-sm outline-none focus:ring-4 focus:ring-emerald-100" />
        <button type="button" onClick={lookup} disabled={busy}
          className="px-4 py-2.5 bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Hospital lookup
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {showNssfBox && (
        <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 flex flex-wrap items-center gap-3">
          <span className="text-sm text-amber-900 flex-1">Payment type បសស: the payer may need to sign an agreement first.</span>
          <button type="button" onClick={makeAgreement}
            className="px-3 py-2 bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1">
            <FileSignature className="w-4 h-4" /> Make agreement
          </button>
          <button type="button" onClick={() => setSkipAgreement(true)}
            className="px-3 py-2 bg-white border border-amber-300 text-amber-900 rounded-lg text-xs font-bold">
            No agreement needed
          </button>
        </div>
      )}
      {agreementId && (
        <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="w-4 h-4" />
          <span className="flex-1">Linked agreement {agreementId}{agreementFee ? ` · additional fee ${agreementFee} ${agreementCurrency || ''}` : ''}</span>
          <button type="button" onClick={onClearAgreement} aria-label="Remove agreement link"><X className="w-4 h-4" /></button>
        </div>
      )}
    </div>
  );
};

```

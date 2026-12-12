import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  FileSignature,
  Settings2,
  CheckCircle2,
  Loader2,
  AlertCircle,
  X,
  Save,
} from 'lucide-react';
import { Invoice } from '../types/billing';
import { AgreementRecord, AgreementRulesConfig, HospitalApiConfig } from '../types/agreement';
import { PaymentRestriction, ServiceConfig } from '../types/settings';
import {
  HospitalPatientData,
  loadHospitalApiConfig,
  saveHospitalApiConfig,
  lookupHospitalPatient,
} from '../lib/hospitalLookup';
import {
  DEFAULT_AGREEMENT_RULES,
  evaluateAgreementRequirement,
  loadAgreementRules,
  saveAgreementRules,
} from '../lib/agreementRules';
import {
  mapAgreementToInvoicePatch,
  resolveAgreementPayableSummary,
} from '../lib/agreementToInvoice';
import { AgreementModal } from './AgreementModal';
import { cn } from '../lib/utils';

interface HospitalPatientLookupProps {
  formData: Partial<Invoice>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<Invoice>>>;
  invoices: Invoice[];
  paymentTypes: string[];
  services?: ServiceConfig[];
  paymentRestrictions?: PaymentRestriction[];
  cashierName: string;
  onPatientLoaded?: (patient: HospitalPatientData) => void;
}

export const HospitalPatientLookup: React.FC<HospitalPatientLookupProps> = ({
  formData,
  setFormData,
  invoices,
  paymentTypes,
  services = [],
  paymentRestrictions = [],
  cashierName,
  onPatientLoaded,
}) => {
  const [cardNo, setCardNo] = useState(formData.patientId || '');
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [apiConfig, setApiConfig] = useState<HospitalApiConfig>(() => loadHospitalApiConfig());
  const [rulesConfig, setRulesConfig] = useState<AgreementRulesConfig>(() => loadAgreementRules());
  const [showConfig, setShowConfig] = useState(false);
  const [isAgreementModalOpen, setIsAgreementModalOpen] = useState(false);
  const [loadedPatient, setLoadedPatient] = useState<HospitalPatientData | null>(null);
  const [lastSavedSummary, setLastSavedSummary] = useState<{
    name: string;
    hasFee: boolean;
    payableUsd: number;
    payableKhr: number;
  } | null>(null);

  // Keep server-side configured API URL synced if local config is empty
  useEffect(() => {
    fetch('/api/hospital/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((serverCfg) => {
        if (serverCfg && serverCfg.apiUrl && !apiConfig.apiUrl) {
          setApiConfig((prev) => ({
            ...prev,
            apiUrl: serverCfg.apiUrl,
            method: serverCfg.method || prev.method,
            useProxy: serverCfg.useProxy ?? prev.useProxy,
          }));
        }
      })
      .catch(() => {});
  }, []);

  // Sync card input if patientId was populated from elsewhere or form was reset
  useEffect(() => {
    if (formData.patientId && formData.patientId !== cardNo) {
      setCardNo(formData.patientId);
    } else if (!formData.patientId && !formData.patientName && !formData.agreementId) {
      setCardNo('');
    }
  }, [formData.patientId, formData.patientName, formData.agreementId]);

  useEffect(() => {
    if (!formData.agreementId && lastSavedSummary) {
      setLastSavedSummary(null);
    }
    if (!formData.patientId && !formData.patientName && loadedPatient) {
      setLoadedPatient(null);
    }
  }, [formData.agreementId, lastSavedSummary, formData.patientId, formData.patientName, loadedPatient]);

  const agreementEval = useMemo(
    () =>
      evaluateAgreementRequirement(
        {
          paymentType: formData.paymentType,
          items: formData.items,
          agreementStatus: formData.agreementStatus,
          agreementId: formData.agreementId,
        },
        rulesConfig
      ),
    [formData.paymentType, formData.items, formData.agreementStatus, formData.agreementId, rulesConfig]
  );

  // Reset dismissed state when switching payment type away from dismissed type
  useEffect(() => {
    if (!agreementEval.shouldPrompt && formData.agreementStatus === 'not_needed') {
      setFormData((prev) => ({ ...prev, agreementStatus: undefined }));
    }
  }, [agreementEval.shouldPrompt, formData.agreementStatus, setFormData]);

  const handleLookup = async () => {
    const queryCard = cardNo.trim();
    if (!queryCard) {
      setStatusMessage({ type: 'error', text: 'Please enter a hospital card number (e.g. MOHSPRH...).' });
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);
    const result = await lookupHospitalPatient(queryCard, apiConfig, invoices);
    setIsLoading(false);

    if (result.ok && result.patient) {
      const p = result.patient;
      setLoadedPatient(p);
      setFormData((prev) => ({
        ...prev,
        patientId: p.patientId || queryCard,
        patientName: p.patientName || prev.patientName,
        gender: p.gender || prev.gender,
        age: p.age !== undefined ? p.age : prev.age,
        residence: p.residence || prev.residence,
        doctor: p.doctor || prev.doctor,
        paymentType: p.paymentType && paymentTypes.includes(p.paymentType) ? p.paymentType : prev.paymentType,
      }));
      onPatientLoaded?.(p);
      setStatusMessage({
        type: 'success',
        text:
          p.source === 'api'
            ? `Loaded from Hospital API: ${p.patientName} (${p.patientId})`
            : `Loaded from Patient History: ${p.patientName} (${p.patientId})`,
      });
    } else if (result.notConfigured) {
      setStatusMessage({
        type: 'info',
        text: 'No Hospital API URL set yet and card not found in local history. Click the gear icon to connect your Hospital Network API.',
      });
      setShowConfig(true);
    } else {
      setStatusMessage({
        type: 'error',
        text: result.error || 'Patient not found.',
      });
    }
  };

  const handleSaveConfig = async () => {
    saveHospitalApiConfig(apiConfig);
    saveAgreementRules(rulesConfig);
    try {
      await fetch('/api/hospital/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiConfig),
      });
    } catch {
      // local config already persisted
    }
    setShowConfig(false);
    setStatusMessage({ type: 'success', text: 'Hospital API & Agreement rules saved.' });
  };

  const toggleRulePaymentType = (pt: string) => {
    setRulesConfig((prev) => {
      const exists = prev.triggerPaymentTypes.includes(pt);
      return {
        ...prev,
        triggerPaymentTypes: exists
          ? prev.triggerPaymentTypes.filter((t) => t !== pt)
          : [...prev.triggerPaymentTypes, pt],
      };
    });
  };

  return (
    <div className="mb-5 space-y-3">
      {/* Top Box: Hospital Patient Lookup */}
      <div>
        <div className="flex items-center justify-between mb-2 gap-2">
          <label
            htmlFor="hospital-card-lookup-input"
            className="text-[11px] font-extrabold text-[#065f46] uppercase tracking-wider block"
          >
            Hospital Patient Lookup
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsAgreementModalOpen(true)}
              className="text-[11px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 transition-colors"
              title="Open NSSF / Equity Additional Fee Agreement Form"
            >
              <FileSignature className="w-3.5 h-3.5" />
              Agreement Form
            </button>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="text-[11px] font-bold text-slate-500 hover:text-[#065f46] flex items-center gap-1 transition-colors"
              title="Configure Hospital Network API & Agreement Conditions"
            >
              <Settings2 className="w-3.5 h-3.5" />
              API & Agreement Rules
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="hospital-card-lookup-input"
            type="text"
            value={cardNo}
            onChange={(e) => setCardNo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleLookup();
              }
            }}
            placeholder="Hospital card no. (MOHSPRH...)"
            className="flex-1 px-4 py-2.5 bg-white border border-emerald-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:ring-4 focus:ring-emerald-50 focus:border-emerald-500 outline-none transition-all"
          />
          <button
            type="button"
            onClick={handleLookup}
            disabled={isLoading}
            className="px-5 py-2.5 bg-[#065f46] hover:bg-[#064e3b] text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            Hospital lookup
          </button>
        </div>

        {statusMessage && (
          <div
            className={cn(
              'mt-2 px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 border',
              statusMessage.type === 'success' && 'bg-emerald-50 border-emerald-200 text-emerald-800',
              statusMessage.type === 'error' && 'bg-red-50 border-red-200 text-red-700',
              statusMessage.type === 'info' && 'bg-sky-50 border-sky-200 text-sky-800'
            )}
          >
            <span className="flex items-center gap-1.5">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              {statusMessage.text}
            </span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Dismiss lookup status"
              className="p-0.5 hover:opacity-70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Inline External API & Agreement Rules Configuration Panel */}
      {showConfig && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
              External Hospital API & Agreement Conditions
            </span>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-7 space-y-1">
              <label className="text-[11px] font-bold text-slate-600">
                Visit Reader / Hospital API URL (e.g. http://127.0.0.1:8000 or .../{'{cardNo}'})
              </label>
              <input
                type="url"
                value={apiConfig.apiUrl}
                onChange={(e) => setApiConfig((p) => ({ ...p, apiUrl: e.target.value }))}
                placeholder="http://127.0.0.1:8000/api/patient/{cardNo}"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="text-[11px] font-bold text-slate-600">Method</label>
              <select
                value={apiConfig.method}
                onChange={(e) =>
                  setApiConfig((p) => ({ ...p, method: e.target.value as 'GET' | 'POST' }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
            </div>

            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-bold text-slate-600">Connection Mode</label>
              <select
                value={apiConfig.useProxy ? 'proxy' : 'direct'}
                onChange={(e) =>
                  setApiConfig((p) => ({ ...p, useProxy: e.target.value === 'proxy' }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none"
              >
                <option value="proxy">Server Proxy (Public/CORS)</option>
                <option value="direct">Browser Direct (Hospital LAN)</option>
              </select>
            </div>

            <div className="md:col-span-6 space-y-1">
              <label className="text-[11px] font-bold text-slate-600">
                Authorization Header (Optional, e.g. Bearer xxx)
              </label>
              <input
                type="password"
                value={apiConfig.authHeader}
                onChange={(e) => setApiConfig((p) => ({ ...p, authHeader: e.target.value }))}
                placeholder="Bearer ..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none"
              />
            </div>

            <div className="md:col-span-6 space-y-1">
              <label className="text-[11px] font-bold text-slate-600">
                Agreement App URL (Optional external link)
              </label>
              <input
                type="url"
                value={rulesConfig.externalAgreementUrl}
                onChange={(e) =>
                  setRulesConfig((p) => ({ ...p, externalAgreementUrl: e.target.value }))
                }
                placeholder={DEFAULT_AGREEMENT_RULES.externalAgreementUrl}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="text-[11px] font-bold text-slate-600">
              Payment Types Requiring Agreement Prompt:
            </div>
            <div className="flex flex-wrap gap-2">
              {paymentTypes.map((pt) => {
                const active = rulesConfig.triggerPaymentTypes.includes(pt);
                return (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => toggleRulePaymentType(pt)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-xs font-bold border transition-colors font-khmer',
                      active
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    )}
                  >
                    {pt}
                  </button>
                );
              })}
            </div>
            <div className="space-y-1 pt-1">
              <label className="text-[11px] font-bold text-slate-600">
                Extra Trigger Services / Conditions (comma-separated, optional)
              </label>
              <input
                type="text"
                value={rulesConfig.triggerServices.join(', ')}
                onChange={(e) =>
                  setRulesConfig((p) => ({
                    ...p,
                    triggerServices: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }))
                }
                placeholder="e.g. បន្ទប់ពិសេស, CT-SCAN (leave empty to prompt on selected payment types)"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-khmer outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleSaveConfig}
              className="px-4 py-2 bg-[#065f46] hover:bg-[#064e3b] text-white text-xs font-bold rounded-lg flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Save Settings
            </button>
          </div>
        </div>
      )}

      {/* Second Box: Agreement Condition Prompt Banner */}
      {agreementEval.shouldPrompt && !agreementEval.isSigned && !agreementEval.isDismissed && (
        <div className="bg-amber-50/75 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-medium text-amber-950 font-khmer">
            {agreementEval.reasonText}
            {agreementEval.matchedServices.length > 0 && (
              <span className="text-xs text-amber-800 ml-2">
                ({agreementEval.matchedServices.join(', ')})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsAgreementModalOpen(true)}
              className="px-4 py-2 bg-[#d97706] hover:bg-[#b45309] text-white text-xs sm:text-sm font-bold rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <FileSignature className="w-4 h-4" />
              Make agreement
            </button>
            <button
              type="button"
              onClick={() =>
                setFormData((prev) => ({ ...prev, agreementStatus: 'not_needed' }))
              }
              className="px-4 py-2 bg-white hover:bg-amber-50 border border-amber-300 text-slate-800 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap"
            >
              No agreement needed
            </button>
          </div>
        </div>
      )}

      {agreementEval.isSigned && (
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm font-bold text-emerald-800 flex items-center gap-2 font-khmer">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Agreement completed for {formData.paymentType || agreementEval.paymentType || 'this visit'}
              {lastSavedSummary?.name ? ` · ${lastSavedSummary.name}` : ''}
              {lastSavedSummary?.hasFee
                ? ` · Payable: $${lastSavedSummary.payableUsd.toFixed(2)} (${lastSavedSummary.payableKhr.toLocaleString('en-US')} ៛)`
                : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsAgreementModalOpen(true)}
            className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100/50 text-emerald-800 text-xs font-bold rounded-lg whitespace-nowrap"
          >
            View / Print Agreement
          </button>
        </div>
      )}

      {agreementEval.shouldPrompt && agreementEval.isDismissed && !agreementEval.isSigned && (
        <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-khmer">
            No agreement needed for {agreementEval.paymentType || 'this visit'}.
          </span>
          <button
            type="button"
            onClick={() => setIsAgreementModalOpen(true)}
            className="font-bold text-amber-700 hover:underline whitespace-nowrap"
          >
            Make agreement
          </button>
        </div>
      )}

      <AgreementModal
        isOpen={isAgreementModalOpen}
        onClose={() => setIsAgreementModalOpen(false)}
        formData={formData}
        cashierName={cashierName}
        externalAgreementUrl={rulesConfig.externalAgreementUrl}
        existingAgreementId={formData.agreementId}
        services={services}
        loadedPatient={loadedPatient}
        onAgreementSaved={(saved: AgreementRecord) => {
          const summary = resolveAgreementPayableSummary(saved, formData.exchangeRate || 4000);
          setLastSavedSummary({
            name: saved.patientName || saved.payerName || '',
            hasFee: summary.hasFee,
            payableUsd: summary.payableUsd,
            payableKhr: summary.payableKhr,
          });
          setFormData((prev) =>
            mapAgreementToInvoicePatch(saved, prev, {
              paymentTypes,
              services,
              paymentRestrictions,
            })
          );
          setStatusMessage({
            type: 'success',
            text: summary.hasFee
              ? `Agreement applied to invoice: ${saved.patientName || saved.payerName} — Payable $${summary.payableUsd.toFixed(2)} (${summary.payableKhr.toLocaleString('en-US')} ៛)`
              : `Agreement applied to invoice for ${saved.patientName || saved.payerName}`,
          });
        }}
      />
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderOpen,
  Printer,
  RefreshCw,
  Save,
  Settings,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  clearFirebaseSyncCache,
  deleteAgreementFromFirestore,
  saveAgreementToFirestore,
  saveUserSettingsToFirestore,
  subscribeToAgreements,
  subscribeToUserSettings,
} from '../lib/agreementFirebase';
import {
  AgreementData,
  CONFIGURABLE_FORM_FIELDS,
  DEFAULT_REQUIRED_FIELDS,
  DEPARTMENT_OPTIONS,
  FormFieldConfig,
  RequiredFieldKey,
  SERVICE_OPTIONS,
} from '../types/agreement';
import { Invoice } from '../types/billing';
import { ServiceConfig } from '../types/settings';
import { HospitalPatientData } from '../lib/hospitalLookup';
import { createEmptyAgreement, getCurrentStamp } from '../utils/khmer';
import { AdminListsModal } from './AdminListsModal';
import { AgreementDocument } from './AgreementDocument';
import { AgreementForm } from './AgreementForm';
import { AgreementsHistoryView, type SyncStatus } from './AgreementsHistoryView';

interface AgreementModalProps {
  isOpen: boolean;
  onClose: () => void;
  formData: Partial<Invoice>;
  cashierName: string;
  externalAgreementUrl: string;
  onAgreementSaved: (record: AgreementData) => void;
  existingAgreementId?: string;
  services?: ServiceConfig[];
  loadedPatient?: HospitalPatientData | null;
}

const STORAGE_KEY = 'sihanouk_hospital_agreements_v1';
const DEPT_OPTIONS_KEY = 'sihanouk_hospital_departments_v1';
const SERVICE_OPTIONS_KEY = 'sihanouk_hospital_services_v1';
const REQUIRED_FIELDS_KEY = 'sihanouk_hospital_required_fields_v1';
const AUTO_SYNC_KEY = 'sihanouk_hospital_autosync_v1';

function loadAutoSyncPreference(): boolean {
  try {
    return localStorage.getItem(AUTO_SYNC_KEY) !== 'false';
  } catch {
    return true;
  }
}

function getAgreementSyncSignature(rec: AgreementData): string {
  return JSON.stringify({
    payerName: rec.payerName,
    payerGender: rec.payerGender,
    payerAge: rec.payerAge,
    payerIdNumber: rec.payerIdNumber,
    payerPhone: rec.payerPhone,
    village: rec.village,
    commune: rec.commune,
    district: rec.district,
    province: rec.province,
    relationship: rec.relationship,
    patientName: rec.patientName,
    patientGender: rec.patientGender,
    patientAge: rec.patientAge,
    nssfCardNumber: rec.nssfCardNumber,
    patientPhone: rec.patientPhone,
    department: rec.department,
    coverageType: rec.coverageType,
    serviceName: rec.serviceName,
    currencyUnit: rec.currencyUnit,
    hospitalFee: rec.hospitalFee,
    nssfFee: rec.nssfFee,
    equityFee: rec.equityFee,
    additionalFee: rec.additionalFee,
    autoCalculateBalance: rec.autoCalculateBalance,
    agreementTime: rec.agreementTime,
    agreementDay: rec.agreementDay,
    agreementMonth: rec.agreementMonth,
    agreementYear: rec.agreementYear,
    printSignerNameUnderThumbprint: rec.printSignerNameUnderThumbprint,
  });
}

function hasMeaningfulAgreementContent(
  rec: AgreementData,
  savedList: AgreementData[],
  remoteIds: Set<string>
): boolean {
  if (remoteIds.has(rec.id) || savedList.some((r) => r.id === rec.id)) {
    return true;
  }
  return [
    rec.payerName,
    rec.payerIdNumber,
    rec.payerPhone,
    rec.patientName,
    rec.nssfCardNumber,
    rec.patientPhone,
    rec.department,
    rec.serviceName,
    rec.hospitalFee,
    rec.nssfFee,
    rec.equityFee,
    rec.additionalFee,
    rec.village,
    rec.commune,
    rec.district,
  ].some((val) => typeof val === 'string' && val.trim() !== '');
}

function loadStoredRecords(): AgreementData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadStoredList(key: string, fallback: readonly string[]): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
    return [...fallback];
  } catch {
    return [...fallback];
  }
}

function loadStoredRequiredFields(): RequiredFieldKey[] {
  try {
    const raw = localStorage.getItem(REQUIRED_FIELDS_KEY);
    if (!raw) return [...DEFAULT_REQUIRED_FIELDS];
    const parsed = JSON.parse(raw);
    const validKeys = new Set<string>(CONFIGURABLE_FORM_FIELDS.map((f) => f.key));
    if (Array.isArray(parsed)) {
      return parsed.filter((k): k is RequiredFieldKey => typeof k === 'string' && validKeys.has(k));
    }
    return [...DEFAULT_REQUIRED_FIELDS];
  } catch {
    return [...DEFAULT_REQUIRED_FIELDS];
  }
}

function toKhmerGender(g?: string): string {
  const s = (g || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'f' || s.includes('female') || s.includes('ស្រី')) return 'ស្រី';
  if (s === 'm' || s.includes('male') || s.includes('ប្រុស')) return 'ប្រុស';
  return '';
}

function createAgreementFromBilling(
  formData: Partial<Invoice>,
  loadedPatient?: HospitalPatientData | null
): AgreementData {
  const base = createEmptyAgreement();
  const validItems = (formData.items || []).filter((i) => i.service || i.prestation);
  const serviceSummary = validItems
    .map((i) => i.prestation || i.service)
    .filter(Boolean)
    .join(', ');
  const totalUsd = validItems.reduce(
    (sum, item) => sum + (Number(item.priceUsd) || 0) * (Number(item.quantity) || 1),
    0
  );
  const pt = (formData.paymentType || '').toLowerCase();
  const isEquity = pt.includes('មូលនិធិ') || pt.includes('equity');
  const hasPatientIdentity = Boolean((formData.patientName || '').trim() || (formData.patientId || '').trim());
  const firstSvc = (validItems[0]?.service || '').trim();
  const matchedDepartment =
    loadedPatient?.department ||
    DEPARTMENT_OPTIONS.find((d) => firstSvc.includes(d)) ||
    '';

  return {
    ...base,
    patientName: formData.patientName || loadedPatient?.patientName || '',
    patientGender: hasPatientIdentity
      ? toKhmerGender(formData.gender || loadedPatient?.gender)
      : '',
    patientDob: loadedPatient?.dob || '',
    patientAge:
      formData.age !== undefined && formData.age !== null && String(formData.age) !== '0'
        ? String(formData.age)
        : loadedPatient?.age
          ? String(loadedPatient.age)
          : '',
    nssfCardNumber: loadedPatient?.nssfCard || formData.patientId || '',
    payerIdNumber: loadedPatient?.nationalId || '',
    patientPhone: loadedPatient?.phone || '',
    village: loadedPatient?.village || '',
    commune: loadedPatient?.commune || '',
    district: loadedPatient?.district || '',
    province: loadedPatient?.province || base.province,
    department: matchedDepartment,
    coverageType: isEquity ? 'equity' : 'nssf',
    serviceName: serviceSummary,
    currencyUnit: totalUsd > 0 ? '$' : 'រៀល',
    hospitalFee: totalUsd > 0 ? String(Number(totalUsd.toFixed(2))) : '',
    additionalFee: totalUsd > 0 ? String(Number(totalUsd.toFixed(2))) : '',
  };
}

export const AgreementModal: React.FC<AgreementModalProps> = ({
  isOpen,
  onClose,
  formData,
  cashierName,
  externalAgreementUrl,
  onAgreementSaved,
  existingAgreementId,
  services = [],
  loadedPatient = null,
}) => {
  const [agreement, setAgreement] = useState<AgreementData>(() =>
    createAgreementFromBilling(formData, loadedPatient)
  );
  const [savedRecords, setSavedRecords] = useState<AgreementData[]>(() => loadStoredRecords());
  const [departmentOptions, setDepartmentOptions] = useState<string[]>(() =>
    loadStoredList(DEPT_OPTIONS_KEY, DEPARTMENT_OPTIONS)
  );
  const [serviceOptions, setServiceOptions] = useState<string[]>(() =>
    loadStoredList(SERVICE_OPTIONS_KEY, SERVICE_OPTIONS)
  );
  const [requiredFields, setRequiredFields] = useState<RequiredFieldKey[]>(() =>
    loadStoredRequiredFields()
  );
  const [attemptedValidation, setAttemptedValidation] = useState<boolean>(false);
  const [selfSyncEnabled, setSelfSyncEnabled] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<'form' | 'history'>('form');
  const [printPreviewOpen, setPrintPreviewOpen] = useState<boolean>(false);
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(false);
  const [adminAuthenticated, setAdminAuthenticated] = useState<boolean>(false);
  const [highlightedFields, setHighlightedFields] = useState<Set<string>>(new Set());
  const [focusFieldRequest, setFocusFieldRequest] = useState<{
    fieldId: string;
    nonce: number;
  } | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [firebaseBusy, setFirebaseBusy] = useState<boolean>(false);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => loadAutoSyncPreference());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const isLoadedRecordRef = useRef<boolean>(false);
  const editedInSessionRef = useRef<boolean>(false);
  const remoteRecordIdsRef = useRef<Set<string>>(new Set());
  const migratedUidRef = useRef<string | null>(null);
  const agreementRef = useRef<AgreementData>(agreement);
  agreementRef.current = agreement;
  const savedRecordsRef = useRef<AgreementData[]>(savedRecords);
  savedRecordsRef.current = savedRecords;
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const autoSyncEnabledRef = useRef<boolean>(autoSyncEnabled);
  autoSyncEnabledRef.current = autoSyncEnabled;
  const lastSyncedSignatureRef = useRef<{ id: string; sig: string }>({
    id: agreement.id,
    sig: getAgreementSyncSignature(agreement),
  });
  const autoSyncTimerRef = useRef<number | null>(null);
  const activeSyncCountRef = useRef<number>(0);

  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [autoScale, setAutoScale] = useState<number>(0.85);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);

  // Persist records and customizable lists to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedRecords));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(DEPT_OPTIONS_KEY, JSON.stringify(departmentOptions));
    } catch {
      // Ignore
    }
  }, [departmentOptions]);

  useEffect(() => {
    try {
      localStorage.setItem(SERVICE_OPTIONS_KEY, JSON.stringify(serviceOptions));
    } catch {
      // Ignore
    }
  }, [serviceOptions]);

  useEffect(() => {
    try {
      localStorage.setItem(REQUIRED_FIELDS_KEY, JSON.stringify(requiredFields));
    } catch {
      // Ignore
    }
  }, [requiredFields]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_SYNC_KEY, String(autoSyncEnabled));
    } catch {
      // Ignore
    }
  }, [autoSyncEnabled]);

  // Listen to Firebase Auth state
  useEffect(() => {
    if (!isOpen) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        remoteRecordIdsRef.current.clear();
        clearFirebaseSyncCache();
        migratedUidRef.current = null;
        setSyncStatus('idle');
      }
    });
    return () => unsub();
  }, [isOpen]);

  // Real-time Firestore synchronization for agreements and userSettings
  useEffect(() => {
    if (!isOpen || !authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    setSyncStatus('syncing');
    setFirebaseError(null);

    const unsubAgreements = subscribeToAgreements(
      uid,
      (remoteItems) => {
        const remoteIds = new Set(remoteItems.map((r) => r.id));
        remoteRecordIdsRef.current = remoteIds;

        if (migratedUidRef.current !== uid) {
          migratedUidRef.current = uid;
          const localOnly = loadStoredRecords().filter((r) => !remoteIds.has(r.id));
          if (localOnly.length > 0 && autoSyncEnabledRef.current) {
            void Promise.all(
              localOnly.map((rec) =>
                saveAgreementToFirestore(uid, { ...rec, ownerId: uid }, false).then(() => {
                  remoteRecordIdsRef.current.add(rec.id);
                })
              )
            ).catch((err) => {
              setSyncStatus('error');
              setFirebaseError(err instanceof Error ? err.message : String(err));
            });
          }
          setSavedRecords(() => {
            const byId = new Map<string, AgreementData>();
            remoteItems.forEach((r) => byId.set(r.id, r));
            localOnly.forEach((r) => byId.set(r.id, r));
            return Array.from(byId.values()).sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            );
          });
        } else {
          setSavedRecords((prevLocal) => {
            const byId = new Map<string, AgreementData>();
            remoteItems.forEach((r) => byId.set(r.id, r));
            prevLocal.forEach((r) => {
              if (!byId.has(r.id)) {
                byId.set(r.id, r);
              }
            });
            return Array.from(byId.values()).sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            );
          });
        }

        setLastSyncedAt(new Date());
        if (activeSyncCountRef.current === 0) {
          setSyncStatus('synced');
        }
      },
      (err) => {
        setSyncStatus('error');
        setFirebaseError(err.message);
      }
    );

    const unsubSettings = subscribeToUserSettings(
      uid,
      (remoteSettings) => {
        if (remoteSettings) {
          if (remoteSettings.departmentOptions.length > 0) {
            setDepartmentOptions(remoteSettings.departmentOptions);
          }
          if (remoteSettings.serviceOptions.length > 0) {
            setServiceOptions(remoteSettings.serviceOptions);
          }
          setRequiredFields(remoteSettings.requiredFields);
        } else {
          void saveUserSettingsToFirestore(uid, {
            departmentOptions: loadStoredList(DEPT_OPTIONS_KEY, DEPARTMENT_OPTIONS),
            serviceOptions: loadStoredList(SERVICE_OPTIONS_KEY, SERVICE_OPTIONS),
            requiredFields: loadStoredRequiredFields(),
          }).catch((err) => {
            setFirebaseError(err instanceof Error ? err.message : String(err));
          });
        }
      },
      (err) => {
        setFirebaseError(err.message);
      }
    );

    return () => {
      unsubAgreements();
      unsubSettings();
    };
  }, [isOpen, authReady, firebaseUser]);

  // Seed or restore agreement when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setActiveView('form');
    setPrintPreviewOpen(false);
    setAttemptedValidation(false);
    setSaveToast(null);
    setHighlightedFields(new Set());
    editedInSessionRef.current = false;

    if (existingAgreementId) {
      const existing = savedRecordsRef.current.find((r) => r.id === existingAgreementId);
      if (existing) {
        isLoadedRecordRef.current = true;
        lastSyncedSignatureRef.current = {
          id: existing.id,
          sig: getAgreementSyncSignature(existing),
        };
        setAgreement(existing);
        setSelfSyncEnabled(existing.relationship === 'ខ្លួនឯង');
        return;
      }
    }

    isLoadedRecordRef.current = false;
    const fresh = createAgreementFromBilling(formData, loadedPatient);
    lastSyncedSignatureRef.current = {
      id: fresh.id,
      sig: getAgreementSyncSignature(fresh),
    };
    setAgreement(fresh);
    setSelfSyncEnabled(false);
  }, [isOpen, existingAgreementId]);

  // Scope A4 landscape printing to when the Agreement modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('printing-agreement');
    } else {
      document.body.classList.remove('printing-agreement');
    }
    return () => {
      document.body.classList.remove('printing-agreement');
    };
  }, [isOpen]);

  const isEditingSavedRecord = useMemo(
    () => savedRecords.some((r) => r.id === agreement.id),
    [savedRecords, agreement.id]
  );

  const requiredFieldSet = useMemo(() => new Set<string>(requiredFields), [requiredFields]);

  const missingRequiredConfigs = useMemo<FormFieldConfig[]>(() => {
    if (requiredFields.length === 0) return [];
    const reqSet = new Set<RequiredFieldKey>(requiredFields);
    return CONFIGURABLE_FORM_FIELDS.filter((field) => {
      if (!reqSet.has(field.key)) return false;
      const val = agreement[field.key];
      return typeof val !== 'string' || val.trim() === '';
    });
  }, [agreement, requiredFields]);

  const errorFieldSet = useMemo<Set<string>>(() => {
    if (!attemptedValidation) return new Set();
    return new Set(missingRequiredConfigs.map((f) => f.key));
  }, [attemptedValidation, missingRequiredConfigs]);

  // Measure Print Preview pane size to keep A4 Landscape (297mm x 210mm) neatly fitted on screen
  useEffect(() => {
    if (!printPreviewOpen) return;
    const el = previewContainerRef.current;
    if (!el) return;
    const updateScale = () => {
      const availableWidth = el.clientWidth - 48;
      const availableHeight = el.clientHeight - 48;
      const a4LandscapeWidthPx = 1122.5;
      const a4LandscapeHeightPx = 793.7;
      const scaleW = availableWidth / a4LandscapeWidthPx;
      const scaleH = availableHeight / a4LandscapeHeightPx;
      const fitted = Math.min(1.05, Math.max(0.4, Math.min(scaleW, scaleH)));
      setAutoScale(Number(fitted.toFixed(3)));
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [printPreviewOpen]);

  const effectiveScale = manualZoom ?? autoScale;

  const triggerHighlight = useCallback((fields: string[]) => {
    if (highlightTimeoutRef.current) {
      window.clearTimeout(highlightTimeoutRef.current);
    }
    setHighlightedFields(new Set(fields));
    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedFields(new Set());
    }, 3800);
  }, []);

  const handleToggleSelfSync = useCallback(
    (enabled: boolean) => {
      setSelfSyncEnabled(enabled);
      if (!enabled) return;

      const changed: string[] = ['relationship'];
      setAgreement((prev) => {
        const hasPatient = Boolean(
          prev.patientName || prev.patientGender || prev.patientAge || prev.patientPhone
        );
        const hasPayer = Boolean(
          prev.payerName || prev.payerGender || prev.payerAge || prev.payerPhone
        );

        const next: AgreementData = {
          ...prev,
          relationship: 'ខ្លួនឯង',
          updatedAt: new Date().toISOString(),
        };

        if (hasPatient && !hasPayer) {
          next.payerName = prev.patientName;
          next.payerGender = prev.patientGender;
          next.payerDob = prev.patientDob;
          next.payerAge = prev.patientAge;
          next.payerPhone = prev.patientPhone;
          changed.push('payerName', 'payerGender', 'payerAge', 'payerPhone');
        } else if (hasPayer && !hasPatient) {
          next.patientName = prev.payerName;
          next.patientGender = prev.payerGender;
          next.patientDob = prev.payerDob;
          next.patientAge = prev.payerAge;
          next.patientPhone = prev.payerPhone;
          changed.push('patientName', 'patientGender', 'patientAge', 'patientPhone');
        } else if (hasPatient && hasPayer) {
          next.payerName = prev.payerName || prev.patientName;
          next.payerGender = prev.payerGender || prev.patientGender;
          next.payerDob = prev.payerDob || prev.patientDob;
          next.payerAge = prev.payerAge || prev.patientAge;
          next.payerPhone = prev.payerPhone || prev.patientPhone;

          next.patientName = prev.patientName || prev.payerName;
          next.patientGender = prev.patientGender || prev.payerGender;
          next.patientDob = prev.patientDob || prev.payerDob;
          next.patientAge = prev.patientAge || prev.payerAge;
          next.patientPhone = prev.patientPhone || prev.payerPhone;
        }

        return next;
      });

      triggerHighlight(changed);
    },
    [triggerHighlight]
  );

  const handleCopyPatientToPayer = useCallback(() => {
    setSelfSyncEnabled(true);
    setAgreement((prev) => ({
      ...prev,
      relationship: 'ខ្លួនឯង',
      payerName: prev.patientName || prev.payerName,
      payerGender: prev.patientGender || prev.payerGender,
      payerDob: prev.patientDob || prev.payerDob,
      payerAge: prev.patientAge || prev.payerAge,
      payerPhone: prev.patientPhone || prev.payerPhone,
      updatedAt: new Date().toISOString(),
    }));
    triggerHighlight(['relationship', 'payerName', 'payerGender', 'payerAge', 'payerPhone']);
  }, [triggerHighlight]);

  const handleCopyPayerToPatient = useCallback(() => {
    setSelfSyncEnabled(true);
    setAgreement((prev) => ({
      ...prev,
      relationship: 'ខ្លួនឯង',
      patientName: prev.payerName || prev.patientName,
      patientGender: prev.payerGender || prev.patientGender,
      patientDob: prev.payerDob || prev.patientDob,
      patientAge: prev.payerAge || prev.payerAge,
      patientPhone: prev.payerPhone || prev.patientPhone,
      updatedAt: new Date().toISOString(),
    }));
    triggerHighlight(['relationship', 'patientName', 'patientGender', 'patientAge', 'patientPhone']);
  }, [triggerHighlight]);

  const persistSettingsCloud = useCallback(
    (nextDept: string[], nextSrv: string[], nextReq: RequiredFieldKey[]) => {
      if (!firebaseUser || !autoSyncEnabledRef.current) return;
      setSyncStatus('syncing');
      void saveUserSettingsToFirestore(firebaseUser.uid, {
        departmentOptions: nextDept,
        serviceOptions: nextSrv,
        requiredFields: nextReq,
      })
        .then(() => {
          setLastSyncedAt(new Date());
          setSyncStatus('synced');
        })
        .catch((err) => {
          setSyncStatus('error');
          setFirebaseError(err instanceof Error ? err.message : String(err));
        });
    },
    [firebaseUser]
  );

  const handleUpdateDepartmentOptions = useCallback(
    (nextOptions: string[], renamed?: { from: string; to: string }) => {
      setDepartmentOptions(nextOptions);
      persistSettingsCloud(nextOptions, serviceOptions, requiredFields);
      if (renamed) {
        setAgreement((prev) =>
          prev.department === renamed.from
            ? { ...prev, department: renamed.to, updatedAt: new Date().toISOString() }
            : prev
        );
      }
    },
    [persistSettingsCloud, serviceOptions, requiredFields]
  );

  const handleResetDepartmentOptions = useCallback(() => {
    const defaults = [...DEPARTMENT_OPTIONS];
    setDepartmentOptions(defaults);
    persistSettingsCloud(defaults, serviceOptions, requiredFields);
  }, [persistSettingsCloud, serviceOptions, requiredFields]);

  const handleUpdateServiceOptions = useCallback(
    (nextOptions: string[], renamed?: { from: string; to: string }) => {
      setServiceOptions(nextOptions);
      persistSettingsCloud(departmentOptions, nextOptions, requiredFields);
      if (renamed) {
        setAgreement((prev) =>
          prev.serviceName === renamed.from
            ? { ...prev, serviceName: renamed.to, updatedAt: new Date().toISOString() }
            : prev
        );
      }
    },
    [persistSettingsCloud, departmentOptions, requiredFields]
  );

  const handleResetServiceOptions = useCallback(() => {
    const defaults = [...SERVICE_OPTIONS];
    setServiceOptions(defaults);
    persistSettingsCloud(departmentOptions, defaults, requiredFields);
  }, [persistSettingsCloud, departmentOptions, requiredFields]);

  const validateBeforeAction = useCallback(
    (candidate: AgreementData): boolean => {
      if (requiredFields.length === 0) return true;
      const reqSet = new Set<RequiredFieldKey>(requiredFields);
      const missing = CONFIGURABLE_FORM_FIELDS.filter((field) => {
        if (!reqSet.has(field.key)) return false;
        const val = candidate[field.key];
        return typeof val !== 'string' || val.trim() === '';
      });
      if (missing.length > 0) {
        setAttemptedValidation(true);
        setFocusFieldRequest({ fieldId: missing[0].key, nonce: Date.now() });
        return false;
      }
      setAttemptedValidation(false);
      return true;
    },
    [requiredFields]
  );

  const resetSyncBaseline = useCallback((rec: AgreementData) => {
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
    lastSyncedSignatureRef.current = {
      id: rec.id,
      sig: getAgreementSyncSignature(rec),
    };
  }, []);

  const syncRecordInBackground = useCallback(async (candidate: AgreementData) => {
    if (
      !hasMeaningfulAgreementContent(
        candidate,
        savedRecordsRef.current,
        remoteRecordIdsRef.current
      )
    ) {
      return;
    }

    const sig = getAgreementSyncSignature(candidate);
    const activeUser = firebaseUserRef.current;
    const normalized: AgreementData = {
      ...candidate,
      ownerId: activeUser?.uid ?? candidate.ownerId,
      updatedAt: new Date().toISOString(),
    };

    lastSyncedSignatureRef.current = { id: normalized.id, sig };

    setSavedRecords((prev) => {
      const exists = prev.some((r) => r.id === normalized.id);
      return exists
        ? prev.map((r) => (r.id === normalized.id ? normalized : r))
        : [normalized, ...prev];
    });

    if (!activeUser || !autoSyncEnabledRef.current) return;

    activeSyncCountRef.current += 1;
    setSyncStatus('syncing');
    setFirebaseError(null);
    try {
      const existsRemotely = remoteRecordIdsRef.current.has(normalized.id);
      await saveAgreementToFirestore(activeUser.uid, normalized, existsRemotely);
      remoteRecordIdsRef.current.add(normalized.id);
      setLastSyncedAt(new Date());
      const latestSig = getAgreementSyncSignature(agreementRef.current);
      const stillDirty = agreementRef.current.id === normalized.id && latestSig !== sig;
      setSyncStatus(stillDirty ? 'pending' : 'synced');
    } catch (err) {
      setSyncStatus('error');
      setFirebaseError(err instanceof Error ? err.message : String(err));
    } finally {
      activeSyncCountRef.current = Math.max(0, activeSyncCountRef.current - 1);
    }
  }, []);

  const flushPendingAutoSync = useCallback(
    (overrideRecord?: AgreementData) => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
      const target = overrideRecord ?? agreementRef.current;
      const targetSig = getAgreementSyncSignature(target);
      const isDirty =
        lastSyncedSignatureRef.current.id !== target.id ||
        lastSyncedSignatureRef.current.sig !== targetSig;

      if (
        isDirty &&
        hasMeaningfulAgreementContent(
          target,
          savedRecordsRef.current,
          remoteRecordIdsRef.current
        )
      ) {
        void syncRecordInBackground(target);
      }
    },
    [syncRecordInBackground]
  );

  // Automatic debounced sync on every meaningful edit
  useEffect(() => {
    if (!isOpen) return;
    const currentSig = getAgreementSyncSignature(agreement);
    const hasMeaning = hasMeaningfulAgreementContent(
      agreement,
      savedRecordsRef.current,
      remoteRecordIdsRef.current
    );
    if (!hasMeaning) return;

    const isDirty =
      lastSyncedSignatureRef.current.id !== agreement.id ||
      lastSyncedSignatureRef.current.sig !== currentSig;
    if (!isDirty) return;

    if (authReady && firebaseUser && autoSyncEnabled) {
      setSyncStatus((prev) => (prev === 'syncing' ? prev : 'pending'));
    }

    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      void syncRecordInBackground(agreementRef.current);
    }, 900);

    return () => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
  }, [isOpen, agreement, authReady, firebaseUser, autoSyncEnabled, syncRecordInBackground]);

  const handleToggleAutoSync = useCallback(() => {
    setAutoSyncEnabled((prev) => {
      const next = !prev;
      if (!next) {
        if (autoSyncTimerRef.current !== null) {
          window.clearTimeout(autoSyncTimerRef.current);
          autoSyncTimerRef.current = null;
        }
        setSyncStatus('idle');
      } else {
        setSyncStatus(firebaseUserRef.current ? 'synced' : 'idle');
      }
      return next;
    });
  }, []);

  const handleSaveRecord = useCallback(
    async (recordToSave: AgreementData = agreement, closeAfter: boolean = false) => {
      if (!validateBeforeAction(recordToSave)) return;
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
      const nowIso = new Date().toISOString();
      const normalized: AgreementData = {
        ...recordToSave,
        ownerId: firebaseUser?.uid ?? recordToSave.ownerId,
        updatedAt: nowIso,
      };
      lastSyncedSignatureRef.current = {
        id: normalized.id,
        sig: getAgreementSyncSignature(normalized),
      };
      editedInSessionRef.current = false;
      setAgreement(normalized);
      setSavedRecords((prev) => {
        const exists = prev.some((r) => r.id === normalized.id);
        return exists
          ? prev.map((r) => (r.id === normalized.id ? normalized : r))
          : [normalized, ...prev];
      });

      if (firebaseUser) {
        setFirebaseBusy(true);
        setSyncStatus('syncing');
        setFirebaseError(null);
        try {
          const existsRemotely = remoteRecordIdsRef.current.has(normalized.id);
          await saveAgreementToFirestore(firebaseUser.uid, normalized, existsRemotely);
          remoteRecordIdsRef.current.add(normalized.id);
          setLastSyncedAt(new Date());
          setSyncStatus('synced');
          setSaveToast('Synced to Firebase');
        } catch (err) {
          setSyncStatus('error');
          setFirebaseError(err instanceof Error ? err.message : String(err));
          setSaveToast('Saved Locally');
        } finally {
          setFirebaseBusy(false);
        }
      } else {
        setSaveToast('Saved Locally');
      }

      onAgreementSaved(normalized);
      if (closeAfter) {
        onClose();
        return;
      }
      window.setTimeout(() => setSaveToast(null), 2400);
    },
    [agreement, firebaseUser, onAgreementSaved, onClose, validateBeforeAction]
  );

  const handleNewForm = () => {
    flushPendingAutoSync();
    isLoadedRecordRef.current = false;
    const fresh = createAgreementFromBilling(formData, loadedPatient);
    resetSyncBaseline(fresh);
    setAgreement(fresh);
    setSelfSyncEnabled(false);
    setAttemptedValidation(false);
    setHighlightedFields(new Set());
    setActiveView('form');
  };

  const handleOpenPrintPreview = () => {
    let candidate = agreement;
    if (!isLoadedRecordRef.current) {
      const stamp = getCurrentStamp(false);
      candidate = { ...agreement, ...stamp };
      setAgreement(candidate);
    }
    if (!validateBeforeAction(candidate)) return;
    if (autoSyncEnabledRef.current || !firebaseUserRef.current) {
      void syncRecordInBackground(candidate);
    }
    onAgreementSaved(candidate);
    setManualZoom(null);
    setPrintPreviewOpen(true);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleEditRecord = (rec: AgreementData) => {
    if (rec.id !== agreementRef.current.id) {
      flushPendingAutoSync();
    }
    isLoadedRecordRef.current = true;
    resetSyncBaseline(rec);
    setAgreement(rec);
    setSelfSyncEnabled(rec.relationship === 'ខ្លួនឯង');
    setAttemptedValidation(false);
    setHighlightedFields(new Set());
    setActiveView('form');
  };

  const handlePrintSavedRecord = (rec: AgreementData) => {
    if (rec.id !== agreementRef.current.id) {
      flushPendingAutoSync();
    }
    isLoadedRecordRef.current = true;
    resetSyncBaseline(rec);
    setAgreement(rec);
    setSelfSyncEnabled(rec.relationship === 'ខ្លួនឯង');
    setAttemptedValidation(false);
    onAgreementSaved(rec);
    setManualZoom(null);
    setPrintPreviewOpen(true);
  };

  const handleDuplicateRecord = (rec: AgreementData) => {
    flushPendingAutoSync();
    isLoadedRecordRef.current = false;
    const nowIso = new Date().toISOString();
    const stamp = getCurrentStamp(false);
    const duplicated: AgreementData = {
      ...rec,
      id: crypto.randomUUID(),
      createdAt: nowIso,
      updatedAt: nowIso,
      ...stamp,
    };
    resetSyncBaseline(duplicated);
    setAgreement(duplicated);
    setSelfSyncEnabled(rec.relationship === 'ខ្លួនឯង');
    setAttemptedValidation(false);
    setActiveView('form');
  };

  const handleDeleteRecord = async (id: string) => {
    setSavedRecords((prev) => prev.filter((r) => r.id !== id));
    if (agreement.id === id) {
      isLoadedRecordRef.current = false;
      const fresh = createAgreementFromBilling(formData, loadedPatient);
      resetSyncBaseline(fresh);
      setAgreement(fresh);
      setSelfSyncEnabled(false);
      setAttemptedValidation(false);
    }
    if (firebaseUser && remoteRecordIdsRef.current.has(id)) {
      setSyncStatus('syncing');
      try {
        await deleteAgreementFromFirestore(id);
        remoteRecordIdsRef.current.delete(id);
        setLastSyncedAt(new Date());
        setSyncStatus('synced');
      } catch (err) {
        setSyncStatus('error');
        setFirebaseError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleDocumentFieldClick = (fieldId: string) => {
    setPrintPreviewOpen(false);
    setActiveView('form');
    setFocusFieldRequest({ fieldId, nonce: Date.now() });
    triggerHighlight([fieldId]);
  };

  const handleCloseModal = () => {
    flushPendingAutoSync();
    const current = agreementRef.current;
    if (
      editedInSessionRef.current &&
      hasMeaningfulAgreementContent(
        current,
        savedRecordsRef.current,
        remoteRecordIdsRef.current
      )
    ) {
      onAgreementSaved(current);
    }
    onClose();
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-0 sm:p-4 print:static print:bg-white print:p-0 print:block"
      role="dialog"
      aria-modal="true"
      aria-label="Additional Service Payment Agreement"
    >
      <div className="bg-[#f4f6f9] text-slate-900 w-full max-w-6xl h-full sm:h-[94vh] sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col print:h-auto print:max-h-none print:shadow-none print:border-0 print:rounded-none print:bg-white print:overflow-visible">
        {/* Top Application Header */}
        <header className="no-print bg-white border-b border-slate-200 shrink-0">
          <div className="px-4 lg:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-sm font-bold text-slate-900 tracking-tight truncate">
                Sihanouk Referral Hospital
              </span>

              <nav
                className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200"
                aria-label="Primary Navigation"
              >
                <button
                  type="button"
                  onClick={() => setActiveView('form')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                    activeView === 'form'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>ទម្រង់បំពេញព័ត៌មាន</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('history')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                    activeView === 'history'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>ស្វែងរកកំណត់ត្រា ({savedRecords.length})</span>
                </button>
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {saveToast && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                  <Check className="w-3.5 h-3.5" />
                  {saveToast}
                </span>
              )}

              {/* Firebase Auto-Sync Status Pill */}
              <div className="flex items-center gap-1.5">
                {firebaseUser ? (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleAutoSync}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                        !autoSyncEnabled
                          ? 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/70'
                          : syncStatus === 'error'
                            ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                            : syncStatus === 'syncing' || syncStatus === 'pending'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      }`}
                      title={
                        !autoSyncEnabled
                          ? 'Auto-Sync កំពុងបិទ — ចុចដើម្បីបើកវិញ'
                          : syncStatus === 'error' && firebaseError
                            ? firebaseError
                            : lastSyncedAt
                              ? `Auto-Sync បានភ្ជាប់ចុងក្រោយម៉ោង ${lastSyncedAt.toLocaleTimeString()}`
                              : `កំពុងភ្ជាប់ Firebase (${firebaseUser.email || 'Signed in'})`
                      }
                    >
                      {!autoSyncEnabled ? (
                        <CloudOff className="w-3.5 h-3.5 text-slate-500" />
                      ) : syncStatus === 'syncing' || firebaseBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      ) : syncStatus === 'error' ? (
                        <CloudOff className="w-3.5 h-3.5 text-red-600" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span className="hidden md:inline">
                        {!autoSyncEnabled
                          ? 'Auto-Sync: Off'
                          : syncStatus === 'syncing' || firebaseBusy
                            ? 'Syncing...'
                            : syncStatus === 'pending'
                              ? 'Saving...'
                              : syncStatus === 'error'
                                ? 'Sync Error'
                                : 'Auto-Sync ✓'}
                      </span>
                    </button>

                    {cashierName && (
                      <span className="hidden sm:inline-flex items-center px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md whitespace-nowrap">
                        {cashierName}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap">
                    Local Storage
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  adminAuthenticated
                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
                title="កំណត់បញ្ជីផ្នែក និងសេវាកម្ម (Admin)"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>

              <button
                type="button"
                onClick={handleNewForm}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>New Agreement</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveRecord()}
                className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isEditingSavedRecord ? 'Update' : 'Save'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveRecord(agreement, true)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                title="Save agreement and fill invoice fields & price"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save & Fill Invoice</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPrintPreview}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Print Preview</span>
              </button>

              {externalAgreementUrl && (
                <a
                  href={externalAgreementUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 text-slate-500 hover:text-sky-700 bg-white border border-slate-200 hover:bg-sky-50 rounded-md transition-colors"
                  title="Open Standalone Agreement App"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}

              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="Close Agreement Modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto print:hidden">
          {firebaseError && (
            <div className="no-print max-w-4xl mx-auto px-4 lg:px-6 pt-3">
              <div className="bg-red-50 border border-red-200 rounded-md px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-red-800">
                <span>
                  <span className="font-semibold">Firebase Sync Notice:</span> {firebaseError}
                </span>
                <button
                  type="button"
                  onClick={() => setFirebaseError(null)}
                  className="text-red-600 hover:text-red-900 shrink-0"
                  aria-label="Dismiss Firebase warning"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {activeView === 'history' ? (
            <div className="max-w-6xl mx-auto px-4 lg:px-6 py-6">
              <AgreementsHistoryView
                records={savedRecords}
                currentId={agreement.id}
                storageMode={firebaseUser ? 'firebase' : 'local'}
                firebaseEmail={firebaseUser?.email ?? null}
                autoSyncEnabled={autoSyncEnabled}
                syncStatus={syncStatus}
                lastSyncedAt={lastSyncedAt}
                onCreateNew={handleNewForm}
                onEditRecord={handleEditRecord}
                onPrintRecord={handlePrintSavedRecord}
                onDuplicateRecord={handleDuplicateRecord}
                onDeleteRecord={(id) => void handleDeleteRecord(id)}
              />
            </div>
          ) : (
            <main className="max-w-4xl mx-auto px-4 lg:px-6 py-6 space-y-5">
              {/* Top Title & Quick Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-bold text-slate-900">
                    កិច្ចព្រមព្រៀងបង់សេវាបន្ថែម — ទម្រង់បំពេញព័ត៌មាន
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    បំពេញ ឬជ្រើសរើសទិន្នន័យដោយផ្ទាល់ រួចចុច «Print Preview» ដើម្បីពិនិត្យ និងបោះពុម្ពទម្រង់ A4 ដើម។
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveView('history')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>បញ្ជីកំណត់ត្រា ({savedRecords.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNewForm}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                  >
                    Clear / New
                  </button>
                </div>
              </div>

              {/* Validation Error Summary Banner (when required fields are missing) */}
              {attemptedValidation && missingRequiredConfigs.length > 0 && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-red-900 space-y-1">
                      <div className="font-semibold">
                        សូមបំពេញវាលដែលត្រូវការជាចាំបាច់ (*) ទាំង {missingRequiredConfigs.length} ខាងក្រោម៖
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {missingRequiredConfigs.map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() =>
                              setFocusFieldRequest({ fieldId: f.key, nonce: Date.now() })
                            }
                            className="px-2 py-0.5 text-[11px] font-medium bg-white border border-red-200 text-red-800 hover:bg-red-100 rounded transition-colors"
                          >
                            {f.labelKh} *
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttemptedValidation(false)}
                    className="p-1 text-red-500 hover:text-red-800 rounded"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <AgreementForm
                data={agreement}
                onChange={(updater) => {
                  editedInSessionRef.current = true;
                  setAgreement(updater);
                }}
                highlightedFields={highlightedFields}
                requiredFields={requiredFieldSet}
                errorFields={errorFieldSet}
                focusFieldRequest={focusFieldRequest}
                departmentOptions={departmentOptions}
                serviceOptions={serviceOptions}
                billingServices={services}
                exchangeRate={formData.exchangeRate || 4000}
                selfSyncEnabled={selfSyncEnabled}
                onToggleSelfSync={(enabled) => {
                  editedInSessionRef.current = true;
                  handleToggleSelfSync(enabled);
                }}
                onCopyPatientToPayer={() => {
                  editedInSessionRef.current = true;
                  handleCopyPatientToPayer();
                }}
                onCopyPayerToPatient={() => {
                  editedInSessionRef.current = true;
                  handleCopyPayerToPatient();
                }}
              />

              {/* Bottom Form Action Bar */}
              <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  ពិនិត្យទិន្នន័យរួចរាល់ហើយ? ចុច «Save & Fill Invoice» ដើម្បីបញ្ចូលក្នុងវិក្កយបត្រ ឬ «Print Preview»។
                </span>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleSaveRecord()}
                    className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Data</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveRecord(agreement, true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>បញ្ចូលក្នុងវិក្កយបត្រ (Fill Invoice)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenPrintPreview}
                    className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Print Preview (មើលមុនបោះពុម្ព)</span>
                  </button>
                </div>
              </div>
            </main>
          )}
        </div>
      </div>

      {/* Agreement A4 Landscape Print Preview Modal & Print Surface */}
      <div
        className={
          printPreviewOpen
            ? 'fixed inset-0 z-[100] bg-slate-950/65 backdrop-blur-[1px] flex flex-col print:static print:block print:bg-white'
            : 'hidden print:block'
        }
        role={printPreviewOpen ? 'dialog' : undefined}
        aria-label={printPreviewOpen ? 'Print Preview' : undefined}
      >
        {printPreviewOpen && (
          <div className="no-print bg-white border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Print Preview — កិច្ចព្រមព្រៀងបង់សេវាបន្ថែម (A4 Landscape • ២ ច្បាប់ A5)
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-md px-1.5 py-1">
                <button
                  type="button"
                  onClick={() =>
                    setManualZoom((z) =>
                      Math.max(0.4, Number(((z ?? autoScale) - 0.1).toFixed(2)))
                    )
                  }
                  className="p-1 text-slate-600 hover:text-slate-900 rounded transition-colors"
                  title="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setManualZoom(null)}
                  className="px-2 py-0.5 text-xs font-mono-tabular text-slate-700 hover:bg-white rounded transition-colors"
                  title="Fit screen"
                >
                  {Math.round(effectiveScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setManualZoom((z) =>
                      Math.min(1.25, Number(((z ?? autoScale) + 0.1).toFixed(2)))
                    )
                  }
                  className="p-1 text-slate-600 hover:text-slate-900 rounded transition-colors"
                  title="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveRecord()}
                className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print A4 Landscape (២ ច្បាប់ A5)</span>
              </button>

              <button
                type="button"
                onClick={() => setPrintPreviewOpen(false)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>
        )}

        <div
          ref={previewContainerRef}
          className="flex-1 overflow-auto p-4 sm:p-6 flex justify-center items-start print:p-0 print:overflow-visible print:block"
        >
          <div
            className="print-only-root origin-top shadow-[0_8px_32px_rgba(15,23,42,0.35)] print:shadow-none"
            style={
              printPreviewOpen
                ? {
                    width: `calc(297mm * ${effectiveScale})`,
                    height: `calc(210mm * ${effectiveScale})`,
                  }
                : undefined
            }
          >
            <div
              className="origin-top-left print:transform-none!"
              style={
                printPreviewOpen
                  ? {
                      width: '297mm',
                      height: '210mm',
                      transform: `scale(${effectiveScale})`,
                    }
                  : {
                      width: '297mm',
                      height: '210mm',
                    }
              }
            >
              <AgreementDocument
                data={agreement}
                onFieldClick={handleDocumentFieldClick}
              />
            </div>
          </div>
        </div>
      </div>

      <AdminListsModal
        isOpen={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        isAuthenticated={adminAuthenticated}
        onAuthenticated={() => setAdminAuthenticated(true)}
        onLogout={() => setAdminAuthenticated(false)}
        departmentOptions={departmentOptions}
        onUpdateDepartmentOptions={handleUpdateDepartmentOptions}
        onResetDepartmentOptions={handleResetDepartmentOptions}
        serviceOptions={serviceOptions}
        onUpdateServiceOptions={handleUpdateServiceOptions}
        onResetServiceOptions={handleResetServiceOptions}
        requiredFields={requiredFields}
        onUpdateRequiredFields={(next) => {
          setRequiredFields(next);
          setAttemptedValidation(false);
          persistSettingsCloud(departmentOptions, serviceOptions, next);
        }}
      />
    </div>,
    document.body
  );
};

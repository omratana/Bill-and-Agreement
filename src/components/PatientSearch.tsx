import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, User, CreditCard, Clock, X } from 'lucide-react';
import { Patient, Invoice } from '../types/billing';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { getInvoiceBalance } from '../lib/billingUtils';

interface PatientSearchProps {
  onSelect: (patient: Patient) => void;
  currentName: string;
  currentId: string;
}

export const PatientSearch: React.FC<PatientSearchProps> = ({ onSelect, currentName, currentId }) => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    
    let unsubSnapshot = () => {};
    
    const unsubAuth = auth.onAuthStateChanged((user) => {
      unsubSnapshot();
      unsubSnapshot = () => {};
      if (user) {
        const q = query(collection(db, 'invoices'));
        unsubSnapshot = onSnapshot(q, (snapshot) => {
            const invs: Invoice[] = [];
            const seenIds = new Set<string>();
            snapshot.forEach(docSnap => {
                const data = docSnap.data() as Invoice;
                if (data.id && !seenIds.has(data.id)) {
                    invs.push(data);
                    seenIds.add(data.id);
                }
            });
            setInvoices(invs);
        }, (error) => {
            handleFirestoreError(error, OperationType.LIST, 'invoices');
        });
      } else {
        unsubSnapshot();
      }
    });

    return () => {
      unsubAuth();
      unsubSnapshot();
    };
  }, [isOpen]);

  const patients = useMemo(() => {
    const patientMap = new Map<string, Patient>();
    // Sort descending by date, filter out deleted and pending deletion
    const sorted = [...invoices]
      .filter(inv => !inv.isDeleted && !inv.pendingDeletion)
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    
    sorted.forEach((inv) => {
      const key = (inv.patientId || inv.patientName || '').toLowerCase().trim();
      if (!key) return;

      const balance = getInvoiceBalance(inv);
      
      if (!patientMap.has(key)) {
        patientMap.set(key, {
          patientId: inv.patientId,
          patientName: inv.patientName,
          patientGender: inv.gender || inv.patientGender || '',
          patientAge: inv.age || inv.patientAge || '',
          lastVisit: inv.date,
          residence: inv.residence,
          outstandingBalance: balance > 0.01 ? balance : 0,
          debtInvoices: balance > 0.01 ? [inv] : []
        });
      } else {
        const existing = patientMap.get(key)!;
        if (balance > 0.01) {
          existing.outstandingBalance = (existing.outstandingBalance || 0) + balance;
          existing.debtInvoices = [...(existing.debtInvoices || []), inv];
        }
      }
    });
    return Array.from(patientMap.values());
  }, [invoices]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredPatients = patients.filter(p => 
    p.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.patientId.toLowerCase().includes(searchQuery.toLowerCase())
  ).slice(0, 8);

  const handleSelect = (patient: Patient) => {
    onSelect(patient);
    setIsOpen(false);
    setSearchQuery('');
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="relative">
        <input
          type="text"
          value={searchQuery}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setIsOpen(true);
          }}
          className="w-full pl-10 pr-4 py-2.5 bg-blue-50/50 border border-blue-100 rounded-xl focus:ring-4 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all text-sm"
          placeholder="Search patient by Name or ID..."
        />
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" />
        {searchQuery && (
          <button 
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-blue-100 rounded-full transition-colors"
          >
            <X className="w-3 h-3 text-blue-400" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isOpen && searchQuery && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-[100] left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden"
          >
            {filteredPatients.length > 0 ? (
              <div className="max-h-[300px] overflow-y-auto custom-scrollbar">
                <div className="p-2 border-b border-slate-50 bg-slate-50/50 flex justify-between items-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                    History Matches
                  </span>
                </div>
                {filteredPatients.map((patient, idx) => (
                  <button
                    key={`${patient.patientId}-${patient.patientName}-${idx}`}
                    type="button"
                    onClick={() => handleSelect(patient)}
                    className="w-full p-3 flex items-start gap-3 hover:bg-blue-50 transition-colors text-left group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {patient.patientName}
                        </span>
                        <span className="text-[10px] font-bold text-blue-500 bg-blue-50 px-1.5 py-0.5 rounded">
                          {patient.patientGender === 'Masculin' ? 'M' : 'F'} • {patient.patientAge}y
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <CreditCard className="w-3 h-3 text-slate-400" />
                        <span className="text-xs text-slate-500 truncate">{patient.patientId}</span>
                      </div>
                      {patient.lastVisit && (
                        <div className="flex items-center justify-between mt-1">
                          <div className="flex items-center gap-1 text-[10px] text-slate-400">
                            <Clock className="w-3 h-3" />
                            <span>Last visit: {new Date(patient.lastVisit).toLocaleDateString()}</span>
                          </div>
                          {(patient.outstandingBalance || 0) > 0.01 && (
                            <span className="text-[10px] font-black text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded-full border border-orange-100 flex items-center gap-1">
                              <div className="w-1 h-1 rounded-full bg-orange-600 animate-pulse"></div>
                              Debt: ${(patient.outstandingBalance || 0).toFixed(2)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center space-y-3">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-50 text-slate-300">
                  <Search className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm text-slate-500 font-medium">No patient found locally</p>
                  <p className="text-xs text-slate-400 italic">Continue typing to add as a new patient</p>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

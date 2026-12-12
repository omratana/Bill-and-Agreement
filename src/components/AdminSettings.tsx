import React, { useState, useEffect } from 'react';
import { User } from '../types/auth';
import { ServiceConfig, PrestationConfig, PaymentRestriction } from '../types/settings';
import { PlusCircle, Trash2, Edit2, Check, X, CheckCheck, Download, Upload, Crown, Cloud, RefreshCw, Link as LinkIcon, ExternalLink, HardDrive, Database, ShieldAlert, Sliders, Settings } from 'lucide-react';
import { cn } from '../lib/utils';
import { PaymentRestrictionsSettings } from './PaymentRestrictionsSettings';

export function AdminSettings({
  users, setUsers, services, setServices, doctors = [], setDoctors, hiddenDoctors, setHiddenDoctors, 
  paymentRestrictions = [], setPaymentRestrictions, 
  paymentTypes = [], setPaymentTypes,
  currentUser, invoices = [],
  onBackup, onRestore, onRestoreFromLocalServer, onWipeData,
  onBackupSettings, onRestoreSettings
}: {
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  services: ServiceConfig[];
  setServices: React.Dispatch<React.SetStateAction<ServiceConfig[]>>;
  doctors?: string[];
  setDoctors?: React.Dispatch<React.SetStateAction<string[]>>;
  hiddenDoctors?: string[];
  setHiddenDoctors?: React.Dispatch<React.SetStateAction<string[]>>;
  paymentRestrictions?: PaymentRestriction[];
  setPaymentRestrictions?: React.Dispatch<React.SetStateAction<PaymentRestriction[]>>;
  paymentTypes?: string[];
  setPaymentTypes?: React.Dispatch<React.SetStateAction<string[]>>;
  currentUser: User | null;
  invoices?: any[];
  onBackup?: () => void;
  onRestore?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRestoreFromLocalServer?: () => void;
  onWipeData?: () => void;
  onBackupSettings?: () => void;
  onRestoreSettings?: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const [activeTab, setActiveTab] = useState<'services' | 'doctors' | 'paymentTypes' | 'restrictions' | 'system'>('services');

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex gap-4 border-b border-slate-200 overflow-x-auto whitespace-nowrap scrollbar-hide">
        <button
          className={cn("px-4 py-3 font-medium text-sm transition-colors", activeTab === 'services' ? "border-b-2 border-blue-600 text-blue-600" : "text-slate-500 hover:text-slate-800")}
          onClick={() => setActiveTab('services')}
        >
          Services & Prices
        </button>
        <button
          className={cn("px-4 py-3 font-medium text-sm transition-colors", activeTab === 'doctors' ? "border-b-2 border-blue-600 text-blue-600" : "text-slate-500 hover:text-slate-800")}
          onClick={() => setActiveTab('doctors')}
        >
          Doctor List
        </button>
        <button
          className={cn("px-4 py-3 font-medium text-sm transition-colors", activeTab === 'paymentTypes' ? "border-b-2 border-blue-600 text-blue-600" : "text-slate-500 hover:text-slate-800")}
          onClick={() => setActiveTab('paymentTypes')}
        >
          Payment Types
        </button>
        <button
          className={cn("px-4 py-3 font-medium text-sm transition-colors", activeTab === 'restrictions' ? "border-b-2 border-blue-600 text-blue-600" : "text-slate-500 hover:text-slate-800")}
          onClick={() => setActiveTab('restrictions')}
        >
          Payment Restrictions
        </button>
        <button
          className={cn("px-4 py-3 font-medium text-sm transition-colors", activeTab === 'system' ? "border-b-2 border-blue-600 text-blue-600" : "text-slate-500 hover:text-slate-800")}
          onClick={() => setActiveTab('system')}
        >
          System
        </button>
      </div>

      {activeTab === 'services' && (
        <SettingsServices services={services} setServices={setServices} />
      )}
      {activeTab === 'doctors' && (
        <SettingsDoctors doctors={doctors} setDoctors={setDoctors} />
      )}
      {activeTab === 'paymentTypes' && (
        <SettingsPaymentTypes paymentTypes={paymentTypes} setPaymentTypes={setPaymentTypes} />
      )}
      {activeTab === 'restrictions' && (
        <PaymentRestrictionsSettings 
          restrictions={paymentRestrictions} 
          setRestrictions={setPaymentRestrictions || (() => {})} 
          services={services}
          paymentTypes={paymentTypes}
        />
      )}
      {activeTab === 'system' && (
        <SettingsSystem 
          hiddenDoctors={hiddenDoctors} 
          setHiddenDoctors={setHiddenDoctors} 
          invoices={invoices}
          onBackup={onBackup}
          onRestore={onRestore}
          onBackupSettings={onBackupSettings}
          onRestoreSettings={onRestoreSettings}
          onRestoreFromLocalServer={onRestoreFromLocalServer}
          onWipeData={onWipeData}
          currentUser={currentUser}
        />
      )}
    </div>
  );
}
function SettingsPaymentTypes({ paymentTypes = [], setPaymentTypes }: { paymentTypes: string[], setPaymentTypes?: React.Dispatch<React.SetStateAction<string[]>> }) {
  const [newType, setNewType] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');

  const handleAdd = () => {
    if (!newType.trim()) return;
    if (paymentTypes.includes(newType.trim())) {
      alert('ប្រភេទនេះមានរួចហើយ! (Payment type already exists)');
      return;
    }
    setPaymentTypes?.([...paymentTypes, newType.trim()]);
    setNewType('');
  };

  const handleRemove = (type: string) => {
    if (confirm(`តើបងពិតជាចង់លុបប្រភេទ "${type}" ចេញមែនទេ?`)) {
      setPaymentTypes?.(paymentTypes.filter(t => t !== type));
    }
  };

  const startEdit = (index: number) => {
    setEditingIndex(index);
    setEditValue(paymentTypes[index]);
  };

  const saveEdit = () => {
    if (!editValue.trim() || editingIndex === null) return;
    const newList = [...paymentTypes];
    newList[editingIndex] = editValue.trim();
    setPaymentTypes?.(newList);
    setEditingIndex(null);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">Manage Payment Types</h3>
          <p className="text-sm text-slate-500">Customize the types of payment available in the billing form.</p>
        </div>
      </div>

      <div className="flex gap-2">
        <input 
          type="text"
          className="flex-1 px-4 py-2 border border-slate-200 rounded-xl outline-none focus:border-blue-400 text-sm"
          placeholder="Enter new payment type (e.g. ABA Pay)..."
          value={newType}
          onChange={e => setNewType(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
        />
        <button 
          onClick={handleAdd}
          className="bg-blue-600 text-white px-6 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-blue-700 transition-all"
        >
          <PlusCircle className="w-4 h-4" /> Add Type
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {paymentTypes.map((type, idx) => (
          <div key={type} className="group bg-slate-50 border border-slate-200 p-3 rounded-xl flex items-center justify-between hover:border-blue-200 hover:bg-white transition-all">
            {editingIndex === idx ? (
              <div className="flex items-center gap-2 w-full">
                <input 
                  autoFocus
                  className="flex-1 px-2 py-1 border rounded text-sm outline-none focus:border-blue-400"
                  value={editValue}
                  onChange={e => setEditValue(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && saveEdit()}
                />
                <button onClick={saveEdit} className="text-emerald-600 hover:bg-emerald-50 p-1 rounded"><Check className="w-4 h-4" /></button>
                <button onClick={() => setEditingIndex(null)} className="text-slate-400 hover:bg-slate-100 p-1 rounded"><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <>
                <span className="font-medium text-slate-700 text-sm truncate pr-4">{type}</span>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(idx)} className="text-slate-400 hover:text-blue-600 p-1.5 rounded" title="Edit"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => handleRemove(type)} className="text-slate-400 hover:text-red-600 p-1.5 rounded" title="Remove"><Trash2 className="w-4 h-4" /></button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {paymentTypes.length === 0 && (
        <div className="text-center py-8 text-slate-400 italic text-sm">
          No payment types in the list. Please add one.
        </div>
      )}
    </div>
  );
}

function SettingsDoctors({ doctors = [], setDoctors }: { doctors: string[], setDoctors?: React.Dispatch<React.SetStateAction<string[]>> }) {
  const [newDoctor, setNewDoctor] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');

  const handleAdd = () => {
    if (!newDoctor.trim()) return;
    if (doctors.includes(newDoctor.trim())) {
      alert('ឈ្មោះនេះមានរួចហើយ! (Doctor name already exists)');
      return;
    }
    setDoctors?.([...doctors, newDoctor.trim()]);
    setNewDoctor('');
  };

  const handleRemove = (name: string) => {
    if (confirm(`តើបងពិតជាចង់លុបឈ្មោះ "${name}" ចេញមែនទេ?`)) {
      setDoctors?.(doctors.filter(d => d !== name));
    }
  };

  const startEdit = (index: number) => {
    setEditingIndex(index);
    setEditValue(doctors[index]);
  };

  const saveEdit = () => {
    if (!editValue.trim() || editingIndex === null) return;
    const newList = [...doctors];
    newList[editingIndex] = editValue.trim();
    setDoctors?.(newList);
    setEditingIndex(null);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">Manage Doctor List</h3>
          <p className="text-sm text-slate-500">Add, edit, or remove doctors from the smart search dropdown.</p>
        </div>
      </div>

      <div className="flex gap-2">
        <input 
          type="text"
          className="flex-1 px-4 py-2 border border-slate-200 rounded-xl outline-none focus:border-blue-400 text-sm"
          placeholder="Enter new doctor name..."
          value={newDoctor}
          onChange={e => setNewDoctor(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
        />
        <button 
          onClick={handleAdd}
          className="bg-blue-600 text-white px-6 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-blue-700 transition-all"
        >
          <PlusCircle className="w-4 h-4" /> Add Doctor
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {doctors.map((doctor, idx) => (
          <div key={doctor} className="group bg-slate-50 border border-slate-200 p-3 rounded-xl flex items-center justify-between hover:border-blue-200 hover:bg-white transition-all">
            {editingIndex === idx ? (
              <div className="flex items-center gap-2 w-full">
                <input 
                  autoFocus
                  className="flex-1 px-2 py-1 border rounded text-sm outline-none focus:border-blue-400"
                  value={editValue}
                  onChange={e => setEditValue(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && saveEdit()}
                />
                <button onClick={saveEdit} className="text-emerald-600 hover:bg-emerald-50 p-1 rounded"><Check className="w-4 h-4" /></button>
                <button onClick={() => setEditingIndex(null)} className="text-slate-400 hover:bg-slate-100 p-1 rounded"><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <>
                <span className="font-medium text-slate-700 text-sm truncate pr-4">{doctor}</span>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(idx)} className="text-slate-400 hover:text-blue-600 p-1.5 rounded" title="Edit"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => handleRemove(doctor)} className="text-slate-400 hover:text-red-600 p-1.5 rounded" title="Remove"><Trash2 className="w-4 h-4" /></button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {doctors.length === 0 && (
        <div className="text-center py-8 text-slate-400 italic text-sm">
          No doctors in the list. Please add one.
        </div>
      )}
    </div>
  );
}

function SettingsSystem({ 
  hiddenDoctors = [], 
  setHiddenDoctors,
  invoices = [],
  onBackup,
  onRestore,
  onBackupSettings,
  onRestoreSettings,
  onRestoreFromLocalServer,
  onWipeData,
  currentUser
}: { 
  hiddenDoctors?: string[], 
  setHiddenDoctors?: React.Dispatch<React.SetStateAction<string[]>>,
  invoices?: any[],
  onBackup?: () => void,
  onRestore?: (event: React.ChangeEvent<HTMLInputElement>) => void,
  onBackupSettings?: () => void,
  onRestoreSettings?: (event: React.ChangeEvent<HTMLInputElement>) => void,
  onRestoreFromLocalServer?: () => void,
  onWipeData?: () => void,
  currentUser: User | null
}) {
  const [loading, setLoading] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(false);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [wipeConfirm, setWipeConfirm] = useState(0); // 0: none, 1: first, 2: second

  useEffect(() => {
    checkDriveStatus();
  }, []);

  const checkDriveStatus = async () => {
    try {
      const res = await fetch('/api/backup/status');
      if (!res.ok) {
         throw new Error(`HTTP error! status: ${res.status}`);
      }
      const data = await res.json();
      setDriveConnected(data.connected);
    } catch (e) {
      console.error('Failed to check backup status', e);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleConnectDrive = async () => {
    try {
      const res = await fetch('/api/backup/auth-url');
      const data = await res.json();
      if (data.url) {
        // Open in new window
        const win = window.open(data.url, '_blank', 'width=600,height=700');
        
        // Poll for completion
        const timer = setInterval(async () => {
          if (win?.closed) {
            clearInterval(timer);
            checkDriveStatus();
          }
        }, 1000);
      }
    } catch (e) {
      alert('Failed to start Google Drive connection');
    }
  };

  const handleManualBackup = async () => {
    setLoading('backup');
    try {
      const res = await fetch('/api/backup/now', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        alert('Backup completed successfully to Google Drive!');
      } else {
        alert('Manual backup failed: ' + data.error);
      }
    } catch (e) {
      alert('Manual backup failed.');
    } finally {
      setLoading(null);
    }
  };

  const dataCount = invoices.length;
  // Firestore Pricing/Quota Reference (Spark Plan Free Tier = 1GB)
  // An average invoice with indexes and metadata is ~1.5KB
  const avgDocSizeKB = 1.5;
  const totalCapacityGB = 1; // 1GB is the standard free tier limit
  const totalCapacityKB = totalCapacityGB * 1024 * 1024;
  
  const usedKB = dataCount * avgDocSizeKB;
  const usedMB = usedKB / 1024;
  const totalMB = totalCapacityGB * 1024;
  
  const usedPercent = Math.max((usedMB / totalMB) * 100, 1.2); 
  const freeMB = Math.max(totalMB - usedMB, 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-8">
      {/* Storage Status Bar */}
      <div className="pb-8 border-b border-slate-100">
        <h3 className="text-lg font-semibold text-slate-800 mb-6 flex items-center gap-2">
          <div className="w-2 h-6 bg-slate-800 rounded-full" />
          Cloud Database Health
        </h3>
        
        <div className="max-w-md bg-slate-50 border border-slate-200 p-6 rounded-2xl flex items-center gap-6">
          <div className="relative group">
            <div className="w-16 h-16 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600 transition-transform group-hover:scale-105 duration-300">
              <Database className="w-10 h-10" />
              <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 border-2 border-white rounded-full shadow-sm" />
            </div>
          </div>
          
          <div className="flex-1 space-y-2">
            <div className="flex justify-between items-end">
              <h4 className="font-bold text-slate-900 text-base leading-tight">Firebase Cloud Storage</h4>
              <span className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Live Syncing</span>
            </div>
            
            <div className="h-4 w-full bg-slate-200 rounded-sm overflow-hidden border border-slate-300 p-[2px]">
              <div 
                className={cn(
                  "h-full rounded-sm transition-all duration-1000 ease-out shadow-inner",
                  usedPercent > 90 ? "bg-red-500" : usedPercent > 70 ? "bg-amber-500" : "bg-blue-600"
                )}
                style={{ width: `${usedPercent}%` }}
              />
            </div>
            
            <div className="flex justify-between items-center whitespace-nowrap">
              <p className="text-xs text-slate-500 font-medium tracking-tight">
                <span className="text-slate-900 font-bold">{freeMB.toFixed(1)} MB</span> free of <span className="text-slate-900 font-bold">1,024 MB</span> (1GB)
              </p>
              <div className="flex items-center gap-1.5 px-2 py-0.5 bg-white border border-slate-200 rounded-md shadow-sm">
                <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                <span className="text-[10px] font-bold text-emerald-700 uppercase">Optimized</span>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-4 text-[11px] text-slate-400 italic">
          * Based on an estimated {avgDocSizeKB}KB per invoice including metadata and search indexes on Firebase Firestore.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <div className="w-2 h-6 bg-blue-600 rounded-full" />
          Data Management & Backups
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* External Backup Section */}
          <div className="p-5 rounded-2xl bg-emerald-50/50 border border-emerald-100 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center text-emerald-600">
                  <Cloud className="w-6 h-6" />
                </div>
                <div className="flex-1">
                  <h4 className="font-bold text-slate-800 text-sm italic">Automatic Cloud Backup</h4>
                  <p className="text-[10px] text-slate-500 font-medium">Auto-sync to Google Drive 6 times per day</p>
                </div>
                <div className={cn(
                  "px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter",
                  driveConnected ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"
                )}>
                  {checkingStatus ? '...' : driveConnected ? 'Connected' : 'Not Linked'}
                </div>
              </div>

              {!driveConnected ? (
                <button
                  onClick={handleConnectDrive}
                  className="w-full bg-slate-900 text-white px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-slate-800 transition-all text-sm group"
                >
                  <LinkIcon className="w-4 h-4 group-hover:rotate-12 transition-transform" />
                  Link Google Drive
                </button>
              ) : (
                <div className="space-y-2">
                  <button
                    onClick={handleManualBackup}
                    disabled={!!loading}
                    className="w-full bg-emerald-600 text-white px-4 py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-emerald-700 transition-all text-sm disabled:opacity-50"
                  >
                    <RefreshCw className={cn("w-4 h-4", loading === 'backup' && "animate-spin")} />
                    Run Backup Now
                  </button>
                  <button
                    onClick={handleConnectDrive}
                    className="w-full bg-white border border-emerald-200 text-emerald-700 px-4 py-2 rounded-xl font-bold text-xs hover:bg-emerald-50 transition-all flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Reconnect Account
                  </button>
                </div>
              )}
            </div>
            
            <div className="flex items-start gap-2 bg-white/50 p-3 rounded-xl">
              <CheckCheck className="w-3 h-3 text-emerald-600 mt-0.5 shrink-0" />
              <p className="text-[9px] text-slate-600 font-medium leading-relaxed italic">
                Backups are stored in a private <span className="font-black">AppBackups</span> folder in your Google Drive. 
                Schedule: <span className="font-black">Every 4 hours</span> (6x daily).
              </p>
            </div>
          </div>

          {/* Local Backup Section */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                  <Download className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Invoice JSON Tools</h4>
                  <p className="text-[10px] text-slate-500 font-medium italic">Manual export/import for invoices & transactions</p>
                </div>
              </div>

              <div className="flex items-start gap-2 bg-blue-50/50 p-3 rounded-xl border border-blue-100/50">
                <Database className="w-3 h-3 text-blue-600 mt-0.5 shrink-0" />
                <p className="text-[9px] text-slate-600 font-medium leading-relaxed italic">
                  Exports and imports invoice list data. Use this for backing up actual transactions.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-auto">
              <button
                onClick={onBackup}
                className="bg-white border border-slate-200 text-slate-700 px-3 py-3 rounded-xl font-bold flex flex-col items-center justify-center gap-2 hover:bg-slate-50 transition-all text-[10px]"
              >
                <Download className="w-4 h-4 text-blue-600" />
                Export Invoices
              </button>
              <label className="bg-white border border-slate-200 text-slate-700 px-3 py-3 rounded-xl font-bold flex flex-col items-center justify-center gap-2 hover:bg-slate-50 transition-all text-[10px] cursor-pointer">
                <Upload className="w-4 h-4 text-orange-600" />
                Import Invoices
                <input type="file" accept=".json" className="hidden" onChange={onRestore} />
              </label>
              
              {onRestoreFromLocalServer && (
                <button
                  onClick={onRestoreFromLocalServer}
                  className="col-span-2 bg-gradient-to-r from-amber-500 to-orange-600 text-white px-3 py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 hover:from-amber-600 hover:to-orange-700 transition-all shadow-md shadow-amber-100"
                >
                  <Database className="w-4 h-4" />
                  Restore Config from server settings.json
                </button>
              )}
            </div>
          </div>

          {/* Settings Config Only Backup Section */}
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-600">
                  <Sliders className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Settings Config Backup</h4>
                  <p className="text-[10px] text-slate-500 font-medium italic">Service, Doctor, Payment, Restrictions & Users</p>
                </div>
              </div>

              <div className="flex items-start gap-2 bg-indigo-50/50 p-3 rounded-xl border border-indigo-100/50">
                <Sliders className="w-3 h-3 text-indigo-600 mt-0.5 shrink-0" />
                <p className="text-[9px] text-slate-600 font-medium leading-relaxed italic">
                  Does not backup transaction invoices. Restores only definitions so you can duplicate structure between systems.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-auto">
              <button
                onClick={onBackupSettings}
                className="bg-indigo-600 text-white hover:bg-indigo-700 px-3 py-3 rounded-xl font-bold flex flex-col items-center justify-center gap-2 transition-all text-[10px] shadow-sm shadow-indigo-100"
              >
                <Download className="w-4 h-4 text-white" />
                Export Settings
              </button>
              <label className="bg-white border border-slate-200 text-slate-700 px-3 py-3 rounded-xl font-bold flex flex-col items-center justify-center gap-2 hover:bg-slate-50 transition-all text-[10px] cursor-pointer shadow-sm">
                <Upload className="w-4 h-4 text-indigo-600" />
                Import Settings
                <input type="file" accept=".json" className="hidden" onChange={onRestoreSettings} />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-8 border-t border-slate-100 pt-6">
          <div className="bg-slate-50 border border-slate-200 p-5 rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-800 text-sm">បញ្ជីឈ្មោះគូពេទ្យដែលបានលាក់ (Hidden Smart Search)</h4>
                <p className="text-xs text-slate-500 mt-1">ឈ្មោះគូពេទ្យទាំងនេះនឹងមិនបង្ហាញក្នុងតារាង Suggestion ពេលវាយបញ្ចូលឡើយ។</p>
              </div>
              {hiddenDoctors.length > 0 && (
                <button 
                  onClick={() => confirm('ទាញយកឈ្មោះពេទ្យទាំងអស់មកវិញ?') && setHiddenDoctors?.([])}
                  className="bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-slate-300 transition-colors"
                >
                  បង្ហាញទាំងអស់វិញ
                </button>
              )}
            </div>
            
            {hiddenDoctors.length === 0 ? (
              <p className="text-sm text-slate-400 italic">មិនមានឈ្មោះពេទ្យដែលត្រូវលាក់ទេ។</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {hiddenDoctors.map(name => (
                  <div key={name} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm flex items-center gap-2">
                    <span className="font-medium text-slate-700 capitalize">{name}</span>
                    <button 
                      onClick={() => setHiddenDoctors?.(prev => prev.filter(n => n !== name))}
                      className="text-slate-400 hover:text-red-600 hover:bg-red-50 p-1 rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {currentUser?.role === 'Administrator' && (
          <div className="mt-8 border-t-2 border-red-100 pt-8">
            <div className="bg-red-50 border border-red-100 p-6 rounded-2xl">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center text-red-600 shrink-0">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1">
                  <h4 className="font-black text-red-900 text-lg uppercase tracking-tight">Danger Zone</h4>
                  <p className="text-sm text-red-600 font-medium mt-1">
                    The actions below are permanent and cannot be undone. Always backup your data first.
                  </p>
                  
                  <div className="mt-6">
                    {wipeConfirm === 0 ? (
                      <button
                        onClick={() => setWipeConfirm(1)}
                        className="bg-red-600 text-white px-6 py-3 rounded-xl font-black text-sm hover:bg-red-700 transition-all shadow-lg shadow-red-200 uppercase tracking-widest flex items-center gap-2"
                      >
                        <Trash2 className="w-4 h-4" />
                        Wipe Out All Data
                      </button>
                    ) : wipeConfirm === 1 ? (
                      <div className="space-y-4">
                        <p className="text-sm font-bold text-red-700 bg-white p-3 rounded-lg border border-red-200">
                          តើលោកអ្នកពិតជាចង់លុបទិន្នន័យ (Invoices & Settlements) ទាំងអស់មែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់ថយក្រោយវិញបានទេ។
                        </p>
                        <div className="flex gap-3">
                          <button
                            onClick={() => setWipeConfirm(2)}
                            className="bg-red-700 text-white px-6 py-2.5 rounded-xl font-bold text-xs hover:bg-red-800 transition-all uppercase"
                          >
                            I understand, proceed
                          </button>
                          <button
                            onClick={() => setWipeConfirm(0)}
                            className="bg-slate-200 text-slate-700 px-6 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-300 transition-all uppercase"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <p className="text-sm font-black text-red-900 bg-red-100 p-4 rounded-lg border-2 border-red-600 animate-pulse">
                          FINAL WARNING: Clicking below will PERMANENTLY ERASE everything.
                        </p>
                        <div className="flex gap-3">
                          <button
                            onClick={() => {
                              onWipeData?.();
                              setWipeConfirm(0);
                            }}
                            className="bg-red-900 text-white px-8 py-3 rounded-xl font-black text-sm hover:bg-black transition-all uppercase tracking-widest"
                          >
                            CONFIRM WIPE OUT
                          </button>
                          <button
                            onClick={() => setWipeConfirm(0)}
                            className="bg-white border-2 border-slate-200 text-slate-800 px-6 py-3 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all uppercase"
                          >
                            Aborted
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsServices({ services, setServices }: { services: ServiceConfig[], setServices: React.Dispatch<React.SetStateAction<ServiceConfig[]>> }) {
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editServiceName, setEditServiceName] = useState('');
  const [editServiceExRate, setEditServiceExRate] = useState('');

  const handleAddService = () => {
    setServices([...services, { id: Math.random().toString(36).substr(2, 9), name: 'New Service', prestations: [] }]);
  };

  const handleRemoveService = (id: string) => {
    if (confirm('Are you sure you want to remove this service completely?')) {
      setServices(services.filter(s => s.id !== id));
    }
  };

  const handleAddPrestation = (serviceId: string) => {
    setServices(services.map(s => {
      if (s.id === serviceId) {
        return { ...s, prestations: [...s.prestations, { id: Math.random().toString(36).substr(2, 9), name: 'New Prestation', priceUsd: 0 }] };
      }
      return s;
    }));
  };

  const handleUpdatePrestation = (serviceId: string, prestationId: string, field: keyof PrestationConfig, value: any) => {
    setServices(services.map(s => {
      if (s.id === serviceId) {
        return {
          ...s,
          prestations: s.prestations.map(p => p.id === prestationId ? { ...p, [field]: value } : p)
        };
      }
      return s;
    }));
  };

  const handleRemovePrestation = (serviceId: string, prestationId: string) => {
    setServices(services.map(s => {
      if (s.id === serviceId) {
        return {
          ...s,
          prestations: s.prestations.filter(p => p.id !== prestationId)
        };
      }
      return s;
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-800">Manage Services & Prestations</h3>
        <button onClick={handleAddService} className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm justify-center font-bold flex items-center gap-2 hover:bg-blue-700">
          <PlusCircle className="w-4 h-4" /> Add Service
        </button>
      </div>

      {services.map(service => (
        <div key={service.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="bg-slate-50 px-6 py-4 flex items-center justify-between border-b border-slate-100">
            {editingServiceId === service.id ? (
              <div className="flex items-center gap-2 w-full md:w-3/4">
                <input 
                  autoFocus
                  className="border border-slate-300 rounded-lg px-3 py-1.5 flex-1 text-sm font-bold text-slate-800 outline-none focus:border-blue-500" 
                  value={editServiceName} 
                  onChange={e => setEditServiceName(e.target.value)} 
                  placeholder="Service Name"
                />
                <input 
                  type="number"
                  placeholder="Custom Ex. Rate"
                  className="border border-slate-300 rounded-lg px-3 py-1.5 w-40 text-sm text-slate-800 outline-none focus:border-blue-500"
                  value={editServiceExRate}
                  onChange={e => setEditServiceExRate(e.target.value)}
                />
                <button onClick={() => {
                  setServices(services.map(s => s.id === service.id ? { ...s, name: editServiceName, exchangeRate: editServiceExRate ? parseInt(editServiceExRate, 10) : undefined } : s));
                  setEditingServiceId(null);
                }} className="bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-sm font-bold shadow-sm">Save</button>
                <button onClick={() => setEditingServiceId(null)} className="bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-sm font-bold shadow-sm">Cancel</button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <h4 className="text-lg font-bold text-slate-800">{service.name}</h4>
                {service.exchangeRate ? (
                  <span className="bg-orange-100 text-orange-700 text-[11px] font-bold px-2.5 py-0.5 rounded-md border border-orange-200 shadow-sm" title="Custom Exchange Rate">
                    {service.exchangeRate}៛ / $
                  </span>
                ) : (
                  <span className="bg-slate-100 text-slate-500 text-[11px] font-bold px-2.5 py-0.5 rounded-md border border-slate-200 shadow-sm" title="Default Exchange Rate is applied">
                    Default ៛ / $
                  </span>
                )}
                <button onClick={() => { 
                  setEditingServiceId(service.id); 
                  setEditServiceName(service.name); 
                  setEditServiceExRate(service.exchangeRate ? service.exchangeRate.toString() : '');
                }} className="text-slate-400 hover:text-blue-600"><Edit2 className="w-4 h-4" /></button>
              </div>
            )}
            
            <button onClick={() => handleRemoveService(service.id)} className="text-slate-400 hover:text-red-600">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          
          <div className="p-6">
            <div className="space-y-3">
              {service.prestations.length > 0 ? (
                service.prestations.map(p => (
                  <div key={p.id} className="flex flex-wrap md:flex-nowrap items-center gap-3 bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <div className="flex-1 min-w-[200px]">
                      <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Prestation Name</label>
                      <input 
                        type="text" 
                        value={p.name} 
                        onChange={e => handleUpdatePrestation(service.id, p.id, 'name', e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400"
                      />
                    </div>
                    <div className="w-32">
                      <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Price (USD)</label>
                      <input 
                        type="number" 
                        step="0.01"
                        value={p.priceUsd} 
                        onChange={e => handleUpdatePrestation(service.id, p.id, 'priceUsd', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400"
                      />
                    </div>
                    <div className="pt-5">
                      <button onClick={() => handleRemovePrestation(service.id, p.id)} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-sm text-slate-500 italic">No prestations defined for this service.</div>
              )}
              
              <button 
                onClick={() => handleAddPrestation(service.id)}
                className="w-full py-3 border-2 border-dashed border-slate-200 rounded-xl text-slate-500 font-bold hover:border-blue-400 hover:text-blue-500 hover:bg-blue-50/50 transition-all flex items-center justify-center gap-2 mt-4"
              >
                <PlusCircle className="w-4 h-4" /> Add Prestation
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { PaymentRestriction, ServiceConfig } from '../types/settings';
import { Plus, Trash2, ShieldAlert, Check, X, AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';

interface PaymentRestrictionsSettingsProps {
  restrictions: PaymentRestriction[];
  setRestrictions: (restrictions: PaymentRestriction[]) => void;
  services: ServiceConfig[];
  paymentTypes?: string[];
}

export const PaymentRestrictionsSettings: React.FC<PaymentRestrictionsSettingsProps> = ({ 
  restrictions, 
  setRestrictions,
  services,
  paymentTypes = ["បង់ពេញថ្លៃ", "បសស", "មូលនិធិ", "លើកលែង"]
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<PaymentRestriction>>({});

  const availableTriggerNames = useMemo(() => {
    const list: string[] = [];
    services.forEach(s => {
      list.push(s.name);
      s.prestations.forEach(p => {
        if (!list.includes(p.name)) list.push(p.name);
      });
    });
    return list.sort();
  }, [services]);

  const PAYMENT_TYPES = paymentTypes;

  const handleAdd = () => {
    const newR: PaymentRestriction = {
      id: Date.now().toString(),
      label: 'New Restriction',
      triggerNames: [],
      disabledPaymentTypes: []
    };
    setRestrictions([...restrictions, newR]);
    setEditingId(newR.id);
    setFormData(newR);
  };

  const handleSave = () => {
    if (!editingId) return;
    setRestrictions(restrictions.map(r => r.id === editingId ? { ...r, ...formData } as PaymentRestriction : r));
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    setRestrictions(restrictions.filter(r => r.id !== id));
  };

  const toggleTrigger = (name: string) => {
    const current = formData.triggerNames || [];
    if (current.includes(name)) {
      setFormData({ ...formData, triggerNames: current.filter(n => n !== name) });
    } else {
      setFormData({ ...formData, triggerNames: [...current, name] });
    }
  };

  const togglePaymentType = (type: string) => {
    const current = formData.disabledPaymentTypes || [];
    if (current.includes(type)) {
      setFormData({ ...formData, disabledPaymentTypes: current.filter(t => t !== type) });
    } else {
      setFormData({ ...formData, disabledPaymentTypes: [...current, type] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <ShieldAlert className="text-blue-500" />
            Payment Type Restrictions
          </h2>
          <p className="text-slate-500 text-xs">Define which payment types are disallowed for specific services.</p>
        </div>
        <button 
          onClick={handleAdd}
          className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-800 transition-all shadow-lg active:scale-95"
        >
          <Plus size={14} />
          Add Rule
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {restrictions.map(r => (
          <div key={r.id} className={cn(
            "p-5 rounded-2xl border transition-all",
            editingId === r.id ? "bg-white border-blue-200 shadow-xl ring-4 ring-blue-50" : "bg-white border-slate-200 hover:border-slate-300"
          )}>
            {editingId === r.id ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="text-[10px] font-black uppercase text-slate-400 mb-1 block">Rule Label</label>
                    <input 
                      type="text"
                      value={formData.label || ''}
                      onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-100 outline-none font-bold"
                      placeholder="e.g. Cosmetic Services Only Full Pay"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-black uppercase text-slate-400 mb-1 block">Triggers (Services/Prestations)</label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {(formData.triggerNames || []).map(tn => (
                        <span key={tn} className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 text-blue-700 rounded-lg text-xs font-bold">
                          {tn}
                          <button onClick={() => toggleTrigger(tn)} className="hover:text-blue-900">
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                      {(formData.triggerNames || []).length === 0 && (
                        <span className="text-slate-400 text-xs italic">Select at least one trigger...</span>
                      )}
                    </div>
                    <div className="max-h-40 overflow-y-auto p-3 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px]">
                       {availableTriggerNames.map(name => (
                         <label key={name} className="flex items-center gap-2 p-1 hover:bg-white rounded cursor-pointer">
                            <input 
                              type="checkbox" 
                              checked={(formData.triggerNames || []).includes(name)}
                              onChange={() => toggleTrigger(name)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500" 
                            />
                            <span className={cn((formData.triggerNames || []).includes(name) ? "font-bold text-slate-900" : "text-slate-600")}>{name}</span>
                         </label>
                       ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-black uppercase text-slate-400 mb-1 block underline decoration-red-200 underline-offset-4">Disabled Payment Types</label>
                    <div className="flex flex-wrap gap-3 p-4 bg-red-50/50 border border-red-100 rounded-xl mt-1">
                      {PAYMENT_TYPES.map(type => (
                        <label key={type} className="flex items-center gap-2 cursor-pointer group">
                           <input 
                              type="checkbox" 
                              checked={(formData.disabledPaymentTypes || []).includes(type)}
                              onChange={() => togglePaymentType(type)}
                              className="rounded border-red-300 text-red-600 focus:ring-red-500" 
                            />
                            <span className={cn(
                              "text-xs font-black uppercase tracking-wider transition-colors",
                              (formData.disabledPaymentTypes || []).includes(type) ? "text-red-700" : "text-slate-400 group-hover:text-slate-600"
                            )}>
                              {type}
                            </span>
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-slate-400 flex items-center gap-1">
                      <AlertTriangle size={10} className="text-amber-500" />
                      Checking a box will <strong>prevent</strong> users from selecting that payment type if a trigger service is added.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                  <button 
                    onClick={() => setEditingId(null)}
                    className="px-4 py-2 text-slate-500 font-bold text-xs uppercase tracking-widest hover:text-slate-700"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handleSave}
                    className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white font-black text-xs uppercase tracking-widest rounded-xl hover:bg-blue-700 transition-all shadow-lg active:scale-95"
                  >
                    <Check size={14} />
                    Save Rule
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-start gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-slate-900 group-hover:text-blue-600 transition-colors">{r.label}</h3>
                    <div className="h-1 w-1 rounded-full bg-slate-300" />
                    <span className="text-[10px] text-slate-400 font-mono italic">{r.id}</span>
                  </div>
                  
                  <div className="flex flex-wrap gap-1.5">
                    {r.triggerNames.map(tn => (
                      <span key={tn} className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-bold">
                        {tn}
                      </span>
                    ))}
                    {r.triggerNames.length === 0 && <span className="text-red-400 text-[10px] italic">No triggers defined</span>}
                  </div>

                  <div className="flex items-center gap-2 mt-3">
                    <span className="text-[10px] font-black uppercase text-slate-400">Blocks:</span>
                    <div className="flex gap-2">
                       {r.disabledPaymentTypes.map(type => (
                         <span key={type} className="px-2 py-0.5 bg-red-50 text-red-700 rounded-md text-[10px] font-black uppercase tracking-wider border border-red-100">
                           {type}
                         </span>
                       ))}
                       {r.disabledPaymentTypes.length === 0 && <span className="text-slate-300 text-[10px]">None</span>}
                    </div>
                  </div>
                </div>

                <div className="flex gap-1">
                  <button 
                    onClick={() => {
                      setEditingId(r.id);
                      setFormData(r);
                    }}
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                  >
                    Edit
                  </button>
                  <button 
                    onClick={() => handleDelete(r.id)}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

        {restrictions.length === 0 && (
          <div className="py-12 border-2 border-dashed border-slate-200 rounded-3xl flex flex-col items-center justify-center text-slate-400 bg-slate-50/50">
            <ShieldAlert size={48} className="mb-4 opacity-20" />
            <p className="font-bold">No payment restrictions configured</p>
            <p className="text-xs">Rules will automatically enforce payment type selections based on services.</p>
            <button 
              onClick={handleAdd}
              className="mt-6 px-6 py-2 bg-white border border-slate-200 text-slate-900 font-black text-[10px] uppercase tracking-widest rounded-xl hover:border-slate-900 transition-all"
            >
              Configure First Rule
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

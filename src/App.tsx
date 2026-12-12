import React, { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  ReceiptText,
  PlusCircle,
  Printer,
  X,
  Trash2,
  Check,
  Search,
  FileText,
  Menu,
  ChevronRight,
  LogOut,
  Lock,
  User as UserIcon,
  UserCircle2,
  Banknote,
  CreditCard,
  CloudUpload,
  RefreshCw,
  FileSpreadsheet,
  Settings as SettingsIcon,
  Download,
  Upload,
  Monitor,
  Smartphone,
  CheckCheck,
  CheckCircle2,
  Wallet,
  Clock,
  History,
  Edit,
  Crown,
  ShieldAlert,
  AlertCircle,
  FileDown,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { format, isValid, parseISO, startOfDay, endOfDay, parse } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { cn } from "./lib/utils";
import { 
  formatCurrency, 
  getInvoiceBalance, 
  getInvoicePaidAmount, 
  usdToKhr,
  distributeBulkPayment,
  CAMBODIA_TZ,
  getCurrentCambodiaDate,
  getCambodiaNowStr,
  calculateTotal
} from "./lib/billingUtils";
import { Invoice, InvoiceItem, Settlement, Patient } from "./types/billing";
import { PatientSearch } from "./components/PatientSearch";
import { HospitalPatientLookup } from "./components/HospitalPatientLookup";
import { User } from "./types/auth";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";
import { LayoutDesigner, defaultElements } from "./components/LayoutDesigner";
import { PrintInvoice } from "./components/PrintInvoice";
import { ReportsView } from "./components/ReportsView";
import { RawAuditReport } from "./components/RawAuditReport";
import { useSettings } from "./hooks/useSettings";
import { UserManagement } from "./components/UserManagement";
import { AdminSettings } from "./components/AdminSettings";
import { ArchiveReportPrint } from "./components/ArchiveReportPrint";
import { PrestationSearch } from "./components/PrestationSearch";

import { collection, onSnapshot, doc, getDoc, setDoc, deleteDoc, writeBatch } from "firebase/firestore";
import { db, auth, handleFirestoreError, OperationType } from "./lib/firebase";
import { GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";

const CT_SCAN_STANDBY_OPTIONS = [
  "លោក អាន ឡាយ, 096 642 5666",
  "លោក ប៊ុន ហុកឡាយ, 098 504 251",
  "លោក ខាន់ សុខណា, 016 800 590",
  "លោក ជុន ហេងឡុង, 015 445 964",
];

const isCtScanStandbyService = (items?: InvoiceItem[]) =>
  Boolean(
    items?.some((item) => {
      const serviceName = (item.service || "").trim();
      return (
        serviceName === "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន" ||
        serviceName === "ផ្នែកអេកូសាស្រ្ត/ផ្នែកវិទ្យាសាស្រ្ត/ស្កែន" ||
        (serviceName.includes("ផ្នែកអេកូ") && serviceName.includes("ស្កែន"))
      );
    })
  );

// --- Helpers ---
const robustParseDate = (dateInput: any): Date | null => {
  if (!dateInput) return null;
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;
  
  // Remove leading apostrophe which might be added for Excel/Sheets
  let str = String(dateInput).trim();
  if (str.startsWith("'")) {
    str = str.substring(1);
  }
  
  if (!str) return null;

  try {
    // Try to rely on native ISO parsing first to preserve proper local timezone offset
    if (str.includes('-') && str.includes('T')) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        // Shift time by 7 hours to align with Cambodia timezone (where the spreadsheet likely is)
        const cambodiaTime = d.getTime() + (7 * 60 * 60 * 1000);
        const camDate = new Date(cambodiaTime);
        const year = camDate.getUTCFullYear();
        const month = camDate.getUTCMonth();
        const date = camDate.getUTCDate();
        const hours = camDate.getUTCHours();
        const minutes = camDate.getUTCMinutes();
        const seconds = camDate.getUTCSeconds();
        const ms = camDate.getUTCMilliseconds();
        return new Date(year, month, date, hours, minutes, seconds, ms);
      }
    }

    if (str.includes('/')) {
      const parts = str.split('/');
      if (parts.length === 3) {
        let d = new Date(str);
        if (parts[2].length === 4) {
          d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
        } else if (parts[0].length === 4) {
          d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        }
        if (!isNaN(d.getTime())) return d;
      }
    }
  
    if (/^\d+$/.test(str)) {
      const num = Number(str);
      if (num > 10000 && num < 100000) {
        return new Date((num - 25569) * 86400 * 1000); // Excel
      }
      const d = new Date(num);
      if (!isNaN(d.getTime())) return d;
    }
    
    // Add ISO-like processing before native Date fallback
    if (str.includes('-')) {
       // Only if it doesn't include T, parsing fallback
       const isoParts = str.split('T')[0].split('-');
       if (isoParts.length === 3) {
         if (isoParts[0].length === 4) {
            const d = new Date(Number(isoParts[0]), Number(isoParts[1]) - 1, Number(isoParts[2]));
            if (!isNaN(d.getTime())) return d;
         }
       }
    }

    const native = new Date(str);
    if (!isNaN(native.getTime())) return native;
  } catch(e) {
    console.error("robustParseDate error for", dateInput, e);
  }

  return null;
};

const safeFormatDate = (dateStr: any, formatStr: string) => {
  if (!dateStr) return "N/A";
  try {
    const d = robustParseDate(dateStr);
    if (!d || !isValid(d)) return "N/A";
    return format(d, formatStr);
  } catch (e) {
    return "N/A";
  }
};

// --- Auth Data Removed (moved to useSettings hook) ---

// --- Mock Data ---

// --- Components ---

const SidebarItem = ({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: any;
  label: string;
  active?: boolean;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    className={cn(
      "w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all duration-300 group text-left relative overflow-hidden",
      active
        ? "bg-slate-900 text-white shadow-xl shadow-slate-200"
        : "text-slate-500 hover:bg-slate-50 hover:text-slate-900 border border-transparent hover:border-slate-100",
    )}
  >
    <div className={cn(
      "w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-300",
      active ? "bg-blue-600 shadow-lg shadow-blue-500/20" : "bg-slate-50 text-slate-400 group-hover:bg-white group-hover:text-blue-500"
    )}>
      <Icon
        className={cn(
          "w-4 h-4 transition-transform group-active:scale-90",
          active ? "text-white" : "inherit",
        )}
      />
    </div>
    <span className={cn(
      "font-bold text-sm tracking-tight",
      active ? "text-white" : "text-slate-600"
    )}>{label}</span>
    {active && (
      <motion.div
        layoutId="activeInd"
        className="ml-auto w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)]"
      />
    )}
  </button>
);

const Card = ({
  children,
  className,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
}) => (
  <div
    className={cn(
      "bg-white rounded-3xl border border-slate-200/60 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.07),0_10px_30px_-15px_rgba(0,0,0,0.03)]",
      className,
      !className?.includes("overflow-hidden") && "overflow-visible",
    )}
  >
    {title && (
      <div className="px-8 py-5 border-b border-slate-50/50">
        <h3 className="text-lg font-bold text-slate-900 font-display tracking-tight">{title}</h3>
      </div>
    )}
    <div className="p-8">{children}</div>
  </div>
);

const StatCard = ({
  title,
  value,
  subValue,
  icon: Icon,
  color,
}: {
  title: string;
  value: string;
  subValue?: string;
  icon: any;
  color: string;
}) => (
  <Card className="relative overflow-hidden group hover:shadow-xl hover:shadow-slate-200/30 transition-all duration-500 border-none bg-linear-to-br from-white to-slate-50/50 ring-1 ring-slate-100">
    <div
      className={cn(
        "absolute -top-4 -right-4 p-8 opacity-[0.03] transition-all duration-700 group-hover:scale-125 group-hover:opacity-[0.08] group-hover:-rotate-12",
        color,
      )}
    >
      <Icon className="w-24 h-24" />
    </div>
    <div className="flex flex-col gap-1.5 relative z-10">
      <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">
        {title}
      </span>
      <span className="text-3xl font-bold text-slate-900 font-display tracking-tight">{value}</span>
      {subValue && (
        <span className="text-xs text-slate-400 font-medium bg-slate-100/50 w-fit px-2 py-0.5 rounded-full mt-1">
          {subValue}
        </span>
      )}
    </div>
  </Card>
);

const EXTENSIONS = ["CE", "MED", "REA", "CH", "GO", "PED", "BLOC", "ស្កែនក្រៅ"];

const MultiSelectDropdown = ({
  label,
  options,
  selected,
  onChange,
  placeholder = "Select...",
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (vals: string[]) => void;
  placeholder?: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const containerRef = React.useRef<HTMLDivElement>(null);

  // Filter to remove duplicates if any to avoid key collision
  const uniqueOptions = useMemo(() => Array.from(new Set(options)), [options]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleOption = (option: string) => {
    if (selected.includes(option)) {
      onChange(selected.filter((item) => item !== option));
    } else {
      onChange([...selected, option]);
    }
  };

  const filteredOptions = uniqueOptions.filter((opt) =>
    opt.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="space-y-2 relative" ref={containerRef}>
      <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">
        {label}
      </label>
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl outline-none ring-offset-0 focus-within:ring-4 focus-within:ring-blue-50 transition-all text-sm font-medium cursor-pointer flex justify-between items-center min-h-[46px]"
      >
        <span className="truncate italic">
          {selected.length === 0 ? placeholder : `${selected.length} Selected`}
        </span>
        <ChevronRight
          className={cn(
            "w-4 h-4 transition-transform text-slate-400",
            isOpen && "rotate-90",
          )}
        />
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-50 mt-1 w-full bg-white border border-slate-100 rounded-xl shadow-xl max-h-80 overflow-hidden flex flex-col"
          >
            <div className="p-2 border-b border-slate-50">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-100 rounded-lg outline-none text-xs font-medium"
                />
              </div>
            </div>
            <div className="overflow-y-auto p-2 space-y-1 flex-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400 italic">
                  No items found
                </div>
              ) : (
                filteredOptions.map((option, idx) => (
                  <div
                    key={`${option}-${idx}`}
                    onClick={() => toggleOption(option)}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors text-sm font-medium",
                      selected.includes(option)
                        ? "bg-blue-50 text-blue-700"
                        : "hover:bg-slate-50 text-slate-600",
                    )}
                  >
                    <div
                      className={cn(
                        "w-4 h-4 rounded border flex items-center justify-center transition-colors",
                        selected.includes(option)
                          ? "bg-blue-600 border-blue-600"
                          : "border-slate-300",
                      )}
                    >
                      {selected.includes(option) && (
                        <CheckCheck className="w-3 h-3 text-white" />
                      )}
                    </div>
                    <span className="truncate">{option}</span>
                  </div>
                ))
              )}
            </div>
            {selected.length > 0 && (
              <div className="p-2 border-t border-slate-50 bg-slate-50/50">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange([]);
                  }}
                  className="w-full py-1.5 text-[10px] font-bold text-red-500 uppercase hover:text-red-600 transition-colors"
                >
                  Clear Selection
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const DoctorSearch = ({
  value,
  ext,
  onChange,
  onExtChange,
  hideExtensions = false,
  suggestions = [],
  hiddenDoctors = [],
  onHideDoctor,
  canRemove = false,
}: {
  value: string;
  ext?: string;
  onChange: (val: string) => void;
  onExtChange: (val: string) => void;
  hideExtensions?: boolean;
  suggestions?: { name: string; ext: string }[];
  hiddenDoctors?: string[];
  onHideDoctor?: (name: string) => void;
  canRemove?: boolean;
}) => {
  const [query, setQuery] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeExt, setActiveExt] = useState<string | null>(ext || null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    if (hideExtensions) {
      setActiveExt(null);
      if (ext !== "") onExtChange("");
    } else {
      setActiveExt(ext || null);
    }
  }, [ext, hideExtensions, onExtChange]);

  const allDoctors = useMemo(() => {
    return suggestions.sort((a: any, b: any) => a.name.localeCompare(b.name));
  }, [suggestions]);

  const filtered = allDoctors.filter((d) => {
    if (hiddenDoctors.includes(d.name.toLowerCase().trim())) return false;
    const matchesQuery = d.name.toLowerCase().includes(query.toLowerCase());
    const matchesExt = !activeExt || d.ext === activeExt || d.ext === "";
    return matchesQuery && (hideExtensions ? true : matchesExt);
  });

  return (
    <div className="space-y-3">
      {!hideExtensions && (
        <div className="flex flex-wrap gap-2">
          {EXTENSIONS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                const newExt = activeExt === e ? "" : e;
                setActiveExt(newExt || null);
                onExtChange(newExt);
              }}
              className={cn(
                "px-3 py-1 rounded-lg text-xs font-bold transition-all border",
                activeExt === e
                  ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-100"
                  : "bg-white border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-600",
              )}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        <div className="relative group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
          <input
            type="text"
            value={query}
            onFocus={() => setIsOpen(true)}
            onBlur={() => setTimeout(() => setIsOpen(false), 200)}
            onChange={(e) => {
              setQuery(e.target.value);
              onChange(e.target.value);
            }}
            placeholder="Search doctor name..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all"
          />
        </div>
        <AnimatePresence>
          {isOpen && filtered.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              className="absolute z-50 w-full mt-2 bg-white border border-slate-100 rounded-xl shadow-xl max-h-48 overflow-y-auto"
            >
              {filtered.map((d, i) => (
                <div
                  key={`${d.name}-${d.ext}-${i}`}
                  className="w-full text-left px-4 py-2 hover:bg-blue-50 text-sm font-medium text-slate-700 border-b border-slate-50 last:border-0 transition-colors flex items-center justify-between cursor-pointer"
                >
                  <div
                    className="flex items-center gap-2 overflow-hidden flex-1 py-1"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setQuery(d.name);
                      onChange(d.name);
                      if (d.ext) {
                        onExtChange(d.ext);
                      } else if (!activeExt) {
                        onExtChange("");
                      }
                      setIsOpen(false);
                    }}
                  >
                    <span className="truncate">{d.name}</span>
                    {d.type === "history" && (
                      <span className="text-[8px] bg-slate-100 text-slate-400 px-1 rounded border border-slate-200">
                        History
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500 font-bold shrink-0">
                      {d.ext}
                    </span>
                    {canRemove && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          if (onHideDoctor) {
                            onHideDoctor(d.name.toLowerCase().trim());
                          }
                        }}
                        className="p-1 px-[5px] text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"
                        title="Remove from suggestions"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

const GoogleAuthGate = () => {
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError("");
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      // Let the onAuthStateChanged listener pick this up!
    } catch (err: any) {
      if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/user-cancelled' && err.code !== 'auth/cancelled-popup-request') {
        console.error("Login Error:", err);
        setError("បរាជ័យក្នុងការចូល (Login Failed): " + err.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-8 border border-slate-100 flex flex-col items-center">
        <div className="w-20 h-20 bg-blue-100 rounded-full flex items-center justify-center mb-6">
          <Lock className="w-10 h-10 text-blue-600" />
        </div>
        <h2 className="text-3xl font-black text-slate-900 mb-2 font-display">Secure Entry</h2>
        <p className="text-slate-500 text-center mb-8 font-medium">
          Please authorize your Google account to access the system.
        </p>

        {error && (
          <div className="w-full mb-6 p-4 rounded-xl bg-red-50 text-red-600 text-sm font-bold border border-red-100">
            {error}
          </div>
        )}

        <button
          onClick={handleGoogleLogin}
          disabled={isLoading}
          className="w-full bg-white border-2 border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 font-bold py-4 px-6 rounded-2xl transition-all active:scale-[0.98] flex items-center justify-center gap-3 relative overflow-hidden"
        >
          {isLoading ? (
             <span className="animate-pulse">កំពុងភ្ជាប់...</span>
          ) : (
            <>
              <svg className="w-6 h-6" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
              <span>Authorize with Google</span>
            </>
          )}
        </button>
        <p className="mt-6 text-xs text-slate-400 font-medium">SECURED BY GOOGLE CLOUD</p>
      </div>
    </div>
  );
};

const CashierLocalLogin = ({
  onLogin,
  users,
}: {
  onLogin: (user: User) => void;
  users: User[];
}) => {
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [password, setPassword] = useState("");

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    
    setError("");
    setIsLoading(true);

    if (!password) {
      setError("សូមបញ្ចូលពាក្យសម្ងាត់ (Please enter password).");
      setIsLoading(false);
      return;
    }

    try {
      await new Promise(r => setTimeout(r, 400));
      if (selectedUser.password === password) {
        onLogin(selectedUser);
      } else {
        throw new Error("លេខសម្ងាត់មិនត្រឹមត្រូវ (Invalid password).");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOutOfGoogle = () => {
    auth.signOut();
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="text-center">
          <div className="mx-auto w-24 h-24 bg-blue-100 rounded-3xl flex items-center justify-center mb-6 shadow-sm">
            <UserCircle2 className="w-12 h-12 text-blue-600" />
          </div>
          <h2 className="text-4xl font-extrabold text-slate-900 tracking-tight mb-3">
            {selectedUser ? "Verify Identity" : "Select Cashier"}
          </h2>
          <p className="text-slate-500 font-medium text-base md:text-lg">
            {selectedUser ? `Enter password for ${selectedUser.name}` : "Please choose your account to continue."}
          </p>
        </div>

        <div className="mt-10 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white py-10 px-8 shadow-2xl rounded-3xl border border-slate-100 md:w-[480px] mx-auto">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6 p-4 rounded-xl bg-red-50 text-red-700 text-sm border border-red-200 flex items-start gap-3"
              >
                <X className="w-5 h-5 flex-shrink-0 mt-0.5" />
                {error}
              </motion.div>
            )}

            {!selectedUser ? (
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-200">
                {users.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => setSelectedUser(u)}
                    className="w-full group flex items-center gap-4 p-4 rounded-2xl border-2 border-slate-100 hover:border-blue-500 hover:bg-blue-50 transition-all text-left"
                  >
                    <div className="w-12 h-12 bg-slate-100 group-hover:bg-blue-100 rounded-xl flex items-center justify-center text-slate-500 group-hover:text-blue-600 transition-colors">
                      <UserCircle2 className="w-7 h-7" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-sm text-slate-500 font-medium">{u.role}</div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-500 ml-auto transition-colors" />
                  </button>
                ))}
              </div>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-6">
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-100 mb-6">
                   <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                      <UserCircle2 className="w-7 h-7" />
                   </div>
                   <div className="flex-grow">
                      <div className="font-bold text-slate-900">{selectedUser.name}</div>
                      <div className="text-sm text-slate-500 font-medium">{selectedUser.role}</div>
                   </div>
                   <button 
                     type="button"
                     onClick={() => { setSelectedUser(null); setPassword(""); setError(""); }}
                     className="text-xs font-bold text-blue-600 hover:underline"
                   >
                     Change
                   </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">ពាក្យសម្ងាត់ (Password)</label>
                  <input
                    type="password"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-5 py-4 rounded-xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all font-medium text-slate-900"
                    placeholder="បញ្ចូលពាក្យសម្ងាត់..."
                    disabled={isLoading}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold py-4 px-6 rounded-2xl transition-all active:scale-[0.98] text-lg flex items-center justify-center gap-3"
                >
                  {isLoading ? <span className="animate-pulse">កំពុងផ្ទៀងផ្ទាត់...</span> : "បន្តទៅមុខ (Login)"}
                </button>
              </form>
            )}
            
            <div className="mt-8 text-center border-t border-slate-100 pt-6">
               <button 
                 type="button" 
                 onClick={handleSignOutOfGoogle} 
                 className="text-slate-400 hover:text-slate-600 text-sm font-medium transition-colors cursor-pointer"
               >
                 Switch Google Account
               </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const PaymentTypeSelector = ({
  value,
  onChange,
  disabledOptions,
  paymentTypes = ["បង់ពេញថ្លៃ", "បសស", "មូលនិធិ", "លើកលែង"],
}: {
  value: string;
  onChange: (val: any) => void;
  disabledOptions: string[];
  paymentTypes?: string[];
}) => {
  const options = paymentTypes.map(type => ({
    id: type,
    label: type,
    icon: (type === "បង់ពេញថ្លៃ" || type === "Cash") ? Banknote : CreditCard
  }));

  return (
    <div className="space-y-3">
      <label className="text-sm font-bold text-slate-700">
        ប្រភេទនៃការទូទាត់ (Type of Payment)
      </label>
      <div className="flex flex-wrap gap-3">
        {options.map((opt) => {
          const isDisabled = disabledOptions.includes(opt.id);
          const isSelected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={isDisabled}
              onClick={() => onChange(opt.id)}
              className={cn(
                "flex-[1_1_45%] sm:flex-[1_1_20%] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border-2 transition-all font-khmer shadow-sm whitespace-nowrap",
                isSelected
                  ? "bg-blue-50 border-blue-600 text-blue-600 ring-2 ring-blue-100"
                  : "bg-white border-slate-200 text-slate-600 hover:border-slate-300",
                isDisabled &&
                  "opacity-40 grayscale cursor-not-allowed border-slate-100 bg-slate-50 shadow-none",
              )}
            >
              <opt.icon
                className={cn(
                  "w-4 h-4 shrink-0",
                  isSelected ? "text-blue-600" : "text-slate-400",
                )}
              />
              <span className="text-sm font-bold">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default function App() {
  const {
    users,
    setUsers,
    services,
    setServices,
    doctors,
    setDoctors,
    layout,
    setLayout,
    hiddenDoctors,
    setHiddenDoctors,
    paymentRestrictions,
    setPaymentRestrictions,
    paymentTypes,
    setPaymentTypes,
    googleScriptUrl,
    setGoogleScriptUrl,
    settlementScriptUrl,
    setSettlementScriptUrl,
    forceFetchSettings,
  } = useSettings();

  useEffect(() => {
    if (layout) {
      try {
        const parsed = JSON.parse(layout);
        if (Array.isArray(parsed)) {
          setPrintLayout(parsed);
        }
      } catch (e) {
        console.error("Failed to parse cloud layout", e);
      }
    }
  }, [layout]);

  const updateCloudLayout = (newLayout: any[]) => {
    setPrintLayout(newLayout);
    setLayout(JSON.stringify(newLayout));
  };

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem("billing_user");
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      console.error("Failed to load user from localStorage", e);
      return null;
    }
  });

  const [firebaseUser, setFirebaseUser] = useState<any>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(user => {
      setFirebaseUser(user);
      setFirebaseAuthReady(true);
      if (!user) {
        setCurrentUser(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem("billing_user", JSON.stringify(currentUser));
    } else {
      localStorage.removeItem("billing_user");
    }
  }, [currentUser]);

  // Sync currentUser with users list to get updated permissions/roles
  useEffect(() => {
    if (currentUser && users.length > 0) {
      const updatedSelf = users.find((u) => u.id === currentUser.id);
      if (updatedSelf) {
        const currentStr = JSON.stringify(currentUser);
        const updatedStr = JSON.stringify(updatedSelf);
        if (currentStr !== updatedStr) {
          setCurrentUser(updatedSelf);
        }
      }
    }
  }, [users, currentUser]);

  const [activeTab, setActiveTab] = useState<
    "invoices" | "new" | "summary" | "settings" | "layout" | "users"
  >("new");
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [printingInvoice, setPrintingInvoice] = useState<Invoice | null>(null);
  const [viewMode, setViewMode] = useState<"pc" | "mobile" | "tablet">("pc");
  
  const [invoicesPage, setInvoicesPage] = useState(1);
  const [invoicesPerPage, setInvoicesPerPage] = useState(50);

  // Auto-collapse sidebar in mobile view
  useEffect(() => {
    if (viewMode === "mobile") {
      setSidebarOpen(false);
    } else {
      setSidebarOpen(true);
    }
  }, [viewMode]);

  const [printLayout, setPrintLayout] = useState<any[]>(defaultElements);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [isSidebarOpen, setSidebarOpen] = useState(true);

  // --- Filtering State ---
  const [searchQuery, setSearchQuery] = useState("");
  const uniqueServices = useMemo(() => {
    const names = new Set<string>();
    services.forEach((s) => {
      if (s.name) names.add(s.name);
    });
    return Array.from(names).sort();
  }, [services]);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<string[]>([]);
  const [prestationFilter, setPrestationFilter] = useState<string[]>([]);
  const [serviceFilter, setServiceFilter] = useState<string[]>([]);
  const [cashierFilter, setCashierFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "pending" | "deleted">("active");

  const uniquePrestations = useMemo(() => {
    const names = new Set<string>();
    services.forEach((s) => {
      if (serviceFilter.length === 0 || serviceFilter.includes(s.name)) {
        s.prestations?.forEach((p) => {
          if (p.name) names.add(p.name);
        });
      }
    });
    return Array.from(names).sort();
  }, [services, serviceFilter]);

  const filteredInvoices = useMemo(() => {
    return invoices
      .filter((inv) => {
        if (statusFilter === "active") {
          if (inv.isDeleted || inv.pendingDeletion) return false;
        } else if (statusFilter === "pending") {
          if (!inv.pendingDeletion) return false;
        } else if (statusFilter === "deleted") {
          if (!inv.isDeleted) return false;
        }
        
        const matchesSearch =
          inv.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
          inv.patientId.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesExtension = true;
        const matchesCashier = !cashierFilter || inv.cashier === cashierFilter;

        const matchesPaymentType =
          paymentTypeFilter.length === 0 ||
          paymentTypeFilter.includes(inv.paymentType);
        const matchesPrestation =
          prestationFilter.length === 0 ||
          inv.items.some((item) => prestationFilter.includes(item.prestation));
        const matchesService =
          serviceFilter.length === 0 ||
          inv.items.some((item) => serviceFilter.includes(item.service));

        const invoiceDate = robustParseDate(inv.date);
        const invDateStr = invoiceDate ? format(invoiceDate, "yyyy-MM-dd") : null;

        let matchesDateFrom = true;
        if (dateFrom && invDateStr) {
          matchesDateFrom = invDateStr >= dateFrom;
        } else if (dateFrom && !invDateStr) {
          matchesDateFrom = false;
        }

        let matchesDateTo = true;
        if (dateTo && invDateStr) {
          matchesDateTo = invDateStr <= dateTo;
        } else if (dateTo && !invDateStr) {
          matchesDateTo = false;
        }

        return (
          matchesSearch &&
          matchesExtension &&
          matchesCashier &&
          matchesDateFrom &&
          matchesDateTo &&
          matchesPaymentType &&
          matchesPrestation &&
          matchesService
        );
      })
      .sort((a, b) =>
        (b.invoiceNumber || "").localeCompare(a.invoiceNumber || ""),
      );
  }, [
    invoices,
    searchQuery,
    cashierFilter,
    dateFrom,
    dateTo,
    paymentTypeFilter,
    prestationFilter,
    serviceFilter,
    statusFilter,
  ]);

  useEffect(() => {
    setInvoicesPage(1);
  }, [searchQuery, cashierFilter, dateFrom, dateTo, paymentTypeFilter, prestationFilter, serviceFilter, statusFilter]);

  const paginatedInvoices = useMemo(() => {
    const start = (invoicesPage - 1) * invoicesPerPage;
    return filteredInvoices.slice(start, start + invoicesPerPage);
  }, [filteredInvoices, invoicesPage, invoicesPerPage]);

  const totalPages = Math.ceil(filteredInvoices.length / invoicesPerPage);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isInitialSyncing, setIsInitialSyncing] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [shouldRedirectAfterPrint, setShouldRedirectAfterPrint] = useState(false);

  const doctorSuggestionsList = useMemo(() => {
    // 1. Get cloud-managed doctors
    const cloudDoctors = doctors.map((name) => ({ name, ext: "" })); // No default extension for cloud doctors

    // 2. Get historical doctors from invoices
    const historical = invoices
      .map((inv) => ({ name: inv.doctor || "", ext: inv.doctorExt || "" }))
      .filter((d) => d.name.trim() !== "");

    const unique = new Map();
    // Add cloud doctors first (higher priority)
    cloudDoctors.forEach((d) => {
      const key = d.name.toLowerCase().trim();
      if (!unique.has(key)) unique.set(key, { ...d, type: "predefined" });
    });

    // Add historical doctors
    historical.forEach((d) => {
      const key = d.name.toLowerCase().trim();
      if (!unique.has(key)) {
        unique.set(key, { ...d, type: "history" });
      }
    });

    return Array.from(unique.values()).sort((a: any, b: any) =>
      a.name.localeCompare(b.name),
    );
  }, [invoices, doctors]);

  const fetchLatestSettlements = async () => {};

  const syncSettlements = async (newSettlements: Settlement[]) => {
    try {
      const batch = writeBatch(db);
      newSettlements.forEach(s => {
         batch.set(doc(db, 'settlements', s.id), s);
      });
      await batch.commit();

      // Push to server for local JSON backup (used by Google Drive background cron)
      try {
        await fetch('/api/settlements', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settlements: newSettlements })
        });
      } catch (e) {
        console.warn("Failed to sync settlements to local server for backup.");
      }

      return true;
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'settlements');
      return false;
    }
  };

  const handleCreateSettlement = (filteredInvoices: Invoice[]) => {
    if (
      currentUser?.role !== "Administrator" &&
      currentUser?.role !== "Editor" &&
      !currentUser?.permissions?.canSettle
    ) {
      alert("You don't have permission to create settlements.");
      return;
    }
    if (filteredInvoices.length === 0) {
      alert("No invoices to settle in the current view!");
      return;
    }

    const totalAmount = filteredInvoices.reduce(
      (sum, inv) => sum + (calculateTotal(inv) || 0),
      0,
    );
    
    setSettlementInvoices(filteredInvoices);
    setSettlementAmount(totalAmount.toFixed(2));
    setSettlementModalOpen(true);
  };

  const confirmSettlement = async () => {
    if (
      currentUser?.role !== "Administrator" &&
      currentUser?.role !== "Editor" &&
      !currentUser?.permissions?.canSettle
    ) {
      alert("You don't have permission to record settlements.");
      return;
    }
    const totalAmount = settlementInvoices.reduce(
      (sum, inv) => sum + (calculateTotal(inv) || 0),
      0,
    );
    const settledAmount = parseFloat(settlementAmount);

    if (isNaN(settledAmount)) {
      alert("Invalid amount!");
      return;
    }

    const stlId = `stl_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    const timestamp = getCurrentCambodiaDate().toISOString();

    const newSettlement: Settlement = {
      id: stlId,
      timestamp: timestamp,
      startDate:
        dateFrom ||
        (settlementInvoices.length > 0
          ? settlementInvoices[settlementInvoices.length - 1].date
          : ""),
      endDate:
        dateTo ||
        (settlementInvoices.length > 0 ? settlementInvoices[0].date : ""),
      totalInvoices: settlementInvoices.length,
      totalAmountUsd: totalAmount,
      settledAmountUsd: settledAmount,
      settledAmountKhr: usdToKhr(settledAmount, 4000),
      cashier: currentUser ? currentUser.name : "System",
      invoiceIds: settlementInvoices.map((inv) => inv.id),
      notes: "",
    };

    // Update invoices locally to show they are settled
    const updatedInvoicesToSync = settlementInvoices.map((inv) => ({
      ...inv,
      settledAt: timestamp,
      settlementId: stlId,
      settledBy: currentUser ? currentUser.name : "System",
    }));

    const success = await syncSettlements([...settlements, newSettlement]);
    if (success) {
      // Sync the updated invoices to cloud
      await performSync(updatedInvoicesToSync, true);

      // Update global invoices state
      setInvoices((prev) =>
        prev.map((inv) => {
          const updated = updatedInvoicesToSync.find((u) => u.id === inv.id);
          return updated ? { ...inv, ...updated } : inv;
        }),
      );

      setSettlementModalOpen(false);
      alert("Settlement recorded successfully!");
    } else {
      alert("Failed to save settlement.");
    }
  };

  const handleRepayment = async () => {
    if (!repaymentInvoice || isSyncing) return;
    const amount = parseFloat(repaymentAmount);
    
    if (isNaN(amount) || amount <= 0) {
      alert("Please enter a valid amount.");
      return;
    }

    const balance = getInvoiceBalance(repaymentInvoice);
    if (amount > balance + 0.01) {
      alert("Amount cannot exceed the remaining balance.");
      return;
    }

    setIsSyncing(true);

    const now = getCurrentCambodiaDate();
    const datePart = repaymentDate; // YYYY-MM-DD
    const timePart = now.toISOString().split('T')[1];
    const finalDateString = datePart + 'T' + timePart;

    const newPayment = {
      date: finalDateString,
      amount: amount,
      cashier: currentUser?.name || "System",
      note: repaymentNote
    };

    const updatedDate = getCurrentCambodiaDate().toISOString();

    const isFullyPaid = Math.abs(balance - amount) < 0.01;

    const updatedInvoice: Invoice = {
      ...repaymentInvoice,
      paymentHistory: [...(repaymentInvoice.paymentHistory || []), newPayment],
      paymentType: isFullyPaid ? 'បង់ពេញថ្លៃ' : repaymentInvoice.paymentType,
      updatedAt: updatedDate,
      updatedBy: currentUser?.name || "System"
    };

    try {
      const batch = writeBatch(db);
      const invRef = doc(db, "invoices", updatedInvoice.id);
      batch.update(invRef, {
        paymentHistory: updatedInvoice.paymentHistory,
        paymentType: updatedInvoice.paymentType,
        updatedAt: updatedInvoice.updatedAt,
        updatedBy: updatedInvoice.updatedBy,
        guichet: updatedInvoice.guichet || "N/A"
      });

      await batch.commit();

      // Update local state
      setInvoices(prev => prev.map(inv => inv.id === updatedInvoice.id ? updatedInvoice : inv));
      
      setSelectedPatientWithDebt(null);
      setRepaymentInvoice(null);
      setRepaymentAmount("");
      setRepaymentNote("");
      setRepaymentDate(new Date().toISOString().split('T')[0]);
      alert("Repayment recorded successfully!");
    } catch (error) {
      console.error("Error committing repayment:", error);
      alert("Failed to record repayment.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleBulkRepayment = async () => {
    if (!selectedPatientWithDebt || !selectedPatientWithDebt.debtInvoices || isSyncing) return;
    const amount = parseFloat(bulkRepaymentAmount);
    
    if (isNaN(amount) || amount <= 0) {
      alert("Please enter a valid payment amount.");
      return;
    }

    const totalDebt = selectedPatientWithDebt.outstandingBalance || 0;
    if (amount > totalDebt + 0.01) {
      alert("Payment exceeds total outstanding debt.");
      return;
    }

    setIsSyncing(true);

    const updatedInvoices = distributeBulkPayment(
      selectedPatientWithDebt.debtInvoices,
      amount,
      currentUser?.name || "System",
      "Bulk Repayment Dashboard"
    );

    try {
      const batch = writeBatch(db);
      
      const newDateStr = getCurrentCambodiaDate().toISOString();

      // Update old invoices
      updatedInvoices.forEach(inv => {
        const invRef = doc(db, "invoices", inv.id);
        batch.update(invRef, {
          paymentHistory: inv.paymentHistory,
          paymentType: inv.paymentType,
          updatedAt: newDateStr,
          updatedBy: currentUser?.name || "System",
          guichet: inv.guichet || "N/A" // Ensure required field is present for rules
        });
      });

      await batch.commit();

      // Update local state - Deduplicate to handle potential race condition with snapshot listener
      setInvoices(prev => {
        let next = [...prev];
        
        // Apply updates to old invoices
        updatedInvoices.forEach(updated => {
          const idx = next.findIndex(i => i.id === updated.id);
          if (idx !== -1) next[idx] = updated;
        });
        
        return next;
      });

      setSelectedPatientWithDebt(null);
      setBulkRepaymentAmount("");
      
      alert(`Success! Recorded ${formatCurrency(amount)} repayment.`);
    } catch (error) {
      console.error("Error committing bulk repayment:", error);
      alert("Failed to record repayment.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleEditSettlement = (s: Settlement) => {
    setEditingSettlement(s);
    setEditAmount(s.settledAmountUsd.toString());
  };

  const confirmEditSettlement = async () => {
    if (!editingSettlement) return;

    const newAmount = parseFloat(editAmount);
    if (isNaN(newAmount)) {
      alert("Invalid amount!");
      return;
    }

    const updated = settlements.map((item) =>
      item.id === editingSettlement.id
        ? {
            ...item,
            settledAmountUsd: newAmount,
            settledAmountKhr: usdToKhr(newAmount, 4000),
          }
        : item,
    );

    const success = await syncSettlements(updated);
    if (success) {
      setEditingSettlement(null);
      alert("Settlement updated successfully!");
    } else {
      alert("Failed to update settlement on server. Please check your connection.");
    }
  };

  const handleDeleteSettlement = (id: string) => {
    setSettlementToDelete(id);
  };

  const confirmDeleteSettlement = async () => {
    if (!settlementToDelete) return;
    const sId = settlementToDelete;
    const targetSettlement = settlements.find(s => s.id === sId);
    if (!targetSettlement) {
      setSettlementToDelete(null);
      return;
    }

    try {
      await deleteDoc(doc(db, 'settlements', sId));
      
      const affectedInvoiceIds = new Set(targetSettlement.invoiceIds || []);
      const invoicesToUnsettle = invoices.filter(inv => affectedInvoiceIds.has(inv.id))
        .map(inv => {
          const { settledAt, settlementId, settledBy, ...rest } = inv;
          return rest as Invoice;
        });

      if (invoicesToUnsettle.length > 0) {
        await performSync(invoicesToUnsettle, true);
        setInvoices(prev => prev.map(inv => {
          if (affectedInvoiceIds.has(inv.id)) {
            const { settledAt, settlementId, settledBy, ...rest } = inv;
            return rest as Invoice;
          }
          return inv;
        }));
      }
      setSettlementToDelete(null);
      alert("Settlement deleted successfully!");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `settlements/${sId}`);
      alert("Failed to delete settlement on server.");
    }
  };

  const handleExportSettlementExcel = async (s: Settlement) => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Settlement Detail");

    // Set columns width
    worksheet.columns = [
      { width: 2 },  // A (Empty/Padding)
      { width: 5 },  // B (No)
      { width: 15 }, // C (Date)
      { width: 22 }, // D (Invoice No)
      { width: 22 }, // E (Patient Name)
      { width: 22 }, // F (ID)
      { width: 18 }, // G (Doctor)
      { width: 20 }, // H (Prestation)
      { width: 18 }, // I (Payment Type)
      { width: 15 }, // J (Amount)
    ];

    // Style constants
    const headerFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFD9E1F2" }, // Light blue
    };
    const rowFillLabel: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFD9E1F2" },
    };
    const tableHeaderFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE7E6E6" }, // Light grey
    };
    const borderStyle: Partial<ExcelJS.Borders> = {
      top: { style: "thin" as const },
      left: { style: "thin" as const },
      bottom: { style: "thin" as const },
      right: { style: "thin" as const },
    };

    // Header info (Starts at Row 2, Col B)
    const titleCell = worksheet.getCell("B2");
    titleCell.value = "Settlement Detail Report";
    titleCell.font = { bold: true, size: 12 };
    worksheet.mergeCells("B2:C2");
    titleCell.fill = headerFill;

    const addSummaryRow = (rowNum: number, label: string, value: any) => {
      const labelCell = worksheet.getCell(`B${rowNum}`);
      const valueCell = worksheet.getCell(`C${rowNum}`);
      labelCell.value = label;
      valueCell.value = value;
      labelCell.fill = rowFillLabel;
      labelCell.font = { size: 11 };
      valueCell.font = { size: 11 };
      
      if (typeof value === "number" && label.includes("Amount")) {
        valueCell.numFmt = '"$"#,##0.00';
      }
      
      labelCell.border = borderStyle;
      valueCell.border = borderStyle;
    };

    addSummaryRow(3, "ID", s.id);
    addSummaryRow(4, "Date", safeFormatDate(s.timestamp, "dd/MM/yyyy HH:mm"));
    addSummaryRow(5, "Period", `${s.startDate} to ${s.endDate}`);
    addSummaryRow(6, "Cashier", s.cashier);
    addSummaryRow(7, "Total Invoices", s.totalInvoices);
    addSummaryRow(8, "Total System Amount", s.totalAmountUsd);
    addSummaryRow(9, "Actual Settled Amount", s.settledAmountUsd);

    // Invoice List Header (Row 11)
    const tableHeaderRow = worksheet.getRow(11);
    const headers = [
      "", // A
      "No",
      "Date",
      "Invoice No",
      "Patient Name",
      "ID",
      "Doctor",
      "Prestation",
      "Payment Type",
      "Amount ($)",
    ];
    headers.forEach((h, i) => {
      if (i === 0) return; // Skip Column A
      const cell = tableHeaderRow.getCell(i + 1);
      cell.value = h;
      cell.font = { bold: true };
      cell.fill = tableHeaderFill;
      cell.border = borderStyle;
      cell.alignment = { horizontal: "center" };
    });

    // Filtered invoices included in this settlement
    const settledInvoices = invoices.filter((inv) =>
      (s.invoiceIds || []).includes(inv.id),
    );

      settledInvoices.forEach((inv, idx) => {
        const rowNum = 12 + idx;
        const row = worksheet.getRow(rowNum);
        const total = calculateTotal(inv);
        
        // Get all prestations comma separated
        const prestationNames = (inv.items || []).map(i => i.prestation).join(", ");

        row.values = [
          "", // A
          idx + 1,
          inv.date,
          inv.invoiceNumber,
          inv.patientName,
          inv.patientId,
          inv.doctor || "",
          prestationNames,
          inv.paymentType,
          total,
        ];

      // Zebra striping
      if (idx % 2 === 1) {
        row.eachCell((cell, colNum) => {
          if (colNum === 1) return;
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF2F2F2" },
          } as ExcelJS.Fill;
        });
      }

      // Formatting
      row.getCell(10).numFmt = '"$"#,##0.00';
      row.eachCell((cell, colNumber) => {
        if (colNumber === 1) return;
        cell.border = borderStyle;
        cell.font = { size: 10 };
        if (colNumber === 2 || colNumber === 10) {
          cell.alignment = { horizontal: "center" };
        }
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Settlement_${s.id}_${s.timestamp.split("T")[0]}.xlsx`;
    link.click();
  };

  const handleExportSettlementHistoryExcel = async (
    filteredSettlements: Settlement[],
  ) => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Settlement History");

    worksheet.addRow(["Settlement History Report"]);
    worksheet.addRow(["Period", `${dateFrom || "All"} to ${dateTo || "Today"}`]);
    worksheet.addRow(["Exported At", getCambodiaNowStr( "dd/MM/yyyy HH:mm")]);
    worksheet.addRow([]);

    const header = worksheet.addRow([
      "Date",
      "ID",
      "Cashier",
      "Total Invoices",
      "System Amount ($)",
      "Settled Amount ($)",
      "Variance ($)",
    ]);
    header.font = { bold: true };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFD0D0D0" },
    };

    filteredSettlements.forEach((s) => {
      worksheet.addRow([
        safeFormatDate(s.timestamp, "dd/MM/yyyy HH:mm"),
        s.id,
        s.cashier,
        s.totalInvoices,
        s.totalAmountUsd,
        s.settledAmountUsd,
        s.settledAmountUsd - s.totalAmountUsd,
      ]);
    });

    worksheet.addRow([]);
    worksheet.addRow(["DETAILED INVOICE LIST"]).font = { bold: true };
    const invHeader = worksheet.addRow([
      "Settlement ID",
      "Invoice Date",
      "Invoice No",
      "Patient Name",
      "Prestations",
      "Amount ($)",
      "Payment Type",
    ]);
    invHeader.font = { bold: true };

    filteredSettlements.forEach((s) => {
      const settledInvoices = invoices.filter((inv) =>
        (s.invoiceIds || []).includes(inv.id),
      );
      settledInvoices.forEach((inv) => {
        const prestations = (inv.items || []).map(i => i.prestation).join(", ");
        
        let formattedDate = inv.date;
        try {
          if (typeof inv.date === 'string' && inv.date.includes('/')) {
            const parts = inv.date.split('/');
            if (parts.length === 3 && parts[2].length === 4) {
              const d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
              if (!isNaN(d.getTime())) formattedDate = format(d, "dd/MM/yyyy");
            } else if (parts.length === 3 && parts[0].length === 4) {
              const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
              if (!isNaN(d.getTime())) formattedDate = format(d, "dd/MM/yyyy");
            }
          } else {
            formattedDate = safeFormatDate(inv.date, "dd/MM/yyyy");
          }
        } catch(e) {}

        worksheet.addRow([
          s.id,
          formattedDate,
          inv.invoiceNumber,
          inv.patientName,
          prestations,
          calculateTotal(inv),
          inv.paymentType,
        ]);
      });
      worksheet.addRow([]); // Blank line between settlements
    });

    worksheet.columns.forEach((column) => {
      column.width = 18;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Settlement_History_${new Date().toISOString().split("T")[0]}.xlsx`;
    link.click();
  };

  const fetchLatestInvoices = async (showError = false) => {};

  useEffect(() => {
    let unsubInvoices = () => {};
    let unsubSettlements = () => {};

    const authUnsub = auth.onAuthStateChanged((user) => {
      unsubInvoices();
      unsubSettlements();
      unsubInvoices = () => {};
      unsubSettlements = () => {};
      if (user) {
        setIsInitialSyncing(true);
        
        unsubInvoices = onSnapshot(collection(db, 'invoices'), (snapshot) => {
          const allInvoices: Invoice[] = [];
          const seenIds = new Set<string>();
          
          snapshot.forEach(docSnap => {
            const data = docSnap.data() as Invoice;
            if (data.id && !seenIds.has(data.id)) {
              allInvoices.push(data);
              seenIds.add(data.id);
            }
          });
          setInvoices(allInvoices.sort((a, b) => {
              const da = robustParseDate(a.date);
              const dbDate = robustParseDate(b.date);
              const ta = da ? da.getTime() : 0;
              const tb = dbDate ? dbDate.getTime() : 0;
              return tb - ta;
          }));
          setLastUpdated(new Date());
          setIsInitialSyncing(false);
        }, (error) => {
          handleFirestoreError(error, OperationType.LIST, 'invoices');
          setIsInitialSyncing(false);
        });

        unsubSettlements = onSnapshot(collection(db, 'settlements'), (snapshot) => {
           const allSettlements: Settlement[] = [];
           snapshot.forEach(docSnap => {
             allSettlements.push(docSnap.data() as Settlement);
           });
           setSettlements(allSettlements);
        }, (error) => {
           handleFirestoreError(error, OperationType.LIST, 'settlements');
        });
      } else {
        unsubInvoices();
        unsubSettlements();
      }
    });

    return () => {
      unsubInvoices();
      unsubSettlements();
      authUnsub();
    };
  }, []);

  useEffect(() => {
    if (!currentUser || (currentUser.role !== 'Administrator' && currentUser.role !== 'Editor')) return;
    
    const checkExpiredDeletions = async () => {
      const now = new Date().getTime();
      const fifteenDaysMs = 15 * 24 * 60 * 60 * 1000;
      
      const expiredInvoices = invoices.filter(inv => {
        if (!inv.isDeleted && !inv.pendingDeletion) return false;
        
        const dateStr = inv.deletedAt || inv.deleteRequestedAt;
        if (!dateStr) return false;
        
        const deleteTime = new Date(dateStr).getTime();
        return (now - deleteTime) > fifteenDaysMs;
      });

      if (expiredInvoices.length > 0) {
        try {
          const batch = writeBatch(db);
          expiredInvoices.forEach((inv) => {
            batch.delete(doc(db, 'invoices', inv.id));
          });
          await batch.commit();
          console.log(`Permanently deleted ${expiredInvoices.length} expired invoices.`);
        } catch (e) {
          console.error("Failed to batch delete expired invoices", e);
        }
      }
    };

    const timeout = setTimeout(checkExpiredDeletions, 5000); // 5s delay to assure data load is stable
    return () => clearTimeout(timeout);
  }, [invoices, currentUser]);


  const handleGlobalLogout = async () => {
    // Only log out the local cashier session. The Firebase (Google) session remains active for the POS device.
    setCurrentUser(null);
  };

  const resetFilters = () => {
    setSearchQuery("");
    setDateFrom("");
    setDateTo("");
    setCashierFilter("");
  };

  const performSync = async (invoicesToSync: Invoice[], isAuto = false) => {
    if (invoicesToSync.length === 0) return;
    setIsSyncing(true);
    
    try {
      const batch = writeBatch(db);
      
      invoicesToSync.forEach((inv) => {
         const total = calculateTotal(inv);
         // Defensive copy: remove undefined values which Firebase rejects
         const cleanInv = Object.fromEntries(
           Object.entries(inv).filter(([_, v]) => v !== undefined)
         );
         const normalizedInvoice: Invoice = {
            ...(cleanInv as any),
            id: String(inv.id || inv.invoiceNumber || `inv_${Date.now()}`),
            invoiceNumber: String(inv.invoiceNumber || inv.id || ""),
            patientName: String(inv.patientName || ""),
            paymentType: String(inv.paymentType || "បង់ពេញថ្លៃ"),
            items: Array.isArray(inv.items) ? inv.items : [],
            totalAmount: total,
            totalKhr: usdToKhr(total, inv.exchangeRate || 4000),
            guichet: inv.guichet || "N/A",
            exchangeRate: inv.exchangeRate || 4000,
            amountReceivedUsd: Number(inv.amountReceivedUsd ?? 0),
            gender: inv.gender || (inv as any).patientGender || "Unknown",
            age: typeof inv.age === 'number' ? inv.age : (typeof (inv as any).patientAge === 'number' ? (inv as any).patientAge : 0)
         };
         batch.set(doc(db, 'invoices', normalizedInvoice.id), normalizedInvoice);
      });
      
      await batch.commit();

      // Push to server for local JSON backup (used by Google Drive background cron)
      try {
        await fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoices: invoicesToSync })
        });
      } catch (e) {
        console.warn("Failed to sync to local server for backup, but Firestore is updated.");
      }

      if (!isAuto) {
        alert("ទិន្នន័យត្រូវបានបញ្ជូនទៅ Cloud ដោយជោគជ័យ!");
      }
    } catch (e: any) {
      handleFirestoreError(e, OperationType.WRITE, 'invoices');
      if (!isAuto) alert("មានបញ្ហាក្នុងការ Sync ទិន្នន័យ។");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncToSheets = () => {
    performSync(invoices);
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    setConfirmDeleteId(invoiceId);
  };

  const executeDelete = async () => {
    if (!confirmDeleteId) return;
    if (
      currentUser?.role !== "Administrator" &&
      currentUser?.role !== "Editor" &&
      currentUser?.role !== "Cashier" &&
      !currentUser?.permissions?.canDelete
    ) {
      alert("You don't have permission to delete invoices.");
      return;
    }

    const idToRemove = confirmDeleteId;
    setDeletingIds((prev) => new Set([...prev, idToRemove]));

    setIsSyncing(true);
    try {
      const invoice = invoices.find(inv => inv.id === idToRemove);
      if (!invoice) return;

      const isCashier = currentUser?.role === "Cashier";
      
      if (isCashier && !invoice.pendingDeletion) {
        // Cashier requesting deletion
        await setDoc(doc(db, 'invoices', idToRemove), {
          ...invoice,
          pendingDeletion: true,
          deleteRequestedAt: new Date().toISOString(),
          deleteRequestedBy: currentUser?.name || 'Unknown'
        }, { merge: true });
        alert("Deletion request sent for approval.");
      } else {
        // Admin/Editor performing actual deletion or approving pending one
        await setDoc(doc(db, 'invoices', idToRemove), {
          ...invoice,
          isDeleted: true,
          pendingDeletion: false,
          deletedAt: invoice.deleteRequestedAt || new Date().toISOString(),
          deletedBy: invoice.deleteRequestedBy || currentUser?.name || 'Unknown',
          approvedBy: invoice.pendingDeletion ? (currentUser?.name || 'Unknown') : null,
          approvedAt: invoice.pendingDeletion ? new Date().toISOString() : null
        }, { merge: true });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `invoices/${idToRemove}`);
    } finally {
      setConfirmDeleteId(null);
      setIsSyncing(false);
      setTimeout(() => {
        setDeletingIds((prev) => {
          const next = new Set(prev);
          next.delete(idToRemove);
          return next;
        });
      }, 500);
    }
  };

  const handleRestoreInvoice = async (invoice: Invoice) => {
    if (currentUser?.role === "Cashier") {
      alert("You don't have permission to restore invoices.");
      return;
    }

    setIsSyncing(true);
    try {
      const { restoreCount, ...invoiceWithoutRC } = invoice as any;
      await setDoc(doc(db, 'invoices', invoice.id), {
        ...invoiceWithoutRC,
        isDeleted: false,
        pendingDeletion: false,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || 'Unknown'
      }, { merge: true });
      alert("Invoice restored successfully.");
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `invoices/${invoice.id}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRejectDeletion = async (invoice: Invoice) => {
    setIsSyncing(true);
    try {
      await setDoc(doc(db, 'invoices', invoice.id), {
        ...invoice,
        pendingDeletion: false,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || 'Unknown'
      }, { merge: true });
      alert("Deletion request rejected.");
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `invoices/${invoice.id}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleBackupSettings = async () => {
    const settingsPayload = {
      users,
      services,
      doctors,
      layout,
      hiddenDoctors,
      paymentRestrictions,
      paymentTypes,
      version: "settings_v1",
      backupType: "System Settings Config",
      backupTimestamp: Date.now()
    };

    const now = getCurrentCambodiaDate();
    const dateStr =
      now.getFullYear() +
      "-" +
      String(now.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(now.getDate()).padStart(2, "0");
    const timeStr =
      String(now.getHours()).padStart(2, "0") +
      "-" +
      String(now.getMinutes()).padStart(2, "0") +
      "-" +
      String(now.getSeconds()).padStart(2, "0");

    const fileName = `Settings_Backup_${dateStr}_${timeStr}.json`;
    const dataStr = JSON.stringify(settingsPayload, null, 2);

    if ("showSaveFilePicker" in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: fileName,
          types: [
            {
              description: "JSON Files",
              accept: { "application/json": [".json"] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(dataStr);
        await writable.close();
        return;
      } catch (err: any) {
        if (err.name === "AbortError") return;
        console.warn(
          "Native Save As blocked or unsupported, falling back to download",
        );
      }
    }

    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreSettings = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (currentUser?.role !== "Administrator") {
      alert("Only Administrators can restore settings.");
      return;
    }

    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const config = JSON.parse(content);
        
        if (config && (config.services || config.users || config.doctors || config.paymentTypes || config.paymentRestrictions)) {
          if (!confirm("តើបងពិតជាចង់លុបទិន្នន័យ ការកំណត់បច្ចុប្បន្ន ហើយទាញយកការកំណត់ពីឯកសារ Backup Settings មែនទេ? (Are you sure you want to replace current configuration with this backup?)")) return;

          if (config.users) setUsers(config.users);
          if (config.services) setServices(config.services);
          if (config.doctors) setDoctors(config.doctors);
          if (config.layout !== undefined) setLayout(config.layout);
          if (config.hiddenDoctors) setHiddenDoctors(config.hiddenDoctors);
          if (config.paymentRestrictions) setPaymentRestrictions(config.paymentRestrictions);
          if (config.paymentTypes) setPaymentTypes(config.paymentTypes);
          
          alert("ការទាញយកកូនហ្វីក និងការកំណត់ត្រូវបាន Restore ដោយជោគជ័យ! (Restored settings configuration successfully!)");
        } else {
          alert("ឯកសារមិនត្រឹមត្រូវសម្រាប់ ការកំណត់! (Invalid settings backup file format)");
        }
      } catch (error: any) {
        console.error("Restore settings error", error);
        alert("មានបញ្ហាក្នុងការ Restore Settings: " + error.message);
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  const handleBackupData = async (invoicesToBackup: Invoice[] = invoices) => {
    const now = getCurrentCambodiaDate();
    const dateStr =
      now.getFullYear() +
      "-" +
      String(now.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(now.getDate()).padStart(2, "0");
    const timeStr =
      String(now.getHours()).padStart(2, "0") +
      "-" +
      String(now.getMinutes()).padStart(2, "0") +
      "-" +
      String(now.getSeconds()).padStart(2, "0");

    const fileName = `Backup_${dateStr}_${timeStr}.json`;
    const dataStr = JSON.stringify(invoicesToBackup, null, 2);

    // Try to use File System Access API for "Save As" dialog
    if ("showSaveFilePicker" in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: fileName,
          types: [
            {
              description: "JSON Files",
              accept: { "application/json": [".json"] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(dataStr);
        await writable.close();
        return;
      } catch (err: any) {
        if (err.name === "AbortError") return;
        console.warn(
          "Native Save As blocked or unsupported, falling back to download",
        );
      }
    }

    // Fallback: Standard Download (triggers dialog if browser settings allow, otherwise goes to Downloads)
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const importedInvoices = JSON.parse(content);
        if (Array.isArray(importedInvoices)) {
          setInvoices(importedInvoices);
          await performSync(importedInvoices);
          alert("ទិន្នន័យត្រូវបាន Restore ដោយជោគជ័យ!");
        } else {
          alert("ឯកសារមិនត្រឹមត្រូវ រឺ ខូច");
        }
      } catch (error: any) {
        console.error("Restore error", error);
        alert("មានបញ្ហាក្នុងការ Restore: " + error.message);
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  const handleRestoreFromLocalServer = async () => {
    if (currentUser?.role !== "Administrator") {
      alert("Only Administrators can restore settings.");
      return;
    }
    if (!confirm("តើបងពិតជាចង់លុបទិន្នន័យ ការកំណត់បច្ចុប្បន្ន ហើយទាញយកការកំណត់ពី settings.json នៅលើ Server មកវិញមែនទេ? (Are you sure you want to restore all configurations from the server backup?)")) return;

    try {
      setIsSyncing(true);
      const res = await fetch('/api/config/load');
      if (res.ok) {
        const data = await res.json();
        if (data && Object.keys(data).length > 0) {
          if (data.users) setUsers(data.users);
          if (data.services) setServices(data.services);
          if (data.doctors) setDoctors(data.doctors);
          if (data.layout) setLayout(data.layout);
          if (data.hiddenDoctors) setHiddenDoctors(data.hiddenDoctors);
          if (data.paymentRestrictions) setPaymentRestrictions(data.paymentRestrictions);
          if (data.paymentTypes) setPaymentTypes(data.paymentTypes);
          alert("ការទាញយកកូនហ្វីកពី Server ជោគជ័យ! (Restored configuration from settings.json successfully!)");
        } else {
          alert("គណនី/សេវាកម្មក្នុង settings.json គឺទទេ (Configuration on server is empty)");
        }
      } else {
        alert("បរាជ័យក្នុងការទាញយកកូនហ្វីកពី server (Database or network connection error)");
      }
    } catch (error: any) {
      console.error("Local server config restore error", error);
      alert("មានបញ្ហាក្នុងការទាញយក: " + error.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleWipeAllData = async () => {
    if (currentUser?.role !== "Administrator") {
      alert("Only Administrators can wipe all data.");
      return;
    }

    try {
      setIsSyncing(true);
      
      const CHUNK_SIZE = 400; // Small enough to be safe
      
      // Clear Invoices
      for (let i = 0; i < invoices.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = invoices.slice(i, i + CHUNK_SIZE);
        chunk.forEach((inv) => {
          batch.delete(doc(db, "invoices", inv.id || inv.invoiceNumber));
        });
        await batch.commit();
      }

      // Clear Settlements
      for (let i = 0; i < settlements.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        const chunk = settlements.slice(i, i + CHUNK_SIZE);
        chunk.forEach((s) => {
          batch.delete(doc(db, "settlements", s.id));
        });
        await batch.commit();
      }

      setInvoices([]);
      setSettlements([]);
      
      alert("ទិន្នន័យត្រូវបានលុបចេញពីប្រព័ន្ធដោយជោគជ័យ! (All data wiped successfully)");
    } catch (err: any) {
      console.error("Wipe failed", err);
      alert("Error wiping data: " + err.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportExcel = async () => {
    // Determine data to export based on filters
    const dataToExport = [...filteredInvoices].sort((a, b) => {
      const numA = a.invoiceNumber || "";
      const numB = b.invoiceNumber || "";
      return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
    });

    if (dataToExport.length === 0) {
      alert("No data to export.");
      return;
    }

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Invoices");

    // Define columns
    worksheet.columns = [
      { header: "No", key: "no", width: 5 },
      { header: "Invoice Number", key: "invoiceNumber", width: 20 },
      { header: "Date", key: "date", width: 15 },
      { header: "Patient Name", key: "patientName", width: 25 },
      { header: "Patient ID", key: "patientId", width: 25 },
      { header: "Sexe", key: "gender", width: 10 },
      { header: "Age", key: "age", width: 5 },
      { header: "Doctor", key: "doctor", width: 20 },
      { header: "Extension", key: "extension", width: 15 },
      { header: "Cashier", key: "cashier", width: 20 },
      { header: "Payment Type", key: "paymentType", width: 15 },
      { header: "Total ($)", key: "total", width: 10 },
      { header: "Paid ($)", key: "paid", width: 10 },
      { header: "Balance ($)", key: "balance", width: 10 },
      { header: "Items", key: "items", width: 50 },
      { header: "Notes", key: "notes", width: 30 },
    ];

    // Styling the header
    const headerRow = worksheet.getRow(1);
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFADD8E6" }, // Light Blue
      };
      cell.font = {
        bold: true,
        size: 11,
      };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    // Add data rows
    dataToExport.forEach((inv, index) => {
      const row = worksheet.addRow({
        no: index + 1,
        invoiceNumber: inv.invoiceNumber,
        date: safeFormatDate(inv.date, "dd/MM/yyyy"),
        patientName: inv.patientName,
        patientId: inv.patientId,
        gender: inv.gender,
        age: inv.age,
        doctor: inv.doctor || "",
        extension: inv.doctorExt || "",
        cashier: inv.cashier,
        paymentType: inv.paymentType,
        total: calculateTotal(inv),
        paid: getInvoicePaidAmount(inv),
        balance: getInvoiceBalance(inv),
        items: Array.isArray(inv.items)
          ? inv.items.map((i) => i.prestation).join(" | ")
          : typeof inv.items === "string"
            ? inv.items
            : "",
        notes: [inv.ctScanStandby ? `CT-Scan Standby: ${inv.ctScanStandby}` : "", inv.notes || ""]
          .filter(Boolean)
          .join("\n"),
      });

      // Green border for data cells
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FF008000" } }, // Green
          left: { style: "thin", color: { argb: "FF008000" } },
          bottom: { style: "thin", color: { argb: "FF008000" } },
          right: { style: "thin", color: { argb: "FF008000" } },
        };
        cell.alignment = { vertical: "middle" };
      });
    });

    // Generate buffer and download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Invoices_Export_${safeFormatDate(getCurrentCambodiaDate(), "yyyyMMdd")}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleExportArchiveExcel = async (
    groupedData: Record<string, Invoice[]>,
    dateRange?: string,
  ) => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Archive Report");

    // Define columns
    worksheet.columns = [
      { key: "name", width: 25 },
      { key: "id", width: 22 },
      { key: "gender", width: 10 },
      { key: "age", width: 8 },
      { key: "prestation", width: 35 },
      { key: "doctor", width: 20 },
      { key: "extension", width: 15 },
      { key: "cashier", width: 20 },
      { key: "paymentType", width: 15 },
      { key: "total", width: 12 },
    ];

    // 1. Global Title
    const titleRow = worksheet.addRow([
      `របាយការណ៍បណ្ណសារ (Archive Report) ${dateRange ? `- ${dateRange}` : ""}`,
    ]);
    worksheet.mergeCells(`A${titleRow.number}:J${titleRow.number}`);
    titleRow.getCell(1).font = { name: "Noto Sans Khmer", size: 16, bold: true };
    titleRow.getCell(1).alignment = {
      horizontal: "center",
      vertical: "middle",
    };
    worksheet.addRow([]); // empty row

    const deptMapping: Record<string, { title: string; color: string }> = {
      CE: { title: "ផ្នែកពិគ្រោះជំងឺបញ្ជូន (ទូទៅ និងឯកទេស)", color: "000000" },
      GENERAL: {
        title: "ផ្នែកពិគ្រោះជំងឺបញ្ជូន (ទូទៅ និងឯកទេស)",
        color: "000000",
      },
      DENTIST: { title: "ផ្នែកជំងឺមាត់ធ្មេញ", color: "0000FF" },
      DENT: { title: "ផ្នែកជំងឺមាត់ធ្មេញ", color: "0000FF" },
      IMG: {
        title: "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន",
        color: "FF0000",
      },
      RADIO: {
        title: "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន",
        color: "FF0000",
      },
      ECHO: {
        title: "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន",
        color: "FF0000",
      },
      SCAN: {
        title: "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន",
        color: "FF0000",
      },
      REA: { title: "ICU / ប្រពោធនកម្ម", color: "008000" },
      ICU: { title: "ICU / ប្រពោធនកម្ម", color: "008000" },
      MED: {
        title: "ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន",
        color: "FF0000",
      },
      PED: { title: "ផ្នែកកុមារ", color: "0000FF" },
      GO: { title: "ផ្នែកសម្ភព និងរោគស្ត្រី", color: "0000FF" },
      CH: { title: "ផ្នែកវះកាត់", color: "0000FF" },
    };

    for (const [dept, items] of Object.entries(groupedData)) {
      const mapping = deptMapping[dept.toUpperCase()] || {
        title: `ផ្នែក ${dept}`,
        color: "000000",
      };

      // Section Heading
      const sectionRow = worksheet.addRow([mapping.title]);
      worksheet.mergeCells(`A${sectionRow.number}:J${sectionRow.number}`);
      sectionRow.getCell(1).font = {
        name: "Noto Sans Khmer",
        size: 14,
        bold: true,
        color: { argb: mapping.color },
      };
      sectionRow.getCell(1).alignment = {
        horizontal: "center",
        vertical: "middle",
      };
      sectionRow.height = 30;

      // Header Row for this section
      const headerRow = worksheet.addRow([
        "Patient Name",
        "Patient ID",
        "Sexe",
        "Age",
        "PRESTATION",
        "Doctor",
        "Extension",
        "Cashier",
        "Payment Type",
        "Total ($)",
      ]);

      headerRow.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "D9EAF7" },
        };
        cell.font = { bold: true, size: 10, color: { argb: "000000" } };
        cell.border = {
          top: { style: "thin", color: { argb: "00A000" } },
          left: { style: "thin", color: { argb: "00A000" } },
          bottom: { style: "thin", color: { argb: "00A000" } },
          right: { style: "thin", color: { argb: "00A000" } },
        };
        cell.alignment = { horizontal: "center", vertical: "middle" };
      });

      // Data Rows
      const sortedInvoices = [...items].sort((a, b) => {
        const numA = a.invoiceNumber || "";
        const numB = b.invoiceNumber || "";
        return numA.localeCompare(numB, undefined, { numeric: true, sensitivity: 'base' });
      });

      sortedInvoices.forEach((inv) => {
        const rowData = [
          inv.patientName,
          inv.patientId,
          inv.gender === "Female" ? "Féminin" : "Masculin",
          inv.age,
          inv.items?.map((i) => i.prestation).join(", ") || "",
          inv.doctor || "N/A",
          inv.doctorExt || "-",
          inv.cashier,
          inv.paymentType,
          calculateTotal(inv),
        ];
        const dataRow = worksheet.addRow(rowData);
        dataRow.eachCell((cell, colNumber) => {
          cell.border = {
            top: { style: "thin", color: { argb: "00A000" } },
            left: { style: "thin", color: { argb: "00A000" } },
            bottom: { style: "thin", color: { argb: "00A000" } },
            right: { style: "thin", color: { argb: "00A000" } },
          };
          cell.font = { size: 10, name: "Noto Sans Khmer" };
          if (colNumber === 10) {
            cell.numFmt = "#,##0.00";
            cell.alignment = { horizontal: "right", vertical: "middle" };
          } else if ([3, 4, 9].includes(colNumber)) {
            cell.alignment = { horizontal: "center", vertical: "middle" };
          } else {
            cell.alignment = { horizontal: "left", vertical: "middle" };
          }
        });
      });

      // Subtotal for section
      const subtotal = items.reduce((sum, inv) => sum + calculateTotal(inv), 0);
      const subRow = worksheet.addRow([
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Subtotal:",
        subtotal,
      ]);
      subRow.getCell(9).font = { bold: true, size: 11 };
      subRow.getCell(10).font = {
        bold: true,
        size: 11,
        color: { argb: "0000FF" },
      };
      subRow.getCell(10).numFmt = "#,##0.00";
      subRow.getCell(10).border = {
        top: { style: "thin", color: { argb: "00A000" } },
        left: { style: "thin", color: { argb: "00A000" } },
        bottom: { style: "thin", color: { argb: "00A000" } },
        right: { style: "thin", color: { argb: "00A000" } },
      };

      worksheet.addRow([]); // space between sections
    }

    // Write to file
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `Archive_Report_${safeFormatDate(new Date(), "yyyyMMdd_HHmm")}.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  const handleExportSummaryExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Summary Report");

    // Define columns
    worksheet.columns = [
      { header: "No", key: "no", width: 6 },
      { header: "Cashier Name", key: "cashierName", width: 25 },
      { header: "Services", key: "services", width: 40 },
      { header: "PRESTATION", key: "prestation", width: 35 },
      { header: "INVOICES", key: "invoices", width: 12 },
      { header: "Type of Payment", key: "paymentType", width: 22 },
      { header: "Total USD ($)", key: "totalUsd", width: 15 },
      { header: "Total KHR (៛)", key: "totalKhr", width: 20 },
    ];

    // Styling the header
    const headerRow = worksheet.getRow(1);
    headerRow.height = 30;
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFADD8E6" }, // Light Blue
      };
      cell.font = { bold: true, size: 11 };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };
    });

    // Aggregate Data
    // cashier -> service -> prestation -> paymentType -> { count, usd, khr }
    const aggregation: any = {};

    filteredInvoices.forEach((inv) => {
      const cashier = inv.cashier || "Unknown";
      if (!aggregation[cashier]) aggregation[cashier] = {};

      const invTotal = calculateTotal(inv);
      const items = inv.items || [];
      const itemsCount = items.length;

      items.forEach((item) => {
        const service = item.service || "N/A";
        const prestation = item.prestation || "N/A";
        const paymentType = inv.paymentType || "N/A";

        if (!aggregation[cashier][service]) aggregation[cashier][service] = {};
        if (!aggregation[cashier][service][prestation])
          aggregation[cashier][service][prestation] = {};
        if (!aggregation[cashier][service][prestation][paymentType]) {
          aggregation[cashier][service][prestation][paymentType] = {
            invoiceIds: new Set(),
            totalUsd: 0,
            totalKhr: 0,
          };
        }

        const group = aggregation[cashier][service][prestation][paymentType];
        group.invoiceIds.add(inv.id);

        // Calculate item total, with fallback to distributing invoice total if item price is missing
        let itemUsd =
          (Number(item.priceUsd) || 0) * (Number(item.quantity) || 0);
        if (itemUsd === 0 && invTotal > 0 && itemsCount > 0) {
          itemUsd = invTotal / itemsCount;
        }

        group.totalUsd += itemUsd;
        group.totalKhr += usdToKhr(itemUsd, inv.exchangeRate || 4000);
      });
    });

    let currentNo = 1;
    let grandTotalUsd = 0;
    let grandTotalKhr = 0;

    Object.entries(aggregation).forEach(
      ([cashierName, services]: [string, any]) => {
        const cashierStartRow = worksheet.lastRow
          ? worksheet.lastRow.number + 1
          : 2;
        let cashierRowCount = 0;

        Object.entries(services).forEach(
          ([serviceName, prestations]: [string, any]) => {
            const serviceStartRow = worksheet.lastRow
              ? worksheet.lastRow.number + 1
              : 2;
            let serviceRowCount = 0;

            Object.entries(prestations).forEach(
              ([prestationName, paymentTypes]: [string, any]) => {
                Object.entries(paymentTypes).forEach(
                  ([paymentType, data]: [string, any]) => {
                    const row = worksheet.addRow({
                      no: currentNo,
                      cashierName: cashierName,
                      services: serviceName,
                      prestation: prestationName,
                      invoices: data.invoiceIds.size,
                      paymentType: paymentType,
                      totalUsd: data.totalUsd,
                      totalKhr: data.totalKhr,
                    });

                    // Styling for data cells
                    row.eachCell((cell, colNumber) => {
                      cell.border = {
                        top: { style: "thin" },
                        left: { style: "thin" },
                        bottom: { style: "thin" },
                        right: { style: "thin" },
                      };
                      cell.alignment = {
                        vertical: "middle",
                        horizontal: "center",
                        wrapText: true,
                      };

                      if (colNumber === 3 || colNumber === 4) {
                        // Services, PRESTATION
                        cell.alignment = {
                          vertical: "middle",
                          horizontal: "left",
                          wrapText: true,
                        };
                      }
                      if (colNumber === 7 || colNumber === 8) {
                        // USD, KHR
                        cell.alignment = {
                          vertical: "middle",
                          horizontal: "right",
                        };
                        cell.numFmt = colNumber === 7 ? "#,##0.00" : "#,##0";
                      }
                    });

                    grandTotalUsd += data.totalUsd;
                    grandTotalKhr += data.totalKhr;
                    serviceRowCount++;
                    cashierRowCount++;
                  },
                );
              },
            );

            // Merge Services column cells for this service
            if (serviceRowCount > 1) {
              worksheet.mergeCells(
                serviceStartRow,
                3,
                serviceStartRow + serviceRowCount - 1,
                3,
              );
            }
          },
        );

        // Merge No and Cashier Name column cells for this cashier
        if (cashierRowCount > 1) {
          worksheet.mergeCells(
            cashierStartRow,
            1,
            cashierStartRow + cashierRowCount - 1,
            1,
          );
          worksheet.mergeCells(
            cashierStartRow,
            2,
            cashierStartRow + cashierRowCount - 1,
            2,
          );
        }

        currentNo++;
      },
    );

    // Add TOTAL row
    const totalRow = worksheet.addRow({
      no: "TOTAL",
      totalUsd: grandTotalUsd,
      totalKhr: grandTotalKhr,
    });

    // Merge TOTAL label cells (No to Type of Payment)
    const lastRowNum = totalRow.number;
    worksheet.mergeCells(lastRowNum, 1, lastRowNum, 6);

    totalRow.eachCell((cell, colNumber) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFADD8E6" },
      };
      cell.font = { bold: true };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = { vertical: "middle", horizontal: "center" };

      if (colNumber >= 7) {
        cell.alignment = { vertical: "middle", horizontal: "right" };
        cell.numFmt = colNumber === 7 ? "#,##0.00" : "#,##0";
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Summary_Report_${safeFormatDate(new Date(), "yyyyMMdd")}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  };



  // --- Invoice Form State ---
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingInvoiceId(null);
    setFormData({
      date: safeFormatDate(new Date(), "yyyy-MM-dd"),
      gender: "Masculin",
      age: 0,
      guichet: "N/A",
      cashier: currentUser?.name || "",
      paymentType: paymentTypes[0] || "បង់ពេញថ្លៃ",
      doctor: "",
      notes: "",
      ctScanStandby: "",
      items: [
        {
          id: Math.random().toString(36).substr(2, 9),
          service: "",
          prestation: "",
          priceUsd: 0,
          quantity: 1,
          unit: "",
        },
      ],
      exchangeRate: 4000,
      amountReceivedUsd: 0,
    });
  };

  const [formData, setFormData] = useState<Partial<Invoice>>({
    date: safeFormatDate(new Date(), "yyyy-MM-dd"),
    gender: "Masculin",
    age: 0,
    guichet: "N/A",
    cashier: "",
    paymentType: paymentTypes[0] || "បង់ពេញថ្លៃ",
    doctor: "",
    notes: "",
    ctScanStandby: "",
    residence: "",
    items: [
      {
        id: Math.random().toString(36).substr(2, 9),
        service: "",
        prestation: "",
        priceUsd: 0,
        quantity: 1,
        unit: "",
      },
    ],
    exchangeRate: 4000,
    amountReceivedUsd: 0,
  });

  const handlePatientFieldChange = (field: 'patientName' | 'patientId', val: string) => {
    // Determine if this is a large instant paste or scan (length jumped by > 4 chars at once,
    // or contains typical QR structural characters).
    const isInstantScan = val.length - (formData[field]?.length || 0) > 4 || 
                          val.includes('|') || val.includes(';') || 
                          val.includes('\t') || val.includes('\n') || 
                          (val.startsWith('{') && val.endsWith('}'));

    setFormData((prev) => ({
      ...prev,
      [field]: val,
    }));

    if (isInstantScan) {
      setTimeout(() => {
        parsePatientScannedData(field, val);
      }, 50);
    }
  };

  const parsePatientScannedData = (field: 'patientName' | 'patientId', val: string) => {
    if (!val) return;
    const trimmed = val.trim();
    if (!trimmed) return;

    // 0. Try JSON Parse first
    try {
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        const parsed = JSON.parse(trimmed);
        if (parsed.patientId || parsed.id || parsed.patientName || parsed.name) {
          setFormData(prev => ({
            ...prev,
            patientId: parsed.patientId || parsed.id || parsed.patient_id || prev.patientId,
            patientName: parsed.patientName || parsed.name || parsed.patient_name || prev.patientName,
            gender: parsed.gender || parsed.sex || prev.gender,
            age: parsed.age !== undefined ? parsed.age : prev.age,
            residence: parsed.residence || prev.residence,
            doctor: parsed.doctor || prev.doctor,
          }));
          return;
        }
      }
    } catch(e) {}

    // 1. Delimiter/National ID QR Format Parsing (Pipe, Semicolon, Tab, Newline or Comma delimited)
    if (trimmed.includes('|') || trimmed.includes(';') || trimmed.includes('\t') || trimmed.includes('\n') || (trimmed.includes(',') && trimmed.split(',').length >= 3) || (trimmed.length > 20 && trimmed.split(' ').length > 4)) {
      let sep: string | RegExp = /[\n|;\t]/;
      if (trimmed.includes('|')) sep = '|';
      else if (trimmed.includes(';')) sep = ';';
      else if (trimmed.includes('\t')) sep = '\t';
      else if (trimmed.includes('\n')) sep = '\n';
      else if (trimmed.includes(',')) sep = ',';
      else sep = /\s{2,}|\n/; // Fallback if no visible delimiters but lots of space

      let parts = typeof sep === 'string' ? trimmed.split(sep) : trimmed.split(sep);
      if (parts.length <= 2 && trimmed.includes(' ')) {
         // Fallback for squashed space-separated
         parts = trimmed.split(/\s+/);
      }
      
      parts = parts.map(p => p.trim()).filter(Boolean);
      
      let parsedId = '';
      let parsedName = '';
      let parsedGender: "Masculin" | "Féminin" = "Masculin";
      let parsedAge: number | undefined = undefined;
      let parsedResidence = '';

      parts.forEach(part => {
        if (!part) return;
        const cleaned = part.replace(/^"|"$/g, '').trim();

        const lower = cleaned.toLowerCase();
        if (lower === 'm' || lower === 'male' || lower === 'masculin' || lower === 'ប្រុស') {
          parsedGender = 'Masculin';
          return;
        }
        if (lower === 'f' || lower === 'female' || lower === 'féminin' || lower === 'ស្រី' || lower === 'feminin') {
          parsedGender = 'Féminin';
          return;
        }

        const dateMatch = cleaned.match(/^(\d{4})[-\/](\d{2})[-\/](\d{2})$/) || cleaned.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})$/);
        if (dateMatch) {
          let year = 1990;
          if (dateMatch[1].length === 4) {
            year = parseInt(dateMatch[1]);
          } else if (dateMatch[3].length === 4) {
            year = parseInt(dateMatch[3]);
          }
          const currentYear = new Date().getFullYear();
          parsedAge = currentYear - year;
          return;
        }
        
        if (/^\d{4}$/.test(cleaned)) {
          const year = parseInt(cleaned);
          if (year > 1900 && year <= new Date().getFullYear()) {
            parsedAge = new Date().getFullYear() - year;
            return;
          }
        }

        if (/^[a-zA-Z0-9-]{4,25}$/.test(cleaned) && /\d/.test(cleaned) && !parsedId) {
          parsedId = cleaned;
          return;
        }

        if (/[\u1780-\u17FF]/.test(cleaned) && cleaned.length > 2 && !parsedName) {
          parsedName = cleaned;
          return;
        }

        if (/^[a-zA-Z\s,.]+$/.test(cleaned) && cleaned.length > 2 && !parsedName) {
          parsedName = cleaned;
          return;
        }

        if ((cleaned.toLowerCase().includes('khum') || cleaned.toLowerCase().includes('sangkat') || cleaned.toLowerCase().includes('prov') || cleaned.toLowerCase().includes('phum') || /[\u1780-\u17FF]/.test(cleaned)) && cleaned.length > 5 && !parsedResidence) {
          parsedResidence = cleaned;
        }
      });

      if (!parsedId) {
        parsedId = parts.find(p => /^[a-zA-Z0-9-]{4,25}$/.test(p)) || parts[0];
      }
      if (!parsedName) {
        parsedName = parts.find(p => p !== parsedId && /^[a-zA-Z\s]+$/.test(p)) || parts[1] || '';
      }

      setFormData((prev) => ({
        ...prev,
        patientId: parsedId || prev.patientId,
        patientName: parsedName || prev.patientName,
        gender: parsedGender,
        age: parsedAge !== undefined ? parsedAge : prev.age,
        residence: parsedResidence || prev.residence,
      }));
    } else {
      // 2. Simple Patient lookup and auto-fill from previous visits
      const cleanId = trimmed;
      let patientInvoices = invoices.filter(inv => 
        !inv.isDeleted && 
        inv.patientId && 
        inv.patientId.toLowerCase().trim() === cleanId.toLowerCase()
      );

      if (field === 'patientName' && patientInvoices.length === 0) {
        // Also try matching by name if scanning name
        patientInvoices = invoices.filter(inv => 
          !inv.isDeleted && 
          inv.patientName && 
          inv.patientName.toLowerCase().trim() === cleanId.toLowerCase()
        );
      }

      if (patientInvoices.length > 0) {
        const sortedInvs = [...patientInvoices].sort((a, b) => 
          new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
        );
        const lastInvoice = sortedInvs[0];

        setFormData((prev) => ({
          ...prev,
          patientId: lastInvoice.patientId || prev.patientId,
          patientName: lastInvoice.patientName || prev.patientName,
          gender: (lastInvoice.gender || lastInvoice.patientGender || prev.gender || "Masculin") as any,
          age: lastInvoice.age !== undefined ? lastInvoice.age : (lastInvoice.patientAge !== undefined ? lastInvoice.patientAge : (prev.age || 0)),
          residence: lastInvoice.residence || prev.residence || "",
          doctor: lastInvoice.doctor || prev.doctor || "",
        }));
      } else {
        setFormData((prev) => ({
          ...prev,
          [field]: cleanId,
        }));
      }
    }
  };

  // Business Rule: Identify restricted payment types based on selected services
  const disabledPaymentTypes = useMemo(() => {
    const items = formData.items || [];
    const disabledSet = new Set<string>();

    paymentRestrictions.forEach(restriction => {
      const isTriggered = items.some(item => 
        restriction.triggerNames.includes(item.service) || 
        restriction.triggerNames.includes(item.prestation)
      );

      if (isTriggered) {
        restriction.disabledPaymentTypes.forEach(type => disabledSet.add(type));
      }
    });

    return Array.from(disabledSet);
  }, [formData.items, paymentRestrictions]);

  // Business Rule: Auto-reset payment type if restricted by service/prestation
  useEffect(() => {
    if (disabledPaymentTypes.includes(formData.paymentType || "")) {
      setFormData((prev) => ({ ...prev, paymentType: paymentTypes[0] || "បង់ពេញថ្លៃ" }));
    }
  }, [disabledPaymentTypes, formData.paymentType, paymentTypes]);

  // Business Rule: Auto-clear doctor if no items require it (only for new invoices)
  useEffect(() => {
    if (editingInvoiceId) return; 

    const shouldShow = formData.items?.some((item) =>
      ["ផ្នែកអេកូសាស្ត្រ", "ផ្នែកវិទ្យាសាស្ត្រ", "ស្កែន", "អេកូ", "វិទ្យុ", "Scan"].some((s) =>
        item.service.toLowerCase().includes(s.toLowerCase())
      )
    );
    
    if (!shouldShow && formData.doctor) {
      setFormData((prev) => ({ ...prev, doctor: "" }));
    }
  }, [formData.items, formData.doctor, editingInvoiceId]);

  // Business Rule: Auto-clear CT-Scan Standby if no items belong to ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន
  useEffect(() => {
    if (!isCtScanStandbyService(formData.items) && formData.ctScanStandby) {
      setFormData((prev) => ({ ...prev, ctScanStandby: "" }));
    }
  }, [formData.items, formData.ctScanStandby]);

  // Business Rule: Auto-fill full payment amount for specific payment types
  useEffect(() => {
    const fullPaymentTypes = ["បង់ពេញថ្លៃ", "បសស", "មូលនិធិ"];
    if (formData.paymentType && fullPaymentTypes.includes(formData.paymentType)) {
      const total = calculateTotal(formData);
      if (formData.amountReceivedUsd !== total) {
        setFormData((prev) => ({ ...prev, amountReceivedUsd: total }));
      }
    }
  }, [formData.paymentType, formData.items]);

  useEffect(() => {
    if (currentUser && !editingInvoiceId) {
      setFormData((prev) => ({ ...prev, cashier: currentUser.name }));
    }
  }, [currentUser, editingInvoiceId]);

  const handleEditInvoice = (inv: Invoice) => {
    if (
      currentUser?.role !== "Administrator" &&
      currentUser?.role !== "Editor" &&
      !currentUser?.permissions?.canEdit
    ) {
      alert("You don't have permission to edit invoices.");
      return;
    }

    // Safely handle possible string array from older versions/Google Sheets
    let safeItems: InvoiceItem[] = [];
    if (Array.isArray(inv.items)) {
      safeItems = inv.items.map((item) => ({ ...item }));
    } else if (typeof inv.items === "string") {
      const parts = (inv.items as string)
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      safeItems = parts.map((part) => ({
        id: Math.random().toString(36).substr(2, 9),
        service: part,
        prestation: part,
        priceUsd: 0,
        quantity: 1,
        unit: "",
      }));
    }

    setEditingInvoiceId(inv.id);
    setFormData({
      ...inv,
      residence: inv.residence || "",
      doctor: inv.doctor || "",
      ctScanStandby: inv.ctScanStandby || "",
      items: safeItems,
      date: inv.createdAt ? safeFormatDate(inv.createdAt, "yyyy-MM-dd") : safeFormatDate(inv.date, "yyyy-MM-dd"),
    });
    setActiveTab("new");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Helper to generate the next sequential invoice number in format INV-000000001
  const getNextInvoiceNumber = (currentInvoices: Invoice[]) => {
    let maxNum = 0;
    currentInvoices.forEach((inv) => {
      if (inv.invoiceNumber && inv.invoiceNumber.startsWith("INV-")) {
        const numPart = inv.invoiceNumber.replace("INV-", "");
        // Extract only digits from the start of the part after INV-
        const digits = numPart.match(/^\d+/);
        if (digits) {
          const num = parseInt(digits[0], 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    });
    const nextNum = maxNum + 1;
    // Format: INV- followed by 9 digits
    return `INV-${nextNum.toString().padStart(9, "0")}`;
  };

  const currentPatientBalance = useMemo(() => {
    if (!formData.patientName && !formData.patientId) return 0;
    const patientInvoices = invoices.filter(inv => 
      !inv.isDeleted && 
      !inv.pendingDeletion &&
      (inv.patientId === formData.patientId || (inv.patientName && formData.patientName && inv.patientName.toLowerCase() === formData.patientName.toLowerCase()))
    );
    return patientInvoices.reduce((sum, inv) => sum + getInvoiceBalance(inv), 0);
  }, [formData.patientId, formData.patientName, invoices]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();

    // Basic Validation
    if (!formData.patientName || !formData.patientId) {
      alert(
        "សូមបញ្ចូលឈ្មោះអ្នកជំងឺ និងលេខសម្គាល់អ្នកជំងឺ! (Please enter Patient Name and Patient ID.)",
      );
      return;
    }

    if (
      !formData.items ||
      formData.items.length === 0 ||
      !formData.items[0].service
    ) {
      alert(
        "សូមបញ្ចូលយ៉ាងហោចណាស់សេវាកម្មមួយ! (Please add at least one service.)",
      );
      return;
    }

    if (!editingInvoiceId) {
      const requiresDoctor = formData.items?.some((item) =>
        ["ផ្នែកអេកូសាស្ត្រ", "ផ្នែកវិទ្យាសាស្ត្រ", "ស្កែន", "អេកូ", "វិទ្យុ", "Scan"].some((s) =>
          item.service.toLowerCase().includes(s.toLowerCase())
        )
      );

      if (requiresDoctor) {
        if (!formData.doctor || !formData.doctorExt) {
          alert("សូមជ្រើសរើសឈ្មោះគ្រូពេទ្យ និងបុព្វបទ (CE, MED, REA, ...)! (Please select Doctor Name and Extension for the selected service.)");
          return;
        }
      }
    }

    setIsSyncing(true);

    if (editingInvoiceId) {
      const originalInvoice = invoices.find(
        (inv) => inv.id === editingInvoiceId,
      );
      if (!originalInvoice) {
        setIsSyncing(false);
        return;
      }

      const changes: any[] = [];
      const compareField = (field: keyof Invoice, label?: string) => {
        const oldVal = originalInvoice[field];
        const newVal = (formData as any)[field];
        if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
          changes.push({
            field: label || field,
            oldValue: oldVal ?? null,
            newValue: newVal ?? null
          });
        }
      };

      compareField('patientName', 'Patient Name');
      compareField('date', 'Date');
      compareField('age', 'Age');
      compareField('gender', 'Gender');
      compareField('guichet', 'Guichet');
      compareField('doctor', 'Doctor');
      compareField('paymentType', 'Payment Type');
      compareField('amountReceivedUsd', 'Amount Received');
      compareField('ctScanStandby', 'CT-Scan Standby');
      compareField('notes', 'Notes');
      
      if (JSON.stringify(originalInvoice.items) !== JSON.stringify(formData.items)) {
         const oldItems = originalInvoice.items || [];
         const newItems = formData.items || [];

         oldItems.forEach((oldItem, idx) => {
           const newItem = newItems[idx];
           if (!newItem) {
             changes.push({ field: `Removed item '${oldItem.service}'`, oldValue: `$${(oldItem.priceUsd * (oldItem.quantity || 1))}`, newValue: 'Deleted' });
           } else {
             if (oldItem.service !== newItem.service) {
               changes.push({ field: `Item ${idx+1} Service`, oldValue: oldItem.service, newValue: newItem.service });
             }
             if (oldItem.priceUsd !== newItem.priceUsd) {
               changes.push({ field: `'${newItem.service}' Price`, oldValue: `$${oldItem.priceUsd}`, newValue: `$${newItem.priceUsd}` });
             }
             if (oldItem.quantity !== newItem.quantity) {
               changes.push({ field: `'${newItem.service}' Qty`, oldValue: oldItem.quantity, newValue: newItem.quantity });
             }
           }
         });
         
         if (newItems.length > oldItems.length) {
            for (let i = oldItems.length; i < newItems.length; i++) {
               changes.push({ field: `Added item '${newItems[i].service}'`, oldValue: '-', newValue: `$${(newItems[i].priceUsd * (newItems[i].quantity || 1))}` });
            }
         }
      }

      const newLog = {
        editedAt: new Date().toISOString(),
        editedBy: currentUser?.name || 'Unknown',
        changes
      };

      const updatedInvoice: Invoice = {
        ...(formData as Invoice),
        id: originalInvoice.id,
        invoiceNumber: originalInvoice.invoiceNumber,
        createdAt: originalInvoice.createdAt || originalInvoice.date,
        items: formData.items || [],
        isEdited: true,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || 'Unknown',
        editLogs: [...(originalInvoice.editLogs || []), newLog],
        _isLocal: true,
      } as any;

      const updatedInvoices = invoices.map((inv) =>
        inv.id === editingInvoiceId ? updatedInvoice : inv,
      );

      setInvoices(updatedInvoices);
      setPrintingInvoice(updatedInvoice);
      setShouldRedirectAfterPrint(true);
      
      try {
        await performSync([updatedInvoice], true);

        // --- NEW LOGIC: Settle previous debt if that item was added ---
        const debtSettlementItem = updatedInvoice.items.find(i => i.service === "Previous Balance Settlement");
        if (debtSettlementItem) {
          const patientId = updatedInvoice.patientId;
          const patientInvoices = invoices.filter(inv => !inv.isDeleted && !inv.pendingDeletion && (inv.patientId === patientId || (inv.patientName && updatedInvoice.patientName && inv.patientName.toLowerCase() === updatedInvoice.patientName.toLowerCase())) && inv.id !== updatedInvoice.id);
          const debtAmount = debtSettlementItem.priceUsd * (debtSettlementItem.quantity || 1);
          
          if (debtAmount > 0) {
            const updatedOldInvoices = distributeBulkPayment(
              patientInvoices,
              debtAmount,
              currentUser?.name || "System",
              `Settled via ${updatedInvoice.invoiceNumber}`
            );
            
            if (updatedOldInvoices.length > 0) {
              const batch = writeBatch(db);
              const newDateStr = getCurrentCambodiaDate().toISOString();
              updatedOldInvoices.forEach(inv => {
                const invRef = doc(db, "invoices", inv.id);
                batch.update(invRef, {
                  paymentHistory: inv.paymentHistory,
                  paymentType: inv.paymentType,
                  updatedAt: newDateStr,
                  updatedBy: currentUser?.name || "System",
                  guichet: inv.guichet || "N/A"
                });
              });
              await batch.commit();
              
              setInvoices(prev => prev.map(inv => {
                const updated = updatedOldInvoices.find(u => u.id === inv.id);
                return updated ? updated : inv;
              }));
            }
          }
        }
      } finally {
        setIsSyncing(false);
      }
    } else {
      let currentInvoices = invoices;

      // 2. Generate next unique sequential invoice number
      const invoiceNumber = getNextInvoiceNumber(currentInvoices);

      const newInvoice: Invoice = {
        ...(formData as Invoice),
        id: Math.random().toString(36).substr(2, 9),
        invoiceNumber: invoiceNumber,
        items: formData.items || [],
        createdAt: getCurrentCambodiaDate().toISOString(),
        _isLocal: true,
      } as any;

      const updatedInvoices = [newInvoice, ...invoices];
      setInvoices(updatedInvoices);
      setPrintingInvoice(newInvoice);
      setShouldRedirectAfterPrint(true);
      
      try {
        await performSync([newInvoice], true);

        // --- NEW LOGIC: Settle previous debt if that item was added ---
        const debtSettlementItem = newInvoice.items.find(i => i.service === "Previous Balance Settlement");
        if (debtSettlementItem) {
          const patientId = newInvoice.patientId;
          const patientInvoices = invoices.filter(inv => !inv.isDeleted && !inv.pendingDeletion && (inv.patientId === patientId || (inv.patientName && newInvoice.patientName && inv.patientName.toLowerCase() === newInvoice.patientName.toLowerCase())) && inv.id !== newInvoice.id);
          const debtAmount = debtSettlementItem.priceUsd * (debtSettlementItem.quantity || 1);
          
          if (debtAmount > 0) {
            const updatedOldInvoices = distributeBulkPayment(
              patientInvoices,
              debtAmount,
              currentUser?.name || "System",
              `Settled via ${newInvoice.invoiceNumber}`
            );
            
            if (updatedOldInvoices.length > 0) {
              const batch = writeBatch(db);
              const newDateStr = getCurrentCambodiaDate().toISOString();
              updatedOldInvoices.forEach(inv => {
                const invRef = doc(db, "invoices", inv.id);
                batch.update(invRef, {
                  paymentHistory: inv.paymentHistory,
                  paymentType: inv.paymentType,
                  updatedAt: newDateStr,
                  updatedBy: currentUser?.name || "System",
                  guichet: inv.guichet || "N/A"
                });
              });
              await batch.commit();
              
              // Update local state for old invoices
              setInvoices(prev => {
                const next = prev.map(inv => {
                  const updated = updatedOldInvoices.find(u => u.id === inv.id);
                  return updated ? updated : inv;
                });
                return next;
              });
            }
          }
        }
        // -------------------------------------------------------------
      } finally {
        setIsSyncing(false);
      }
    }
  };


  const [reportSubTab, setReportSubTab] = useState<"summary" | "archive" | "settlement">(
    "summary",
  );
  const [printingArchive, setPrintingArchive] = useState<any | null>(null);
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [settlementInvoices, setSettlementInvoices] = useState<Invoice[]>([]);
  const [settlementAmount, setSettlementAmount] = useState("");
  const [editingSettlement, setEditingSettlement] = useState<Settlement | null>(null);
  const [settlementToDelete, setSettlementToDelete] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [repaymentInvoice, setRepaymentInvoice] = useState<Invoice | null>(null);
  const [repaymentAmount, setRepaymentAmount] = useState<string>("");
  const [repaymentNote, setRepaymentNote] = useState<string>("");
  const [repaymentDate, setRepaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedPatientWithDebt, setSelectedPatientWithDebt] = useState<Patient | null>(null);
  const [bulkRepaymentAmount, setBulkRepaymentAmount] = useState<string>("");

  if (!firebaseAuthReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <GoogleAuthGate />;
  }

  if (!currentUser) {
    return <CashierLocalLogin onLogin={setCurrentUser} users={users} />;
  }

  const chartData = [
    { name: "Mon", total: 400 },
    { name: "Tue", total: 300 },
    { name: "Wed", total: 600 },
    { name: "Thu", total: 800 },
    { name: "Fri", total: 500 },
    { name: "Sat", total: 200 },
    { name: "Sun", total: 100 },
  ];

  return (
    <>
      <AnimatePresence>
        {isInitialSyncing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center gap-4"
          >
            <div className="w-16 h-16 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin" />
            <div className="flex flex-col items-center gap-2">
              <h2 className="text-xl font-bold text-slate-800">
                ផ្ទៀងផ្ទាត់ទិន្នន័យ (Verifying Data)
              </h2>
              <p className="text-slate-500 animate-pulse">
                កំពុងទាញយកទិន្នន័យចុងក្រោយពី Google Sheets...
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          "flex h-screen print:h-auto transition-colors duration-500 font-sans text-slate-800 overflow-hidden print:overflow-visible print:bg-white",
          viewMode === "pc" ? "bg-slate-50" : "bg-slate-900 border-x-0",
          (printingInvoice || printingArchive) && "print:hidden"
        )}
      >
        {/* Sidebar */}
        <div 
          className={cn(
            "fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm lg:hidden transition-opacity duration-300",
            isSidebarOpen ? "opacity-100" : "opacity-0 pointer-events-none"
          )}
          onClick={() => setSidebarOpen(false)}
        />
        <motion.aside
          initial={false}
          animate={{ 
            width: isSidebarOpen ? (viewMode === "mobile" ? "280px" : "280px") : "0px",
            x: isSidebarOpen ? 0 : -280
          }}
          transition={{ type: "spring", damping: 25, stiffness: 200 }}
          className={cn(
            "bg-white border-r border-slate-200 flex-shrink-0 relative z-50 overflow-hidden print:hidden lg:static",
            !isSidebarOpen && "lg:hidden"
          )}
        >
          <div className="w-[280px] p-6 h-full flex flex-col">
            <div className="flex items-center gap-3 mb-10 px-2">
              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-200">
                <ReceiptText className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 leading-none font-display">
                  BillingSystem
                </h1>
                <span className="text-xs font-semibold text-blue-600 uppercase tracking-widest mt-1 inline-block">
                  Enterprise
                </span>
              </div>
            </div>

            <nav className="flex-1 space-y-2">
              {(currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessLayout) && (
                <SidebarItem
                  icon={LayoutDashboard}
                  label="Layout Design"
                  active={activeTab === "layout"}
                  onClick={() => setActiveTab("layout")}
                />
              )}
              {(currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessUsers) && (
                <SidebarItem
                  icon={UserCircle2}
                  label="User Management"
                  active={activeTab === "users"}
                  onClick={() => setActiveTab("users")}
                />
              )}
              <SidebarItem
                icon={FileText}
                label="Invoices"
                active={activeTab === "invoices"}
                onClick={() => setActiveTab("invoices")}
              />
              <SidebarItem
                icon={PlusCircle}
                label="New Invoice"
                active={activeTab === "new"}
                onClick={() => {
                  setActiveTab("new");
                  resetForm();
                }}
              />
              {(currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessReporting) && (
                <SidebarItem
                  icon={FileSpreadsheet}
                  label="Reporting"
                  active={activeTab === "summary"}
                  onClick={() => setActiveTab("summary")}
                />
              )}
              {(currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessRawAudit) && (
                <SidebarItem
                  icon={ShieldAlert}
                  label="Raw Audit"
                  active={activeTab === "raw_audit"}
                  onClick={() => setActiveTab("raw_audit")}
                />
              )}
              {(currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessSettings) && (
                <SidebarItem
                  icon={SettingsIcon}
                  label="Admin Settings"
                  active={activeTab === "settings"}
                  onClick={() => setActiveTab("settings")}
                />
              )}
            </nav>

            <div className={cn(
              "mt-auto p-4 rounded-2xl border transition-all",
              currentUser.isPremium 
                ? "bg-linear-to-br from-amber-50 to-orange-50 border-amber-100 shadow-sm" 
                : "bg-slate-50 border-slate-100"
            )}>
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center font-bold border-2 shadow-sm relative",
                  currentUser.isPremium
                    ? "bg-amber-100 text-amber-700 border-amber-200"
                    : "bg-blue-100 text-blue-600 border-white"
                )}>
                  {currentUser.name.charAt(0)}
                  {currentUser.isPremium && (
                    <div className="absolute -top-1 -right-1 bg-amber-500 text-white p-0.5 rounded-full border border-white">
                      <Crown className="w-2.5 h-2.5 fill-current" />
                    </div>
                  )}
                </div>
                <div className="overflow-hidden flex-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <p className="text-sm font-bold truncate">
                      {currentUser.name}
                    </p>
                    {currentUser.isPremium && (
                      <span className="bg-amber-500 text-[8px] text-white px-1 py-0.5 rounded font-black uppercase tracking-tighter shrink-0">PRO</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{currentUser.role}</p>
                </div>
                <button
                  onClick={handleGlobalLogout}
                  className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg transition-all"
                  title="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </motion.aside>

        {/* Main Content */}
        <main className="flex-1 flex flex-col min-w-0 overflow-y-auto print:overflow-visible print:h-auto print:bg-white print:overflow-x-visible">
          <header className="h-16 md:h-20 bg-white border-b border-slate-100 px-4 md:px-8 flex items-center justify-between sticky top-0 z-30 shadow-sm shadow-slate-100/50 print:hidden shrink-0">
            <div className="flex items-center gap-3 md:gap-4 overflow-hidden">
              <button
                onClick={() => setSidebarOpen(!isSidebarOpen)}
                className="p-2 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h2 className="text-base md:text-2xl font-bold text-slate-900 truncate font-display tracking-tight">
                {activeTab === "invoices"
                  ? "Invoice List"
                  : activeTab === "summary"
                    ? "Summary Report"
                    : activeTab === "layout"
                      ? "Layout Design"
                      : activeTab === "users"
                        ? "Staff Accounts"
                        : "Create New Invoice"}
              </h2>
              <div
                className={cn(
                  "hidden lg:flex items-center gap-2 px-3 py-1 rounded-full transition-all border group",
                  isSyncing
                    ? "bg-amber-50 border-amber-100"
                    : "bg-emerald-50 border-emerald-100",
                )}
              >
                <div
                  className={cn(
                    "w-1.5 h-1.5 rounded-full",
                    isSyncing
                      ? "bg-amber-500 animate-spin"
                      : "bg-emerald-500 animate-pulse",
                  )}
                />
                <span
                  className={cn(
                    "text-[10px] font-bold uppercase tracking-widest flex items-center gap-2",
                    isSyncing ? "text-amber-700" : "text-emerald-700",
                  )}
                >
                  {isSyncing ? "Verifying Cloud..." : "Cloud Verified"}
                  {!isSyncing &&
                    lastUpdated &&
                    ` ${lastUpdated.toLocaleTimeString()}`}
                  {!isSyncing && (
                    <button
                      onClick={() => {
                        // Firebase uses real-time listeners, manual trigger isn't needed, but keeping for visual feedback
                        setIsSyncing(true);
                        setTimeout(() => setIsSyncing(false), 500);
                      }}
                      className="hover:rotate-180 transition-transform duration-500 p-0.5 rounded-full hover:bg-emerald-100"
                      title="Force Verification with Cloud"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Device Mode Switcher */}
              <div className="flex items-center bg-slate-100/80 backdrop-blur-md p-1 px-1.5 rounded-2xl border border-slate-200/50 shadow-inner">
                <button
                  onClick={() => setViewMode("pc")}
                  className={cn(
                    "p-2 rounded-xl transition-all flex items-center justify-center",
                    viewMode === "pc" 
                      ? "bg-white text-blue-600 shadow-sm border border-blue-100" 
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-200/50"
                  )}
                  title="PC Mode"
                >
                  <Monitor className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode("tablet")}
                  className={cn(
                    "p-2 rounded-xl transition-all flex items-center justify-center",
                    viewMode === "tablet" 
                      ? "bg-white text-blue-600 shadow-sm border border-blue-100" 
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-200/50"
                  )}
                  title="Tablet Mode"
                >
                  <LayoutDashboard className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode("mobile")}
                  className={cn(
                    "p-2 rounded-xl transition-all flex items-center justify-center",
                    viewMode === "mobile" 
                      ? "bg-white text-blue-600 shadow-sm border border-blue-100" 
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-200/50"
                  )}
                  title="Smartphone Mode"
                >
                  <Smartphone className="w-4 h-4" />
                </button>
              </div>

              <div className="relative group hidden md:block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-hover:text-blue-500 transition-colors" />
                <input
                  type="text"
                  placeholder="Search invoices..."
                  className="pl-10 pr-4 py-2 bg-slate-50 border-transparent border focus:border-blue-200 focus:bg-white focus:ring-4 focus:ring-blue-50 rounded-xl w-64 outline-none transition-all placeholder:text-slate-400 text-sm"
                />
              </div>
              <button className="relative p-2 text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                <ReceiptText className="w-5 h-5" />
                <span className="absolute top-1 right-1 w-2 h-2 bg-blue-600 rounded-full border-2 border-white" />
              </button>
            </div>
          </header>

          <div
            className={cn(
              "print:p-0 transition-all duration-500 ease-in-out flex-1 flex flex-col min-h-0",
              viewMode === "mobile"
                ? "p-4 sm:p-6 max-w-[420px] mx-auto border-[12px] border-slate-950 rounded-[3.5rem] bg-white mt-8 mb-8 min-h-[840px] h-[840px] overflow-y-auto relative shadow-[0_0_0_10px_rgba(20,20,30,0.5),0_30px_60px_-15px_rgba(0,0,0,0.3)] scrollbar-hide ring-1 ring-slate-800/10"
                : viewMode === "tablet"
                  ? "p-6 sm:p-10 max-w-[820px] mx-auto border-[14px] border-slate-950 rounded-[2.5rem] bg-white mt-8 mb-8 min-h-[1024px] h-[1024px] overflow-y-auto relative shadow-[0_0_0_10px_rgba(20,20,30,0.5),0_40px_80px_-20px_rgba(0,0,0,0.4)] scrollbar-hide ring-1 ring-slate-800/10"
                  : activeTab === "reports"
                    ? "p-0"
                    : "p-4 md:p-8",
            )}
          >
            {viewMode !== "pc" && (
              <div className={cn(
                "absolute top-0 left-1/2 -translate-x-1/2 flex justify-center items-center gap-2 z-50 bg-slate-950",
                viewMode === "mobile" ? "w-32 h-6 rounded-b-2xl" : "w-48 h-2 rounded-b-lg"
              )}>
                {viewMode === "mobile" && (
                  <>
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-800" />
                    <div className="w-12 h-1 rounded-full bg-slate-800" />
                  </>
                )}
              </div>
            )}
            {viewMode !== "pc" && (
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-32 h-1.5 bg-slate-200 rounded-full z-50 opacity-50" />
            )}
            <AnimatePresence>
              {activeTab === "users" &&
                (currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessUsers) && (
                  <motion.div
                    key="users"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                  >
                    <UserManagement
                      users={users}
                      onUpdateUsers={setUsers}
                    />
                  </motion.div>
                )}

              {activeTab === "settings" &&
                (currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessSettings) && (
                  <motion.div
                    key="settings"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                  >
                    <AdminSettings
                      users={users}
                      setUsers={setUsers}
                      services={services}
                      setServices={setServices}
                      doctors={doctors}
                      setDoctors={setDoctors}
                      currentUser={currentUser}
                      hiddenDoctors={hiddenDoctors}
                      setHiddenDoctors={setHiddenDoctors}
                      paymentRestrictions={paymentRestrictions}
                      setPaymentRestrictions={setPaymentRestrictions}
                      paymentTypes={paymentTypes}
                      setPaymentTypes={setPaymentTypes}
                      invoices={invoices}
                      onBackup={() => handleBackupData()}
                      onRestore={handleRestoreData}
                      onBackupSettings={handleBackupSettings}
                      onRestoreSettings={handleRestoreSettings}
                      onRestoreFromLocalServer={handleRestoreFromLocalServer}
                      onWipeData={handleWipeAllData}
                    />
                  </motion.div>
                )}

              {activeTab === "summary" && 
                (currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessReporting) && (
                <motion.div
                  key="summary"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  {(() => {
                    const filtered = filteredInvoices;
                    const unsettledInvoices = filtered.filter(inv => !inv.settlementId);

                    const unsettled = filtered.filter(
                      (inv) => !inv.settlementId && !inv.settledAt,
                    );
                    const settled = filtered.filter(
                      (inv) => !!inv.settlementId || !!inv.settledAt,
                    );

                    const totalUSD = filtered.reduce(
                      (sum, inv) => sum + calculateTotal(inv),
                      0,
                    );

                    const settledUSD = filtered.reduce((sum, inv) => {
                      if (!inv.settlementId) return sum;
                      const s = settlements.find((item) => item.id === inv.settlementId);
                      
                      if (s) {
                        if (s.totalAmountUsd === 0) return sum + calculateTotal(inv);
                        const invoiceTotal = calculateTotal(inv);
                        const proportionalSettled =
                          s.settledAmountUsd * (invoiceTotal / s.totalAmountUsd);
                        return sum + proportionalSettled;
                      }
                      
                      return sum + calculateTotal(inv);
                    }, 0);

                    const unsettledUSD = totalUSD - settledUSD;

                    return (
                      <>
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="space-y-4">
                            <div>
                              <h2 className="text-xl md:text-4xl font-bold text-slate-900 tracking-tight font-display">
                                Financial Reports
                              </h2>
                              <p className="text-xs md:text-base text-slate-500 mt-1 font-medium">
                                View and export performance data
                              </p>
                            </div>

                            <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-fit overflow-x-auto scrollbar-hide">
                              <button
                                onClick={() => setReportSubTab("summary")}
                                className={cn(
                                  "flex-1 sm:flex-none px-4 md:px-6 py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap",
                                  reportSubTab === "summary"
                                    ? "bg-white text-blue-600 shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                Summary Report
                              </button>
                              <button
                                onClick={() => setReportSubTab("archive")}
                                className={cn(
                                  "flex-1 sm:flex-none px-4 md:px-6 py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap",
                                  reportSubTab === "archive"
                                    ? "bg-white text-blue-600 shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                Archive Report
                              </button>
                              <button
                                onClick={() => setReportSubTab("settlement")}
                                className={cn(
                                  "flex-1 sm:flex-none px-4 md:px-6 py-2 rounded-lg text-xs md:text-sm font-bold transition-all whitespace-nowrap",
                                  reportSubTab === "settlement"
                                    ? "bg-white text-blue-600 shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                Settlement history
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 md:gap-3">
                            <button
                              onClick={handleExportExcel}
                              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all active:scale-95 text-xs md:text-base"
                            >
                              <FileSpreadsheet className="w-4 h-4 md:w-5 md:h-5" />
                              <span>Invoices List</span>
                            </button>
                            {reportSubTab === "summary" ? (
                              <>
                                {(currentUser?.role !== "Cashier" || currentUser?.permissions?.canSettle) && (
                                  <button
                                    onClick={() =>
                                      handleCreateSettlement(unsettledInvoices)
                                    }
                                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all active:scale-95 text-xs md:text-base"
                                  >
                                    <CheckCheck className="w-4 h-4 md:w-5 md:h-5" />
                                    <span>Create Settlement</span>
                                  </button>
                                )}
                                <button
                                  onClick={handleExportSummaryExcel}
                                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all active:scale-95 text-xs md:text-base"
                                >
                                  <FileSpreadsheet className="w-4 h-4 md:w-5 md:h-5" />
                                  <span>Export Report</span>
                                </button>
                              </>
                            ) : reportSubTab === "archive" ? (
                              <>
                                <button
                                  onClick={() => {
                                    const grouped: Record<
                                      string,
                                      Invoice[]
                                    > = {};
                                    filtered.forEach((inv) => {
                                      const dept =
                                        inv.items?.[0]?.service || "General";
                                      if (!grouped[dept]) grouped[dept] = [];
                                      grouped[dept].push(inv);
                                    });
                                    setPrintingArchive({
                                      dateRange: `${dateFrom || "All"} — ${dateTo || "Today"}`,
                                      groupedData: grouped,
                                      managerName: currentUser?.name,
                                    });
                                  }}
                                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-slate-900 text-white rounded-2xl font-bold hover:bg-slate-800 transition-all active:scale-95 text-xs md:text-base"
                                >
                                  <Printer className="w-4 h-4 md:w-5 md:h-5" />
                                  <span>Print Archive</span>
                                </button>
                                <button
                                  onClick={() => {
                                    const grouped: Record<
                                      string,
                                      Invoice[]
                                    > = {};
                                    filtered.forEach((inv) => {
                                      const dept =
                                        inv.items?.[0]?.service || "General";
                                      if (!grouped[dept]) grouped[dept] = [];
                                      grouped[dept].push(inv);
                                    });
                                    const dr = `${dateFrom || "All"} — ${dateTo || "Today"}`;
                                    handleExportArchiveExcel(grouped, dr);
                                  }}
                                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-emerald-600 text-white rounded-2xl font-bold shadow-lg shadow-emerald-200 hover:bg-emerald-700 transition-all active:scale-95 text-xs md:text-base"
                                >
                                  <FileSpreadsheet className="w-4 h-4 md:w-5 md:h-5" />
                                  <span>Export Archive</span>
                                </button>
                              </>
                            ) : reportSubTab === "settlement" ? (
                              <>
                                <button
                                  onClick={() => {
                                    const filteredS = settlements.filter((s) => {
                                      const sd = robustParseDate(s.timestamp);
                                      const sDateStr = sd ? format(sd, "yyyy-MM-dd") : s.timestamp.split("T")[0];
                                      if (
                                        dateFrom &&
                                        sDateStr < dateFrom
                                      )
                                        return false;
                                      if (
                                        dateTo &&
                                        sDateStr > dateTo
                                      )
                                        return false;
                                      if (cashierFilter && s.cashier !== cashierFilter)
                                        return false;
                                      return true;
                                    });
                                    handleExportSettlementHistoryExcel(
                                      filteredS,
                                    );
                                  }}
                                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 md:px-6 py-3 bg-emerald-600 text-white rounded-2xl font-bold shadow-lg shadow-emerald-200 hover:bg-emerald-700 transition-all active:scale-95 text-xs md:text-base"
                                >
                                  <FileSpreadsheet className="w-4 h-4 md:w-5 md:h-5" />
                                  <span>Export History</span>
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>

                        {reportSubTab === "summary" ? (
                          <>
                            <div className="bg-white p-4 md:p-6 rounded-2xl border border-slate-100 shadow-sm grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 md:gap-4">
                              <div className="space-y-1 md:space-y-2 sm:col-span-1 md:col-span-2 lg:col-span-1">
                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                  Select Cashier
                                </label>
                                <select
                                  value={cashierFilter}
                                  onChange={(e) =>
                                    setCashierFilter(e.target.value)
                                  }
                                  className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 transition-all text-sm font-medium"
                                >
                                  <option value="">All Cashiers</option>
                                  {users.map((user: User) => (
                                    <option key={user.id} value={user.name}>
                                      {user.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <MultiSelectDropdown
                                label="Payment Type"
                                placeholder="All Types"
                                options={paymentTypes}
                                selected={paymentTypeFilter}
                                onChange={setPaymentTypeFilter}
                              />
                              <MultiSelectDropdown
                                label="Service"
                                options={uniqueServices}
                                selected={serviceFilter}
                                onChange={setServiceFilter}
                                placeholder="All Services"
                              />
                              <MultiSelectDropdown
                                label="Prestation"
                                options={uniquePrestations}
                                selected={prestationFilter}
                                onChange={setPrestationFilter}
                                placeholder="All Prestations"
                              />
                              <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                                  From Date
                                </label>
                                <input
                                  type="date"
                                  value={dateFrom}
                                  onChange={(e) => setDateFrom(e.target.value)}
                                  className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 transition-all text-sm"
                                />
                              </div>
                              <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                                  To Date
                                </label>
                                <input
                                  type="date"
                                  value={dateTo}
                                  onChange={(e) => setDateTo(e.target.value)}
                                  className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 transition-all text-sm"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  onClick={() => {
                                    setCashierFilter("");
                                    setDateFrom("");
                                    setDateTo("");
                                    setPaymentTypeFilter([]);
                                    setPrestationFilter([]);
                                    setServiceFilter([]);
                                  }}
                                  className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 transition-all text-sm shadow-xl shadow-slate-200 active:scale-95"
                                >
                                  Reset Filters
                                </button>
                              </div>
                            </div>

                            {/* Summary Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                              <StatCard
                                title="Invoices Volume"
                                value={filtered.length.toString()}
                                subValue={`${unsettled.length} Unsettled / ${settled.length} Settled`}
                                icon={ReceiptText}
                                color="text-blue-500"
                              />
                              <StatCard
                                title="Calculated Revenue"
                                value={formatCurrency(totalUSD)}
                                subValue={`Total of all invoices in view`}
                                icon={Banknote}
                                color="text-slate-900"
                              />
                              <div className="bg-linear-to-br from-emerald-500 to-emerald-600 p-8 rounded-[2rem] shadow-xl shadow-emerald-200/50 flex flex-col justify-between group hover:scale-[1.02] transition-all duration-500 relative overflow-hidden">
                                <div className="absolute -right-4 -top-4 opacity-10 group-hover:rotate-12 transition-transform duration-700">
                                  <CheckCheck className="w-32 h-32 text-white" />
                                </div>
                                <div className="relative z-10">
                                  <p className="text-[10px] font-black text-emerald-100 uppercase tracking-[0.2em]">
                                    Settled (Actual)
                                  </p>
                                  <h3 className="text-4xl font-bold text-white mt-2 font-display tracking-tight">
                                    {formatCurrency(settledUSD)}
                                  </h3>
                                  <div className="flex items-center gap-2 mt-4">
                                    <div className="h-1.5 flex-1 bg-white/20 rounded-full overflow-hidden">
                                      <motion.div 
                                        initial={{ width: 0 }}
                                        animate={{ width: `${(settledUSD / (totalUSD || 1)) * 100}%` }}
                                        className="h-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.5)]"
                                      />
                                    </div>
                                    <span className="text-xs font-bold text-white">
                                      {((settledUSD / (totalUSD || 1)) * 100).toFixed(0)}%
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="bg-linear-to-br from-amber-500 to-amber-600 p-8 rounded-[2rem] shadow-xl shadow-amber-200/50 flex flex-col justify-between group hover:scale-[1.02] transition-all duration-500 relative overflow-hidden">
                                <div className="absolute -right-4 -top-4 opacity-10 group-hover:-rotate-12 transition-transform duration-700">
                                  <Wallet className="w-32 h-32 text-white" />
                                </div>
                                <div className="relative z-10">
                                  <p className="text-[10px] font-black text-amber-100 uppercase tracking-[0.2em]">
                                    Unsettled Balance
                                  </p>
                                  <h3 className="text-4xl font-bold text-white mt-2 font-display tracking-tight">
                                    {formatCurrency(totalUSD - settledUSD)}
                                  </h3>
                                  <p className="text-xs font-bold text-amber-100/80 mt-4 flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                                    Awaiting reconciliation
                                  </p>
                                </div>
                              </div>
                              {/* New Patient Debt Card */}
                              <div className="bg-linear-to-br from-red-50 to-red-100 p-8 rounded-[2rem] border border-red-200 shadow-sm flex flex-col justify-between group hover:scale-[1.02] transition-all duration-500 relative overflow-hidden">
                                <div className="absolute -right-4 -top-4 opacity-5 group-hover:rotate-12 transition-transform duration-700">
                                  <AlertCircle className="w-32 h-32 text-red-600" />
                                </div>
                                <div className="relative z-10">
                                  <div className="flex items-center gap-2">
                                    <div className="w-5 h-5 bg-red-600 rounded-full flex items-center justify-center">
                                      <AlertCircle className="w-3 h-3 text-white" />
                                    </div>
                                    <p className="text-[10px] font-black text-red-600 uppercase tracking-[0.2em]">
                                      Total Patient Debt
                                    </p>
                                  </div>
                                  <h3 className="text-4xl font-black text-red-700 mt-2 font-display tracking-tight">
                                    {formatCurrency(filteredInvoices.filter(inv => inv.paymentType === "បណ្តាក់").reduce((sum, inv) => sum + getInvoiceBalance(inv), 0))}
                                  </h3>
                                  <div className="mt-4 flex items-center justify-between">
                                    <p className="text-[10px] font-bold text-red-500 uppercase tracking-widest">
                                      {new Set(filteredInvoices.filter(inv => inv.paymentType === "បណ្តាក់" && getInvoiceBalance(inv) > 0.01).map(inv => inv.patientId || inv.patientName)).size} Indebted Patients
                                    </p>
                                    <span className="text-[10px] font-black text-red-600 px-2 py-0.5 bg-red-200 rounded-lg">High Risk</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <Card title="Detailed Performance By Cashier">
                              <div className="p-0 overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-100">
                                      <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] font-display">
                                        Cashier Name
                                      </th>
                                      <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-center font-display">
                                        Inv. Count
                                      </th>
                                      <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right font-display">
                                        Total (USD)
                                      </th>
                                      <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right font-display">
                                        Total (KHR)
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-50">
                                    {users
                                      .filter(
                                        (u: User) =>
                                          !cashierFilter ||
                                          u.name === cashierFilter,
                                      )
                                      .map((user: User) => {
                                        const userInvoices = filteredInvoices.filter(
                                          (inv) => inv.cashier === user.name,
                                        );

                                        if (
                                          userInvoices.length === 0 &&
                                          cashierFilter
                                        )
                                          return null;
                                        if (
                                          userInvoices.length === 0 &&
                                          !cashierFilter
                                        )
                                          return null;

                                        const uUSD = userInvoices.reduce(
                                          (sum, inv) =>
                                            sum + calculateTotal(inv),
                                          0,
                                        );
                                        const uKHR = userInvoices.reduce(
                                          (sum, inv) =>
                                            sum +
                                            usdToKhr(
                                              calculateTotal(inv),
                                              inv.exchangeRate,
                                            ),
                                          0,
                                        );

                                        return (
                                          <tr
                                            key={user.id}
                                            className="hover:bg-slate-50/50 transition-colors"
                                          >
                                            <td className="px-6 py-4 font-bold text-slate-800">
                                              {user.name}
                                            </td>
                                            <td className="px-6 py-4 text-center font-mono text-sm font-bold text-blue-600">
                                              {userInvoices.length}
                                            </td>
                                            <td className="px-6 py-4 text-right font-bold text-slate-900">
                                              {formatCurrency(uUSD)}
                                            </td>
                                            <td className="px-6 py-4 text-right font-bold text-emerald-600">
                                              {uKHR.toLocaleString()} ៛
                                            </td>
                                          </tr>
                                        );
                                      })}
                                  </tbody>
                                </table>
                              </div>
                            </Card>
                          </>
                        ) : reportSubTab === "archive" ? (
                          /* Archive Report View */
                          <div className="space-y-8">
                            <div className="space-y-2">
                              <p className="text-slate-500 font-medium">Grouped by Service</p>
                            </div>
                            {(() => {
                              const grouped: Record<string, Invoice[]> = {};
                              filtered.forEach((inv) => {
                                const dept = inv.items?.[0]?.service || "General";
                                if (!grouped[dept]) grouped[dept] = [];
                                grouped[dept].push(inv);
                              });

                              return Object.entries(grouped).map(([dept, items]) => (
                                <div
                                  key={dept}
                                  className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden"
                                >
                                  <div className="bg-slate-50 px-6 py-3 border-b border-slate-100 flex justify-between items-center">
                                    <h3 className="font-black text-slate-800 uppercase tracking-tight">
                                      ផ្នែក {dept}
                                    </h3>
                                    <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-[10px] font-black uppercase">
                                      {items.length} Invoices
                                    </span>
                                  </div>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-slate-50/50 text-slate-400 font-black uppercase tracking-widest border-b border-slate-100">
                                          <th className="px-6 py-4">Patient Name</th>
                                          <th className="px-6 py-4">ID / Gender / Age</th>
                                          <th className="px-6 py-4">Prestations</th>
                                          <th className="px-6 py-4">Cashier</th>
                                          <th className="px-4 py-4 text-right">Total ($)</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {items.map((inv) => (
                                          <tr
                                            key={inv.id}
                                            className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors"
                                          >
                                            <td className="px-6 py-4">
                                              <div className="font-bold text-slate-900 font-khmer">
                                                {inv.patientName}
                                              </div>
                                            </td>
                                            <td className="px-6 py-4">
                                              <div className="font-mono text-slate-500">
                                                {inv.patientId}
                                              </div>
                                              <div className="text-[10px] text-slate-400">
                                                {inv.gender} • {inv.age}y
                                              </div>
                                            </td>
                                            <td className="px-6 py-4 text-slate-600 font-khmer line-clamp-2">
                                              {inv.items?.map((i) => i.prestation).join(", ")}
                                            </td>
                                            <td className="px-6 py-4">
                                              <div className="text-slate-600 font-medium">
                                                {inv.cashier}
                                              </div>
                                            </td>
                                            <td className="px-4 py-4 text-right">
                                              <div className="font-black text-slate-900">
                                                {formatCurrency(calculateTotal(inv))}
                                              </div>
                                            </td>
                                          </tr>
                                        ))}
                                        <tr className="bg-slate-50/30">
                                          <td
                                            colSpan={4}
                                            className="px-6 py-3 text-right font-bold text-slate-400 uppercase text-[10px]"
                                          >
                                            Subtotal
                                          </td>
                                          <td className="px-4 py-3 text-right font-black text-blue-600">
                                            {formatCurrency(
                                              items.reduce(
                                                (sum, inv) => sum + calculateTotal(inv),
                                                0,
                                              ),
                                            )}
                                          </td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              ));
                            })()}
                          </div>
                        ) : (
                          /* Settlement History View */
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                              {settlements
                                .filter((s) => {
                                  const sd = robustParseDate(s.timestamp);
                                  const sDateStr = sd ? format(sd, "yyyy-MM-dd") : s.timestamp.split("T")[0];
                                  if (dateFrom && sDateStr < dateFrom)
                                    return false;
                                  if (dateTo && sDateStr > dateTo)
                                    return false;
                                  return true;
                                })
                                .sort(
                                  (a, b) =>
                                    new Date(b.timestamp).getTime() -
                                    new Date(a.timestamp).getTime(),
                                )
                                .map((s) => (
                                  <motion.div
                                    key={s.id}
                                    whileHover={{ y: -4 }}
                                    className="bg-white rounded-[2rem] border border-slate-100 shadow-xl shadow-slate-200/40 overflow-hidden group transition-all"
                                  >
                                    {/* Card Header */}
                                    <div className="p-6 pb-4 flex justify-between items-start">
                                      <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all duration-500 shadow-inner">
                                          <History className="w-6 h-6" />
                                        </div>
                                        <div>
                                          <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                            ID: {s.id.split('_').pop()}
                                          </h4>
                                          <p className="text-xs font-bold text-slate-800">
                                            {safeFormatDate(s.timestamp, "MMM dd, yyyy")}
                                          </p>
                                        </div>
                                      </div>
                                      <div className="px-3 py-1 bg-emerald-50 text-emerald-600 rounded-full text-[10px] font-black uppercase tracking-tighter border border-emerald-100/50">
                                        Settled
                                      </div>
                                    </div>

                                    {/* Amount Section */}
                                    <div className="px-6 py-4">
                                      <div className="p-5 bg-slate-50 rounded-3xl border border-slate-100 relative overflow-hidden group-hover:bg-blue-50/50 group-hover:border-blue-100 transition-all duration-500">
                                        <div className="absolute top-0 right-0 -mr-4 -mt-4 w-16 h-16 bg-blue-100/20 rounded-full blur-xl" />
                                        
                                        <p className="text-[10px] font-black tracking-widest text-slate-400 uppercase mb-1">
                                          Settled Amount
                                        </p>
                                        <div className="flex items-baseline gap-2">
                                          <span className="text-3xl font-black text-slate-900 group-hover:text-blue-600 transition-colors">
                                            ${s.settledAmountUsd.toFixed(2)}
                                          </span>
                                          <span className="text-xs font-bold text-slate-400">USD</span>
                                        </div>
                                        <div className="mt-2 flex items-center justify-between">
                                          <div className="flex items-center gap-1.5">
                                            <div className="w-1 h-1 bg-emerald-400 rounded-full" />
                                            <span className="text-sm font-black text-emerald-600">
                                              {s.settledAmountKhr?.toLocaleString()} ៛
                                            </span>
                                          </div>
                                          <span className="text-[10px] font-bold text-slate-400">Rate: 4,000</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Stats Row */}
                                    <div className="px-6 py-2 flex items-center gap-6">
                                      <div className="flex flex-col">
                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Invoices</span>
                                        <span className="text-sm font-bold text-slate-700">{s.totalInvoices} Items</span>
                                      </div>
                                      <div className="flex flex-col">
                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Cashier</span>
                                        <span className="text-sm font-bold text-slate-700">{s.cashier}</span>
                                      </div>
                                    </div>

                                    {/* Action Bar */}
                                    <div className="mt-auto p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between rounded-b-[2.5rem]">
                                      <button
                                        onClick={() => handleExportSettlementExcel(s)}
                                        className="flex items-center gap-2 px-4 py-2 bg-white text-slate-600 hover:text-emerald-600 font-bold text-xs rounded-xl border border-slate-200 hover:border-emerald-200 hover:bg-emerald-50 transition-all shadow-sm active:scale-95"
                                      >
                                        <FileSpreadsheet className="w-4 h-4" />
                                        Export Report
                                      </button>
                                      
                                      <div className="flex items-center gap-2">
                                        {(currentUser?.role === "Administrator" || currentUser?.role === "Editor" || currentUser?.permissions?.canSettle) && (
                                          <>
                                            <button
                                              onClick={() => handleEditSettlement(s)}
                                              className="p-2.5 bg-amber-50 text-amber-600 rounded-xl border border-amber-100 hover:bg-amber-100 transition-all shadow-sm active:scale-95 group/btn"
                                              title="Edit record"
                                            >
                                              <Edit className="w-4 h-4 group-hover/btn:scale-110 transition-transform" />
                                            </button>
                                            <button
                                              onClick={() => handleDeleteSettlement(s.id)}
                                              className="p-2.5 bg-red-50 text-red-600 rounded-xl border border-red-100 hover:bg-red-100 transition-all shadow-sm active:scale-95 group/btn"
                                              title="Delete record"
                                            >
                                              <Trash2 className="w-4 h-4 group-hover/btn:scale-110 transition-transform" />
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  </motion.div>
                                ))}
                            </div>
                          </div>
                        )}
                      </>
                    )
                  })()}
                </motion.div>
              )}

              {activeTab === "layout" && 
                (currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessLayout) && (
                <motion.div
                  key="layout"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="max-w-4xl mx-auto"
                >
                  <LayoutDesigner
                    currentElements={printLayout}
                    onLayoutChange={(newLayout) => updateCloudLayout(newLayout)}
                  />
                </motion.div>
              )}

              {activeTab === "reports" && (
                <motion.div
                  key="reports"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="h-full"
                >
                  <ReportsView invoices={invoices.filter(inv => !inv.isDeleted && !inv.pendingDeletion)} />
                </motion.div>
              )}

              {activeTab === "raw_audit" && (currentUser?.role === "Administrator" || currentUser?.permissions?.canAccessRawAudit) && (
                <motion.div
                  key="raw_audit"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="h-full"
                >
                  <RawAuditReport invoices={invoices} />
                </motion.div>
              )}

              {activeTab === "invoices" && (
                <motion.div
                  key="invoices"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-6"
                >
                  <>
                    <div className="flex flex-col gap-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-4">
                            <h3 className="text-lg font-bold text-slate-800">
                              Invoices History
                            </h3>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                Real-time Sync Active
                                {lastUpdated &&
                                  ` • Last synced: ${lastUpdated.toLocaleTimeString()}`}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">

                            <button
                              onClick={handleSyncToSheets}
                              disabled={isSyncing}
                              className={cn(
                                "px-4 py-2.5 rounded-xl font-semibold flex items-center gap-2 transition-all shadow-lg",
                                isSyncing
                                  ? "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                                  : "bg-emerald-800 text-white hover:bg-emerald-900 shadow-emerald-200 active:scale-95",
                              )}
                              title="Sync to Google Sheets (via Script)"
                            >
                              {isSyncing ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <CloudUpload className="w-4 h-4" />
                              )}
                              {isSyncing ? "Syncing..." : "Sync to Sheets"}
                            </button>

                            <button
                              onClick={() => {
                                setActiveTab("new");
                                resetForm();
                              }}
                              className="bg-blue-600 text-white px-4 py-2.5 rounded-xl font-semibold flex items-center gap-2 hover:bg-blue-700 transition-colors shadow-lg shadow-blue-200"
                            >
                              <PlusCircle className="w-4 h-4" />
                              Create New
                            </button>
                          </div>
                        </div>

                        {/* Filter Bar */}
                        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm grid grid-cols-1 md:grid-cols-5 lg:grid-cols-6 gap-4">
                          <div className="relative">
                            <select
                              value={statusFilter}
                              onChange={(e) => {
                                const newStatus = e.target.value as any;
                                setStatusFilter(newStatus);
                                if (newStatus === "pending" || newStatus === "deleted") {
                                  setSearchQuery("");
                                  setDateFrom("");
                                  setDateTo("");
                                  setCashierFilter("");
                                  setPaymentTypeFilter([]);
                                  setPrestationFilter([]);
                                  setServiceFilter([]);
                                }
                              }}
                              className="w-full h-full pl-4 pr-10 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-200 transition-all text-sm appearance-none font-bold text-slate-700"
                            >
                              <option value="active">Active</option>
                              <option value="pending">Pending Delete</option>
                              {currentUser?.role !== "Cashier" && (
                                <option value="deleted">Deleted</option>
                              )}
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          </div>
                          <div className="relative lg:col-span-2">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Search name, ID, or INV..."
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-200 transition-all text-sm"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400 uppercase">
                              From
                            </span>
                            <input
                              type="date"
                              value={dateFrom}
                              onChange={(e) => setDateFrom(e.target.value)}
                              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-200 transition-all text-sm"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400 uppercase">
                              To
                            </span>
                            <input
                              type="date"
                              value={dateTo}
                              onChange={(e) => setDateTo(e.target.value)}
                              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-200 transition-all text-sm"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400 uppercase">
                              Type
                            </span>
                            <select
                              value={paymentTypeFilter[0] || ""}
                              onChange={(e) => setPaymentTypeFilter(e.target.value ? [e.target.value] : [])}
                              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-200 transition-all text-sm"
                            >
                              <option value="">All</option>
                              <option value="បង់ពេញថ្លៃ">បង់ពេញថ្លៃ</option>
                              <option value="បសស">បសស</option>
                              <option value="មូលនិធិ">មូលនិធិ</option>
                              <option value="លើកលែង">លើកលែង</option>
                              <option value="បណ្តាក់">បណ្តាក់</option>
                            </select>
                          </div>
                          <button
                            onClick={resetFilters}
                            className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all active:scale-95 flex items-center justify-center gap-2"
                          >
                            <RefreshCw className="w-4 h-4" />
                            Reset
                          </button>
                        </div>
                      </div>

                      <Card className="p-0 overflow-hidden border-none sm:border sm:border-slate-100 shadow-none sm:shadow-sm bg-transparent sm:bg-white">
                        {/* Desktop Table View */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50/50 border-b border-slate-100/80">
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em]">
                                  Invoice No
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em]">
                                  Patient
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Date
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Cashier
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Prestation
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Total ($)
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Paid ($)
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Balance ($)
                                </th>
                                <th className="px-6 py-5 text-[11px] font-black text-slate-500 uppercase tracking-[0.1em] text-center">
                                  Actions
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {paginatedInvoices.map((inv) => (
                                <tr
                                  key={inv.id}
                                  className="hover:bg-slate-50/50 transition-colors"
                                >
                                  <td className="px-6 py-5">
                                    <span className="font-mono text-sm font-black text-slate-900 bg-slate-100/80 px-2 py-1 rounded-lg border border-slate-200/50">
                                      {inv.invoiceNumber}
                                    </span>
                                  </td>
                                  <td className="px-6 py-5">
                                    <div className="flex flex-col items-start leading-tight">
                                      <p className="font-black text-slate-900 text-base tracking-tight">
                                        {inv.patientName}
                                      </p>
                                      <span className="text-xs font-bold text-slate-400 mt-0.5">
                                        {inv.patientId} {(inv.gender || inv.patientGender) && `(${inv.age || inv.patientAge}${inv.gender?.startsWith('M') || inv.patientGender?.startsWith('M') ? 'M' : 'F'})`}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-5 text-center">
                                    <p className="font-bold text-slate-700 text-base">
                                      {safeFormatDate(inv.createdAt || inv.date, "dd/MM/yyyy")}
                                    </p>
                                    <p className="text-xs font-semibold text-slate-400 mt-1 inline-flex items-center gap-1 bg-slate-50 border border-slate-100/50 px-1.5 py-0.5 rounded-md">
                                      <Clock className="w-3 h-3 text-slate-400" />
                                      {safeFormatDate(inv.createdAt || inv.date, "HH:mm")}
                                    </p>
                                    {inv.ctScanStandby && (
                                      <p className="text-[10px] text-blue-600 font-bold mt-2 leading-tight max-w-[140px] mx-auto">
                                        CT-Scan: {inv.ctScanStandby}
                                      </p>
                                    )}
                                    {inv.notes && (
                                      <p className="text-[10px] text-amber-600 font-bold mt-1 leading-tight max-w-[120px] mx-auto">
                                        {inv.notes}
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-6 py-5 text-center">
                                    <div className="inline-flex flex-col items-center">
                                      <p className="font-bold text-slate-700 text-sm flex items-center gap-1 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-lg">
                                        <UserIcon className="w-3 h-3 text-slate-400" />
                                        <span>{inv.cashier || "N/A"}</span>
                                      </p>
                                      {inv.guichet && inv.guichet !== "N/A" && (
                                        <span className="text-[10px] font-semibold text-slate-400 mt-1 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100">
                                          Guichet: {inv.guichet}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-6 py-5">
                                    <div className="flex flex-col items-center leading-tight">
                                      {Array.isArray(inv.items) && inv.items.length > 0 ? (
                                        <>
                                          <p className="font-black text-slate-800 text-base text-center">
                                            {inv.items[0].service}
                                          </p>
                                          <p className="text-xs font-bold text-slate-400 mt-0.5 text-center">
                                            {inv.items[0].prestation}
                                          </p>
                                        </>
                                      ) : (
                                        <p className="font-black text-slate-800 text-base text-center">
                                          {typeof inv.items === 'string' ? inv.items : 'No items'}
                                        </p>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-6 py-5 text-center">
                                    <p className="font-black text-slate-900 text-base tracking-tight">
                                      {formatCurrency(calculateTotal(inv))}
                                    </p>
                                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-0.5 block">
                                      {inv.paymentType}
                                    </span>
                                  </td>
                                  <td className="px-6 py-5 text-center">
                                    <p className="font-black text-blue-600 text-base tracking-tight">
                                      {formatCurrency(getInvoicePaidAmount(inv))}
                                    </p>
                                  </td>
                                  <td className="px-6 py-5 text-center">
                                    <p className={cn(
                                      "font-black text-base tracking-tight",
                                      getInvoiceBalance(inv) > 0.01 ? "text-orange-600" : "text-emerald-600"
                                    )}>
                                      {formatCurrency(getInvoiceBalance(inv))}
                                    </p>
                                  </td>
                                  <td className="px-6 py-5">
                                    <div className="flex items-center justify-center gap-4">
                                      {inv.pendingDeletion ? (
                                        <>
                                          {(currentUser?.role === "Administrator" || currentUser?.role === "Editor") && (
                                            <>
                                              <button
                                                onClick={() => handleDeleteInvoice(inv.id)}
                                                className="bg-emerald-50 text-emerald-600 p-2 rounded-lg hover:bg-emerald-600 hover:text-white transition-all"
                                                title="Approve Deletion"
                                              >
                                                <Check className="w-4.5 h-4.5" />
                                              </button>
                                              <button
                                                onClick={() => handleRejectDeletion(inv)}
                                                className="bg-slate-50 text-slate-400 p-2 rounded-lg hover:bg-slate-200 hover:text-slate-600 transition-all"
                                                title="Reject Deletion"
                                              >
                                                <X className="w-4.5 h-4.5" />
                                              </button>
                                            </>
                                          )}
                                          {currentUser?.role === "Cashier" && (
                                            <span className="text-[10px] font-bold text-orange-500 uppercase italic">Pending Approval</span>
                                          )}
                                        </>
                                      ) : inv.isDeleted ? (
                                        <>
                                          {(currentUser?.role === "Administrator" || currentUser?.role === "Editor") && (
                                            <button
                                              onClick={() => handleRestoreInvoice(inv)}
                                              className="bg-blue-50 text-blue-600 p-2 rounded-lg hover:bg-blue-600 hover:text-white transition-all flex items-center gap-1 px-3"
                                              title="Restore Invoice"
                                            >
                                              <History className="w-4 h-4" />
                                              <span className="text-xs font-black">Restore</span>
                                            </button>
                                          )}
                                        </>
                                      ) : (
                                        <>
                                          {(currentUser?.role === "Administrator" ||
                                            currentUser?.role === "Editor" ||
                                            currentUser?.permissions?.canEdit) && (
                                            <button
                                              onClick={() => handleEditInvoice(inv)}
                                              className="text-orange-500 hover:text-orange-600 transition-colors"
                                              title="Edit Invoice"
                                            >
                                              <Edit className="w-4.5 h-4.5" />
                                            </button>
                                          )}
                                          <button
                                            onClick={() => setPrintingInvoice(inv)}
                                            className="text-blue-600 hover:text-blue-700 transition-colors"
                                            title="Print Invoice"
                                          >
                                            <Printer className="w-4.5 h-4.5" />
                                          </button>
                                          {(currentUser?.role === "Administrator" ||
                                            currentUser?.role === "Editor" ||
                                            currentUser?.role === "Cashier" ||
                                            currentUser?.permissions?.canDelete) && (
                                            <button
                                              onClick={() => handleDeleteInvoice(inv.id)}
                                              className={cn(
                                                "p-1 rounded transition-colors",
                                                currentUser?.role === "Cashier" ? "text-orange-500 hover:bg-orange-50" : "text-rose-500 hover:text-rose-600"
                                              )}
                                              title={currentUser?.role === "Cashier" ? "Request Delete" : "Delete Invoice"}
                                            >
                                              <Trash2 className="w-4.5 h-4.5" />
                                            </button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile List View */}
                        <div className="md:hidden space-y-4 px-2 pb-10">
                          {paginatedInvoices.map((inv) => (
                            <div 
                              key={inv.id} 
                              className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm space-y-4"
                            >
                              <div className="flex justify-between items-start">
                                <span className="font-mono text-[13px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded">
                                  {inv.invoiceNumber}
                                </span>
                                <span className="text-xs text-slate-400 font-medium flex items-center gap-1.5">
                                  <span>{safeFormatDate(inv.createdAt || inv.date, "dd MMM yyyy")}</span>
                                  <span className="text-slate-300">•</span>
                                  <span className="inline-flex items-center gap-0.5 font-semibold text-slate-500">
                                    <Clock className="w-3 h-3 text-slate-400" />
                                    {safeFormatDate(inv.createdAt || inv.date, "HH:mm")}
                                  </span>
                                </span>
                              </div>
                              
                              <div>
                                <h4 className="font-bold text-slate-900 text-base">{inv.patientName}</h4>
                                <div className="text-xs text-slate-500 mt-1 flex flex-col gap-1.5">
                                  <span>ID: {inv.patientId}</span>
                                  {inv.cashier && (
                                    <span className="inline-flex items-center gap-1 text-slate-600 bg-slate-50 border border-slate-100/50 px-1.5 py-0.5 rounded-md self-start font-medium class-cashier-tag">
                                      <UserIcon className="w-3 h-3 text-slate-400" />
                                      <span>Cashier: {inv.cashier} {inv.guichet && inv.guichet !== "N/A" && `(${inv.guichet})`}</span>
                                    </span>
                                  )}
                                  {inv.doctor && (
                                    <span className="text-blue-500 italic">Dr. {inv.doctor}</span>
                                  )}
                                  {inv.ctScanStandby && (
                                    <span className="text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded-lg mt-1 inline-block">
                                      CT-Scan Standby: {inv.ctScanStandby}
                                    </span>
                                  )}
                                  {inv.notes && (
                                    <span className="text-amber-600 font-medium bg-amber-50 px-2 py-0.5 rounded-lg mt-1 inline-block">
                                      Note: {inv.notes}
                                    </span>
                                  )}
                                </div>
                              </div>
                              
                              <div className="py-3 border-y border-slate-50">
                                {Array.isArray(inv.items) && inv.items.length > 0 ? (
                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-slate-700">{inv.items[0].prestation}</p>
                                    <p className="text-[10px] text-slate-500 uppercase tracking-wider">{inv.items[0].service}</p>
                                    {inv.items.length > 1 && (
                                      <span className="text-[10px] text-blue-500 font-bold block mt-1">
                                        +{inv.items.length - 1} more items
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <p className="text-xs text-slate-400 italic">No services listed</p>
                                )}
                              </div>
                              
                              <div className="flex justify-between items-center">
                                <div>
                                  <p className="text-lg font-bold text-slate-900 leading-tight">
                                    {formatCurrency(calculateTotal(inv))}
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-mono">
                                    {usdToKhr(calculateTotal(inv)).toLocaleString()} ៛
                                  </p>
                                  {inv.paymentType === "បណ្តាក់" && (
                                    <div className="mt-2 space-y-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                                        <span className="text-[10px] font-bold text-blue-600 uppercase">Paid: {formatCurrency(getInvoicePaidAmount(inv))}</span>
                                      </div>
                                      {getInvoiceBalance(inv) > 0.01 ? (
                                        <div className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span>
                                          <span className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">
                                            Balance: {formatCurrency(getInvoiceBalance(inv))}
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                          <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Fully Paid</span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-2 justify-end max-w-[150px]">
                                  {inv.pendingDeletion ? (
                                    <>
                                      {(currentUser?.role === "Administrator" || currentUser?.role === "Editor") && (
                                        <>
                                          <button
                                            onClick={() => handleDeleteInvoice(inv.id)}
                                            className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl transition-colors"
                                          >
                                            <Check className="w-5 h-5" />
                                          </button>
                                          <button
                                            onClick={() => handleRejectDeletion(inv)}
                                            className="p-2.5 bg-slate-50 text-slate-400 rounded-xl transition-colors"
                                          >
                                            <X className="w-5 h-5" />
                                          </button>
                                        </>
                                      )}
                                      {currentUser?.role === "Cashier" && (
                                        <span className="text-[10px] font-bold text-orange-500 uppercase italic">Pending Approval</span>
                                      )}
                                    </>
                                  ) : inv.isDeleted ? (
                                    <>
                                      {(currentUser?.role === "Administrator" || currentUser?.role === "Editor") && (
                                        <button
                                          onClick={() => handleRestoreInvoice(inv)}
                                          className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 rounded-xl font-bold shadow-sm"
                                        >
                                          <History className="w-4 h-4" />
                                          <span className="text-xs">Restore</span>
                                        </button>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      {inv.paymentType === "បណ្តាក់" && getInvoiceBalance(inv) > 0.01 && (
                                        <button
                                          onClick={() => {
                                            setRepaymentInvoice(inv);
                                            setRepaymentAmount(getInvoiceBalance(inv).toFixed(2));
                                          }}
                                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-xl text-[10px] font-bold"
                                        >
                                          <Banknote className="w-3.5 h-3.5" /> Repay
                                        </button>
                                      )}
                                      <button
                                        onClick={() => setPrintingInvoice(inv)}
                                        className="p-2.5 bg-blue-50 text-blue-600 rounded-xl transition-colors"
                                      >
                                        <Printer className="w-5 h-5" />
                                      </button>
                                      {(currentUser?.role === "Administrator" || currentUser?.role === "Editor" || currentUser?.permissions?.canEdit) && (
                                        <button
                                          onClick={() => handleEditInvoice(inv)}
                                          className="p-2.5 bg-orange-50 text-orange-500 rounded-xl transition-colors"
                                        >
                                          <Edit className="w-5 h-5" />
                                        </button>
                                      )}
                                      {(currentUser?.role === "Administrator" ||
                                        currentUser?.role === "Editor" ||
                                        currentUser?.role === "Cashier" ||
                                        currentUser?.permissions?.canDelete) && (
                                        <button
                                          onClick={() => handleDeleteInvoice(inv.id)}
                                          className={cn(
                                            "p-2.5 rounded-xl transition-colors",
                                            currentUser?.role === "Cashier" ? "bg-orange-50 text-orange-500" : "bg-rose-50 text-rose-500"
                                          )}
                                        >
                                          <Trash2 className="w-5 h-5" />
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="p-4 md:p-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-slate-500">Show</span>
                            <select
                              value={invoicesPerPage}
                              onChange={(e) => {
                                setInvoicesPerPage(Number(e.target.value));
                                setInvoicesPage(1);
                              }}
                              className="px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 bg-white outline-none focus:ring-2 focus:ring-blue-100"
                            >
                              {[10, 20, 50, 100].map(limit => (
                                <option key={limit} value={limit}>{limit}</option>
                              ))}
                            </select>
                            <span className="text-sm text-slate-500">entries</span>
                          </div>
                          
                          <div className="flex items-center gap-4">
                            <button
                              onClick={() => setInvoicesPage(p => Math.max(1, p - 1))}
                              disabled={invoicesPage === 1}
                              className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                            >
                              Previous
                            </button>
                            <span className="text-sm font-medium text-slate-500">
                              Page {invoicesPage} of {totalPages || 1}
                            </span>
                            <button
                              onClick={() => setInvoicesPage(p => Math.min(totalPages, p + 1))}
                              disabled={invoicesPage === totalPages || totalPages === 0}
                              className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                            >
                              Next
                            </button>
                          </div>
                        </div>
                      </Card>
                    </>
                </motion.div>
              )}

              {activeTab === "new" && (
                <motion.div
                  key="new"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="max-w-7xl mx-auto"
                >
                  <form onSubmit={handleCreateInvoice} className="space-y-6">
                    <Card
                      title="Patient & Invoice Information"
                      className="relative z-50"
                    >
                      <div className="mb-6 pb-6 border-b border-slate-100">
                        <HospitalPatientLookup
                          formData={formData}
                          setFormData={setFormData}
                          invoices={invoices}
                          paymentTypes={paymentTypes}
                          services={services}
                          paymentRestrictions={paymentRestrictions}
                          cashierName={currentUser?.name || ""}
                          onPatientLoaded={(loaded) => {
                            const unpaidInvoices = invoices
                              .filter(
                                (inv) =>
                                  !inv.isDeleted &&
                                  !inv.pendingDeletion &&
                                  (inv.patientId === loaded.patientId ||
                                    (inv.patientName &&
                                      loaded.patientName &&
                                      inv.patientName.toLowerCase() ===
                                        loaded.patientName.toLowerCase())) &&
                                  getInvoiceBalance(inv) > 0.01
                              )
                              .sort(
                                (a, b) =>
                                  new Date(a.date).getTime() -
                                  new Date(b.date).getTime()
                              );
                            if (unpaidInvoices.length > 0) {
                              setRepaymentInvoice(unpaidInvoices[0]);
                              setRepaymentAmount(
                                getInvoiceBalance(unpaidInvoices[0]).toFixed(2)
                              );
                            }
                          }}
                        />
                        <label className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-2 block">
                          Smart Patient Search (History)
                        </label>
                        <PatientSearch 
                          currentId={formData.patientId || ""}
                          currentName={formData.patientName || ""}
                          onSelect={(p: Patient) => {
                            // Find the most recent invoice for this patient to pre-fill data
                            const patientInvoices = invoices.filter(inv => !inv.isDeleted && !inv.pendingDeletion && (inv.patientId === p.patientId || (inv.patientName && p.patientName && inv.patientName.toLowerCase() === p.patientName.toLowerCase())));
                            const lastInvoice = patientInvoices.length > 0 
                              ? [...patientInvoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
                              : null;

                            // Populate form with best available data
                            setFormData({
                              ...formData,
                              patientId: p.patientId,
                              patientName: p.patientName,
                              gender: (lastInvoice?.gender || lastInvoice?.patientGender || p.patientGender || "Masculin") as any,
                              age: lastInvoice?.age || lastInvoice?.patientAge || (typeof p.patientAge === 'string' ? parseInt(p.patientAge) || 0 : p.patientAge || 0),
                              residence: lastInvoice?.residence || p.residence || formData.residence || "",
                              doctor: lastInvoice?.doctor || formData.doctor || "",
                              items: formData.items
                            });

                            // Check for debt
                            if ((p.outstandingBalance || 0) > 0.01) {
                              // Find unpaid invoices for this patient
                              const unpaidInvoices = invoices.filter(inv => 
                                !inv.isDeleted && 
                                !inv.pendingDeletion && 
                                (inv.patientId === p.patientId || (inv.patientName && p.patientName && inv.patientName.toLowerCase() === p.patientName.toLowerCase())) && 
                                getInvoiceBalance(inv) > 0.01
                              ).sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());

                              if (unpaidInvoices.length > 0) {
                                setRepaymentInvoice(unpaidInvoices[0]);
                                setRepaymentAmount(getInvoiceBalance(unpaidInvoices[0]).toFixed(2));
                              }
                            }
                          }}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                        <div className="space-y-2">
                          <div className="flex justify-between items-center">
                            <label className="text-sm font-bold text-slate-700">
                              Patient Name
                            </label>
                            {currentPatientBalance > 0.01 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPatientWithDebt({
                                    patientId: formData.patientId || "",
                                    patientName: formData.patientName || "",
                                    patientGender: formData.gender as "Masculin" | "Féminin",
                                    patientAge: formData.age || 0,
                                    outstandingBalance: currentPatientBalance,
                                    debtInvoices: invoices.filter(inv => !inv.isDeleted && !inv.pendingDeletion && (inv.patientId === formData.patientId || (inv.patientName && formData.patientName && inv.patientName.toLowerCase() === formData.patientName.toLowerCase())) && getInvoiceBalance(inv) > 0)
                                  });
                                }}
                                className="text-[10px] font-black text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-100 flex items-center gap-1 animate-pulse hover:bg-orange-100 transition-colors"
                              >
                                Previous Debt: ${currentPatientBalance.toFixed(2)} (Click to Repay)
                              </button>
                            )}
                          </div>
                          <input
                            required
                            type="text"
                            value={formData.patientName || ""}
                            onChange={(e) => handlePatientFieldChange('patientName', e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                parsePatientScannedData('patientName', e.currentTarget.value);
                              } else if (e.key === 'Tab') {
                                parsePatientScannedData('patientName', e.currentTarget.value);
                              }
                            }}
                            onBlur={(e) => parsePatientScannedData('patientName', e.target.value)}
                            onPaste={(e) => {
                              const text = e.clipboardData.getData('text');
                              parsePatientScannedData('patientName', text);
                            }}
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all"
                            placeholder="e.g. Sok Vichea"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-slate-700">
                            Patient ID
                          </label>
                          <input
                            required
                            type="text"
                            value={formData.patientId || ""}
                            onChange={(e) => handlePatientFieldChange('patientId', e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                parsePatientScannedData('patientId', e.currentTarget.value);
                              } else if (e.key === 'Tab') {
                                parsePatientScannedData('patientId', e.currentTarget.value);
                              }
                            }}
                            onBlur={(e) => parsePatientScannedData('patientId', e.target.value)}
                            onPaste={(e) => {
                              const text = e.clipboardData.getData('text');
                              parsePatientScannedData('patientId', text);
                            }}
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all"
                            placeholder="e.g. MOHSPRHXXXXXXXXX"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-4 sm:col-span-2 lg:col-span-1">
                          <div className="space-y-2 col-span-2">
                            <label className="text-sm font-bold text-slate-700">
                              Sexe
                            </label>
                            <select
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none"
                              value={formData.gender}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  gender: e.target.value as any,
                                })
                              }
                            >
                              <option value="Masculin">Masculin</option>
                              <option value="Féminin">Féminin</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <label className="text-sm font-bold text-slate-700">
                              Age
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="99"
                              value={formData.age || ""}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (!isNaN(val)) {
                                  const clampedVal = Math.min(99, Math.max(0, val));
                                  setFormData({
                                    ...formData,
                                    age: clampedVal,
                                  });
                                } else if (e.target.value === "") {
                                  setFormData({
                                    ...formData,
                                    age: undefined,
                                  });
                                }
                              }}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-slate-700">
                            Date
                          </label>
                          <input
                            type="date"
                            value={formData.date}
                            onChange={(e) =>
                              setFormData({ ...formData, date: e.target.value })
                            }
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-bold text-slate-700">
                            Cashier / អ្នកគិតប្រាក់
                          </label>
                          {currentUser?.role === "Administrator" ? (
                            <select
                              value={formData.cashier || ""}
                              onChange={(e) => setFormData({ ...formData, cashier: e.target.value })}
                              className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none transition-all font-medium text-slate-700 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                            >
                              <option value="">Select Cashier...</option>
                              {users.map((u: any) => (
                                <option key={u.id || u.name} value={u.name}>
                                  {u.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              readOnly
                              type="text"
                              value={formData.cashier || ""}
                              className="w-full px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-xl outline-none text-slate-500 cursor-not-allowed"
                            />
                          )}
                        </div>
                        {formData.items?.some((item) =>
                          ["ផ្នែកអេកូសាស្ត្រ", "ផ្នែកវិទ្យាសាស្ត្រ", "ស្កែន", "អេកូ", "វិទ្យុ", "Scan"].some((s) =>
                            item.service.toLowerCase().includes(s.toLowerCase()),
                          ),
                        ) && (
                          <div className="space-y-2 col-span-1 sm:col-span-2 lg:col-span-3">
                            <label className="text-sm font-bold text-slate-700 block mb-1">
                              ឈ្មោះគ្រូពេទ្យ (Doctor)
                            </label>
                            <DoctorSearch
                              value={formData.doctor || ""}
                              ext={formData.doctorExt}
                              suggestions={doctorSuggestionsList}
                              hiddenDoctors={hiddenDoctors}
                              canRemove={currentUser?.role === "Administrator"}
                              onHideDoctor={(name) =>
                                setHiddenDoctors([...hiddenDoctors, name])
                              }
                              onChange={(val) =>
                                setFormData((prev) => ({ ...prev, doctor: val }))
                              }
                              onExtChange={(ext) =>
                                setFormData((prev) => ({
                                  ...prev,
                                  doctorExt: ext,
                                }))
                              }
                              hideExtensions={formData.items?.some(
                                (item) =>
                                  item.service.includes(
                                    "ផ្នែកពិគ្រោះជំងឺបញ្ជូន",
                                  ),
                              )}
                            />
                          </div>
                        )}
                      </div>
                    </Card>

                    <Card title="Services & Fees">
                      <div className="space-y-4">
                        {formData.items?.map((item, index) => (
                          <div
                            key={item.id || `item-${index}`}
                            className="bg-slate-50 rounded-2xl border border-slate-100"
                          >
                            <div className="p-3 md:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 md:gap-4 items-end">
                              <div className="sm:col-span-2 lg:col-span-3 space-y-2">
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                                  Service
                                </label>
                                <select
                                  value={item.service}
                                onChange={(e) => {
                                  const newItems = [...(formData.items || [])];
                                  const selectedService = e.target.value;
                                  newItems[index].service = selectedService;

                                  const serviceConfig = services.find(
                                    (s) => s.name === selectedService,
                                  );

                                  // Clean up old prestation
                                  newItems[index].prestation = "";
                                  newItems[index].priceUsd = 0;

                                  let updatedDoctor = formData.doctor;
                                  let updatedExRate = formData.exchangeRate;

                                  if (serviceConfig) {
                                    if (serviceConfig.exchangeRate) {
                                      updatedExRate = serviceConfig.exchangeRate;
                                    }
                                    if (
                                      serviceConfig.prestations.length === 1
                                    ) {
                                      newItems[index].prestation =
                                        serviceConfig.prestations[0].name;
                                      newItems[index].priceUsd =
                                        serviceConfig.prestations[0].priceUsd;
                                    }
                                  }

                                  // Domain specific rule that was hardcoded previously:
                                  if (
                                    selectedService ===
                                    "ផ្នែកពិគ្រោះជំងឺបញ្ជូន ( ទូទៅ និងឯកទេស )"
                                  ) {
                                    updatedDoctor = ""; // Clear doctor if this service is present
                                  }

                                  setFormData({
                                    ...formData,
                                    items: newItems,
                                    doctor: updatedDoctor,
                                    ...(updatedExRate ? { exchangeRate: updatedExRate } : {}),
                                  });
                                }}
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none text-xs"
                              >
                                <option value="">Select Service</option>
                                {item.service &&
                                  !services.some((s) => s.name === item.service) && (
                                    <option value={item.service}>
                                      {item.service}
                                    </option>
                                  )}
                                {services.map((s) => (
                                  <option key={s.id} value={s.name}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-span-12 md:col-span-3 space-y-2">
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                                Prestation
                              </label>
                              {(() => {
                                const serviceConfig = services.find(
                                  (s) => s.name === item.service,
                                );
                                if (
                                  serviceConfig &&
                                  serviceConfig.prestations.length > 0
                                ) {
                                  return (
                                    <PrestationSearch
                                      value={item.prestation}
                                      options={serviceConfig.prestations}
                                      onChange={(val, priceUsd) => {
                                        const newItems = [...(formData.items || [])];
                                        newItems[index].prestation = val;
                                        if (priceUsd !== undefined) {
                                          newItems[index].priceUsd = priceUsd;
                                        }
                                        setFormData({
                                          ...formData,
                                          items: newItems,
                                        });
                                      }}
                                    />
                                  );
                                }
                                return (
                                  <input
                                    type="text"
                                    value={item.prestation}
                                    onChange={(e) => {
                                      const newItems = [
                                        ...(formData.items || []),
                                      ];
                                      newItems[index].prestation =
                                        e.target.value;
                                      setFormData({
                                        ...formData,
                                        items: newItems,
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none text-xs"
                                    placeholder="Service description"
                                  />
                                );
                              })()}
                            </div>
                            <div className="sm:col-span-1 lg:col-span-2 space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                                  Price ($)
                                </label>
                                <label className="flex items-center gap-1 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!item.allowCustomPrice}
                                    onChange={(e) => {
                                      const newItems = [
                                        ...(formData.items || []),
                                      ];
                                      newItems[index].allowCustomPrice =
                                        e.target.checked;
                                      setFormData({
                                        ...formData,
                                        items: newItems,
                                      });
                                    }}
                                    className="w-3 h-3 text-emerald-600 rounded border-slate-300 outline-none"
                                    title="Allow custom price"
                                  />
                                  <span className="text-[10px] text-slate-500 font-medium">
                                    Custom
                                  </span>
                                </label>
                              </div>
                              <input
                                type="number"
                                step="0.01"
                                value={
                                  item.priceUsd === 0 && !item.allowCustomPrice
                                    ? ""
                                    : item.priceUsd
                                }
                                readOnly={(() => {
                                  if (item.allowCustomPrice) return false;
                                  const sc = services.find(
                                    (s) => s.name === item.service,
                                  );
                                  return (
                                    sc &&
                                    sc.prestations.length > 0 &&
                                    item.prestation !== ""
                                  );
                                })()}
                                onChange={(e) => {
                                  const newItems = [...(formData.items || [])];
                                  newItems[index].priceUsd =
                                    parseFloat(e.target.value) || 0;
                                  setFormData({ ...formData, items: newItems });
                                }}
                                className={cn(
                                  "w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none text-xs",
                                  (() => {
                                    if (item.allowCustomPrice) return false;
                                    const sc = services.find(
                                      (s) => s.name === item.service,
                                    );
                                    return (
                                      sc &&
                                      sc.prestations.length > 0 &&
                                      item.prestation !== ""
                                    );
                                  })() && "bg-slate-50 text-slate-500",
                                )}
                              />
                            </div>
                            <div className="col-span-1 sm:col-span-1 lg:col-span-1 space-y-2">
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                                Qty
                              </label>
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => {
                                  const newItems = [...(formData.items || [])];
                                  newItems[index].quantity = parseInt(
                                    e.target.value,
                                  );
                                  setFormData({ ...formData, items: newItems });
                                }}
                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl outline-none text-xs"
                              />
                            </div>
                            <div className="lg:col-span-1 space-y-2 hidden lg:block">
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                                Unit
                              </label>
                              <input
                                type="text"
                                value=""
                                readOnly
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs text-slate-400 cursor-not-allowed"
                                placeholder=""
                              />
                            </div>
                            <div className="lg:col-span-2 hidden lg:flex justify-end gap-2">
                            </div>
                          </div>
                        </div>
                      ))}
                      </div>
                    </Card>

                    <div className="flex flex-col lg:flex-row gap-4 md:gap-6">
                      <Card title="Payment Details" className="flex-1">
                        <div className="space-y-4 md:space-y-6">
                          <PaymentTypeSelector
                            value={formData.paymentType || paymentTypes[0] || "បង់ពេញថ្លៃ"}
                            onChange={(val) =>
                              setFormData({ ...formData, paymentType: val })
                            }
                            disabledOptions={disabledPaymentTypes}
                            paymentTypes={paymentTypes}
                          />

                          <div className="pt-4 border-t border-slate-100 space-y-3">
                            <div className="flex justify-between items-center text-sm font-bold text-slate-600">
                              <span>Subtotal ($)</span>
                              <span className="text-lg md:text-xl font-bold text-slate-900">
                                {formatCurrency(calculateTotal(formData))}
                              </span>
                            </div>

                            {formData.paymentType === "បណ្តាក់" && (
                              <>
                                <div className="flex justify-between items-center text-sm font-bold text-blue-600 pt-2 border-t border-slate-50">
                                  <span>Initial Paid / Deposit ($)</span>
                                  <input
                                    type="number"
                                    value={formData.amountReceivedUsd || 0}
                                    onChange={(e) =>
                                      setFormData({
                                        ...formData,
                                        amountReceivedUsd:
                                          parseFloat(e.target.value) || 0,
                                      })
                                    }
                                    className="w-24 px-2 py-1 text-right bg-blue-50 border border-blue-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-100"
                                  />
                                </div>
                                {formData.paymentHistory && formData.paymentHistory.length > 0 && (
                                  <div className="pt-2 border-t border-slate-50 space-y-1">
                                    <div className="text-[10px] uppercase font-bold text-slate-400">Subsequent Payments</div>
                                    {formData.paymentHistory.map((pmt: any, idx: number) => (
                                      <div key={idx} className="flex justify-between items-center text-xs text-slate-600 pl-2 border-l-2 border-slate-200">
                                        <span>{pmt.date ? pmt.date.split('T')[0] : ''} {pmt.note ? `- ${pmt.note}` : ''}</span>
                                        <span>${parseFloat(pmt.amount || 0).toFixed(2)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                <div className="flex justify-between items-center text-sm font-bold text-orange-600 pt-2 border-t border-slate-50">
                                  <span>Balance Due ($)</span>
                                  <span>
                                    {formatCurrency(
                                      calculateTotal(formData) -
                                        (formData.amountReceivedUsd || 0) -
                                        (formData.paymentHistory?.reduce((sum: number, p: any) => sum + (parseFloat(p.amount) || 0), 0) || 0)
                                    )}
                                  </span>
                                </div>
                              </>
                            )}

                            <div className="flex justify-between items-center text-sm font-bold text-slate-400">
                              <span>Exchange Rate (1$ =)</span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  value={formData.exchangeRate}
                                  disabled={!(currentUser?.role === "Administrator" || currentUser?.role === "Editor" || currentUser?.permissions?.canEditExchangeRate)}
                                  onChange={(e) =>
                                    setFormData({
                                      ...formData,
                                      exchangeRate: parseInt(e.target.value),
                                    })
                                  }
                                  className={cn(
                                    "w-16 md:w-20 px-2 py-1 text-right bg-slate-50 rounded border border-slate-200 outline-none",
                                    !(currentUser?.role === "Administrator" || currentUser?.role === "Editor" || currentUser?.permissions?.canEditExchangeRate) && "opacity-50 cursor-not-allowed bg-slate-100"
                                  )}
                                />
                                <span className="text-[10px] md:text-sm">Riels</span>
                              </div>
                            </div>
                            <div className="flex justify-between items-center text-sm font-bold text-slate-600">
                              <span>Total in Riels</span>
                              <span className="text-emerald-600 font-mono text-base md:text-lg">
                                {usdToKhr(
                                  calculateTotal(formData),
                                  formData.exchangeRate,
                                ).toLocaleString()}{" "}
                                ៛
                              </span>
                            </div>
                          </div>
                        </div>
                      </Card>

                      <Card title="Additional Remarks" className="flex-1">
                        <div className="space-y-4">
                          {isCtScanStandbyService(formData.items) && (
                            <div className="space-y-2">
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                                CT-Scan Standby (អ្នកប្រចាំការ CT-Scan)
                              </label>
                              <select
                                value={formData.ctScanStandby || ""}
                                onChange={(e) =>
                                  setFormData({
                                    ...formData,
                                    ctScanStandby: e.target.value,
                                  })
                                }
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 focus:border-blue-400 transition-all text-sm font-medium text-slate-700"
                              >
                                <option value="">-- Select CT-Scan Standby --</option>
                                {CT_SCAN_STANDBY_OPTIONS.map((person) => (
                                  <option key={person} value={person}>
                                    {person}
                                  </option>
                                ))}
                                {formData.ctScanStandby &&
                                  !CT_SCAN_STANDBY_OPTIONS.includes(formData.ctScanStandby) && (
                                    <option value={formData.ctScanStandby}>
                                      {formData.ctScanStandby}
                                    </option>
                                  )}
                              </select>
                            </div>
                          )}
                          <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                              Notes / Remarks
                            </label>
                            <textarea
                              value={formData.notes || ""}
                              onChange={(e) =>
                                setFormData({
                                  ...formData,
                                  notes: e.target.value,
                                })
                              }
                              placeholder="Add any additional information here..."
                              className="w-full h-[120px] px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl outline-none focus:ring-4 focus:ring-blue-50 transition-all text-sm resize-none"
                            />
                          </div>
                        </div>
                      </Card>
                    </div>

                    <div className="flex flex-col md:flex-row gap-4 justify-end pt-6">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("invoices");
                          resetForm();
                        }}
                        className="px-8 bg-slate-100 text-slate-600 font-bold py-4 rounded-2xl hover:bg-slate-200 transition-all active:scale-95"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              "Are you sure you want to Clear the form?",
                            )
                          ) {
                            resetForm();
                          }
                        }}
                        className="px-8 bg-white text-slate-600 border border-slate-200 font-bold py-4 rounded-2xl hover:bg-slate-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                      >
                        <Trash2 className="w-5 h-5" />
                        Clear Form
                      </button>
                      <button
                        type="submit"
                        disabled={isSyncing}
                        className="px-12 bg-blue-600 text-white font-bold py-4 rounded-2xl shadow-xl shadow-blue-200 hover:bg-blue-700 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <CloudUpload className="w-5 h-5" />
                      {editingInvoiceId ? "Update & Sync" : "Save & Sync"}
                    </button>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>

          {viewMode !== "pc" && (
            <div className="fixed bottom-0 left-0 right-0 p-4 md:p-8 flex justify-center pointer-events-none z-[60]">
               <div className="bg-white/80 backdrop-blur-xl border border-white/20 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] p-2 rounded-[2rem] flex items-center gap-1 pointer-events-auto h-20 ring-1 ring-slate-900/5">
                <button
                  onClick={() => setActiveTab("new")}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl transition-all duration-300",
                    activeTab === "new" ? "bg-slate-900 text-white shadow-lg" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <PlusCircle className="w-5 h-5" />
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    New
                  </span>
                </button>
                <button
                  onClick={() => setActiveTab("invoices")}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl transition-all duration-300",
                    activeTab === "invoices" ? "bg-slate-900 text-white shadow-lg" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <ReceiptText className="w-5 h-5" />
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    Records
                  </span>
                </button>
                <button
                  onClick={() => setActiveTab("summary")}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl transition-all duration-300",
                    activeTab === "summary" ? "bg-slate-900 text-white shadow-lg" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <FileSpreadsheet className="w-5 h-5" />
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    Trends
                  </span>
                </button>
                <button
                  onClick={() => {
                    const next = activeTab === "settings" ? "invoices" : "settings";
                    setActiveTab(next as any);
                  }}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 w-16 h-16 rounded-2xl transition-all duration-300",
                    activeTab === "settings" ? "bg-slate-900 text-white shadow-lg" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <SettingsIcon className="w-5 h-5" />
                  <span className="text-[10px] font-black uppercase tracking-widest">
                    Setup
                  </span>
                </button>
              </div>
            </div>
          )}
          </div>
        </main>
      </div>

        <AnimatePresence>
          {settlementModalOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
              <div
                className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
                onClick={() => setSettlementModalOpen(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl shadow-2xl relative w-full max-w-md overflow-hidden border border-slate-100 p-0 z-10"
              >
                <div className="bg-blue-600 p-6 text-white relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
                  <div className="absolute bottom-0 left-0 -ml-8 -mb-8 w-24 h-24 bg-blue-400/20 rounded-full blur-xl" />
                  
                  <div className="relative flex items-center gap-4">
                    <div className="p-3 bg-white/20 backdrop-blur-md rounded-2xl border border-white/20">
                      <Wallet className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">Create Settlement</h3>
                      <p className="text-blue-100 text-sm opacity-90">Review and record settlement</p>
                    </div>
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                      <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest block mb-1">
                        Invoices
                      </span>
                      <span className="text-xl font-bold text-slate-800">
                        {settlementInvoices.length}
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-blue-50 border border-blue-100">
                      <span className="text-[10px] font-black uppercase text-blue-400 tracking-widest block mb-1">
                        Total Amount
                      </span>
                      <span className="text-xl font-bold text-blue-600">
                        {formatCurrency(settlementInvoices.reduce((sum, inv) => sum + (calculateTotal(inv) || 0), 0))}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">
                      Settlement Amount ($)
                    </label>
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <Banknote className="w-5 h-5 text-slate-400 group-focus-within:text-blue-500 transition-colors" />
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={settlementAmount}
                        onChange={(e) => setSettlementAmount(e.target.value)}
                        className="w-full pl-11 pr-4 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-bold text-lg text-slate-800 focus:outline-none focus:border-blue-500/50 focus:bg-white focus:ring-4 focus:ring-blue-500/10 transition-all placeholder:text-slate-300"
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={() => setSettlementModalOpen(false)}
                      className="flex-1 py-4 px-4 bg-slate-50 text-slate-600 hover:bg-slate-100 font-bold rounded-2xl transition-colors border border-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={confirmSettlement}
                      className="flex-[2] py-4 px-4 bg-blue-600 text-white hover:bg-blue-700 font-bold rounded-2xl shadow-xl shadow-blue-500/30 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      Record Settlement
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {editingSettlement && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
              <div
                className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
                onClick={() => setEditingSettlement(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl shadow-2xl relative w-full max-w-md overflow-hidden border border-slate-100 p-0 z-10"
              >
                <div className="bg-amber-500 p-6 text-white relative overflow-hidden">
                  <div className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
                  <div className="absolute bottom-0 left-0 -ml-8 -mb-8 w-24 h-24 bg-amber-400/20 rounded-full blur-xl" />

                  <div className="relative flex items-center gap-4">
                    <div className="p-3 bg-white/20 backdrop-blur-md rounded-2xl border border-white/20">
                      <Edit className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold">Edit Settlement</h3>
                      <p className="text-amber-100 text-sm opacity-90">Update recorded amount</p>
                    </div>
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-100 flex items-center gap-4">
                    <div className="p-2 bg-white rounded-xl shadow-sm">
                      <History className="w-5 h-5 text-amber-600" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-amber-600 uppercase tracking-widest leading-tight">
                        Settlement Date
                      </p>
                      <p className="text-sm font-bold text-slate-700">
                        {safeFormatDate(editingSettlement.timestamp, "dd MMM yyyy, HH:mm")}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest px-1">
                      New Settled Amount ($)
                    </label>
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <Banknote className="w-5 h-5 text-slate-400 group-focus-within:text-amber-500 transition-colors" />
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="w-full pl-11 pr-4 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-bold text-lg text-slate-800 focus:outline-none focus:border-amber-500/50 focus:bg-white focus:ring-4 focus:ring-amber-500/10 transition-all placeholder:text-slate-300"
                        placeholder="0.00"
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 px-1 italic">
                      Original: ${editingSettlement.settledAmountUsd.toFixed(2)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={() => setEditingSettlement(null)}
                      className="flex-1 py-4 px-4 bg-slate-50 text-slate-600 hover:bg-slate-100 font-bold rounded-2xl transition-colors border border-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={confirmEditSettlement}
                      className="flex-[2] py-4 px-4 bg-amber-500 text-white hover:bg-amber-600 font-bold rounded-2xl shadow-xl shadow-amber-500/30 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      Save Changes
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {settlementToDelete && (
            <div className="fixed inset-0 z-[65] flex items-center justify-center p-4">
              <div
                className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
                onClick={() => setSettlementToDelete(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="bg-white rounded-[2.5rem] shadow-2xl relative w-full max-w-sm overflow-hidden border border-slate-100 z-10"
              >
                <div className="bg-red-500 p-8 text-white text-center relative">
                  <div className="absolute top-0 left-0 w-full h-full overflow-hidden">
                    <div className="absolute -top-10 -right-10 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
                    <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-red-400/20 rounded-full blur-2xl" />
                  </div>
                  
                  <div className="relative flex flex-col items-center gap-4">
                    <div className="p-4 bg-white/20 backdrop-blur-md rounded-3xl border border-white/30 shadow-lg">
                      <Trash2 className="w-10 h-10 text-white" />
                    </div>
                    <div>
                      <h3 className="text-2xl font-black tracking-tight">Delete Settlement?</h3>
                      <p className="text-red-100 text-sm font-medium opacity-90 mt-1">This action cannot be undone</p>
                    </div>
                  </div>
                </div>

                <div className="p-8 space-y-6">
                  <div className="p-5 bg-slate-50 rounded-3xl border border-slate-100 space-y-3">
                    <p className="text-slate-600 text-sm leading-relaxed text-center font-medium">
                      Are you sure you want to delete this settlement record?
                    </p>
                    <div className="pt-3 border-t border-slate-200/60 text-center">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">Impact</p>
                      <p className="text-xs font-bold text-slate-500 leading-tight">
                        Associated invoices will be marked as <span className="text-blue-600">Unsettled</span> again.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={confirmDeleteSettlement}
                      className="w-full py-4 px-6 bg-red-500 text-white hover:bg-red-600 font-black rounded-2xl shadow-xl shadow-red-500/30 transition-all active:scale-[0.97] flex items-center justify-center gap-2"
                    >
                      Confirm Deletion
                    </button>
                    <button
                      onClick={() => setSettlementToDelete(null)}
                      className="w-full py-4 px-6 bg-slate-50 text-slate-500 hover:bg-slate-100 font-bold rounded-2xl transition-all active:scale-[0.97]"
                    >
                      No, Keep It
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {confirmDeleteId && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
              <div
                className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
                onClick={() => setConfirmDeleteId(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl shadow-2xl relative w-full max-w-sm overflow-hidden border border-slate-100 p-6 z-10"
              >
                <div className="flex flex-col items-center text-center space-y-4">
                  <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center border border-red-100">
                    {currentUser?.role === "Cashier" ? (
                      <AlertCircle className="w-8 h-8 text-orange-500" />
                    ) : (
                      <Trash2 className="w-8 h-8 text-red-500" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {currentUser?.role === "Cashier" ? "Request Deletion?" : "Delete Invoice?"}
                    </h3>
                    <p className="text-slate-500 mt-2 text-sm leading-relaxed">
                      {currentUser?.role === "Cashier" 
                        ? "This request will be sent to an Administrator or Editor for approval."
                        : "This invoice will be permanently marked as Deleted and removed from your lists."}
                    </p>
                  </div>
                  <div className="w-full flex items-center justify-center gap-3 mt-6 pt-6 border-t border-slate-100">
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="flex-1 py-3 px-4 bg-slate-50 text-slate-600 hover:bg-slate-100 font-bold rounded-xl transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={executeDelete}
                      className={cn(
                        "flex-1 py-3 px-4 text-white font-bold rounded-xl shadow-lg transition-all active:scale-95",
                        currentUser?.role === "Cashier" 
                          ? "bg-orange-500 hover:bg-orange-600 shadow-orange-500/20"
                          : "bg-red-500 hover:bg-red-600 shadow-red-500/20"
                      )}
                    >
                      {currentUser?.role === "Cashier" ? "Send Request" : "Delete Now"}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      {/* Print rendering */}
      <PrintInvoice
        invoice={printingInvoice}
        layout={printLayout}
        onPrinted={() => {
          setPrintingInvoice(null);
          setTimeout(() => {
            if (shouldRedirectAfterPrint) {
              setShouldRedirectAfterPrint(false);
              setActiveTab("invoices");
              resetForm();
            }
          }, 50);
        }}
      />
      {printingArchive && (
        <div className="fixed inset-0 z-[60] bg-white overflow-auto print:static print:overflow-visible">
          <div className="max-w-5xl mx-auto print:max-w-none">
            <div className="p-4 flex justify-between items-center border-b print:hidden sticky top-0 bg-white z-10">
              <button
                onClick={() => setPrintingArchive(null)}
                className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200"
              >
                Close Preview
              </button>
              <button
                onClick={() => window.print()}
                className="px-6 py-2 bg-blue-600 text-white rounded-xl font-bold shadow-lg hover:bg-blue-700"
              >
                Print Report
              </button>
            </div>
            <ArchiveReportPrint
              dateRange={printingArchive.dateRange}
              groupedData={printingArchive.groupedData}
              managerName={printingArchive.managerName}
            />
          </div>
        </div>
      )}
      {repaymentInvoice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setRepaymentInvoice(null)}
          />
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="relative bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden"
          >
            <div className="bg-emerald-600 p-6 text-white flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/20 rounded-2xl">
                  <Banknote className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black tracking-tight">Add Repayment</h3>
                  <p className="text-emerald-100 text-xs font-medium opacity-80 uppercase tracking-wider">{repaymentInvoice.invoiceNumber}</p>
                </div>
              </div>
              <button 
                onClick={() => setRepaymentInvoice(null)}
                className="p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-8 space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Status</p>
                  <p className="text-sm font-bold text-slate-700">បណ្តាក់ (Credit)</p>
                </div>
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Balance</p>
                  <p className="text-sm font-bold text-orange-600">{formatCurrency(getInvoiceBalance(repaymentInvoice))}</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Payment Amount ($)</label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 p-1.5 bg-blue-50 text-blue-600 rounded-lg group-focus-within:bg-blue-600 group-focus-within:text-white transition-colors">
                      <Banknote className="w-4 h-4" />
                    </div>
                    <input
                      autoFocus
                      type="number"
                      step="0.01"
                      className="w-full pl-14 pr-6 py-4 bg-slate-50 border-2 border-transparent focus:border-blue-500 focus:bg-white font-black text-slate-800 rounded-2xl outline-none transition-all placeholder:text-slate-300"
                      placeholder="0.00"
                      value={repaymentAmount}
                      onChange={(e) => setRepaymentAmount(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Payment Date</label>
                  <input
                    type="date"
                    className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-blue-500 focus:bg-white font-medium text-sm text-slate-600 rounded-2xl outline-none transition-all"
                    value={repaymentDate}
                    onChange={(e) => setRepaymentDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Internal Note (Optional)</label>
                  <textarea
                    rows={2}
                    className="w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-blue-500 focus:bg-white font-medium text-sm text-slate-600 rounded-2xl outline-none transition-all"
                    placeholder="e.g. Paid via wing..."
                    value={repaymentNote}
                    onChange={(e) => setRepaymentNote(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex gap-4 pt-2">
                <button
                  onClick={() => setRepaymentInvoice(null)}
                  className="flex-1 py-4 font-black text-slate-400 hover:text-slate-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRepayment}
                  disabled={!repaymentAmount || parseFloat(repaymentAmount) <= 0 || isSyncing}
                  className="flex-[2] py-4 px-6 bg-emerald-600 text-white font-black rounded-2xl shadow-xl shadow-emerald-600/20 hover:bg-emerald-700 transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
                >
                  {isSyncing ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  ) : (
                    <Check className="w-5 h-5" />
                  )}
                  {isSyncing ? "Saving..." : "Record Payment"}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}

export interface InvoiceItem {
  id: string;
  service: string;
  prestation: string;
  priceUsd: number;
  quantity: number;
  unit: string;
  allowCustomPrice?: boolean;
}

export interface EditLog {
  editedAt: string;
  editedBy: string;
  changes: {
    field: string;
    oldValue: any;
    newValue: any;
  }[];
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  date: string;
  patientId: string;
  patientName: string;
  gender: 'Masculin' | 'Féminin' | 'Male' | 'Female' | 'M' | 'F';
  age: number;
  origin?: string;
  residence?: string;
  guichet: string;
  cashier: string;
  status?: string;
  doctor?: string;
  doctorExt?: string;
  paymentType: string;
  items: InvoiceItem[];
  notes?: string;
  ctScanStandby?: string;
  amountReceivedUsd: number;
  paymentHistory?: {
    date: string;
    amount: number;
    cashier: string;
    note?: string;
  }[];
  exchangeRate: number;
  totalAmount?: number;
  totalKhr?: number;
  settledAt?: string;
  settledBy?: string;
  settlementId?: string;
  isDeleted?: boolean;
  pendingDeletion?: boolean;
  deleteRequestedBy?: string;
  deleteRequestedAt?: string;
  restoreCount?: number;
  isEdited?: boolean;
  createdAt?: string;
  deletedAt?: string;
  updatedAt?: string;
  deletedBy?: string;
  updatedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  editLogs?: EditLog[];
  agreementId?: string;
  agreementStatus?: 'signed' | 'not_needed';
}

export interface Patient {
  patientId: string;
  patientName: string;
  patientGender: string;
  patientAge: string | number;
  lastVisit?: string;
  residence?: string;
  phone?: string;
  outstandingBalance?: number;
  debtInvoices?: Invoice[];
}

export interface Settlement {
  id: string;
  timestamp: string;
  startDate: string;
  endDate: string;
  totalInvoices: number;
  totalAmountUsd: number;
  settledAmountUsd: number;
  settledAmountKhr?: number;
  cashier: string;
  notes?: string;
  invoiceIds: string[];
}

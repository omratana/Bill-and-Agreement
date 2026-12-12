import React, { useState, useMemo } from 'react';
import { Invoice } from '../types/billing';
import { Search, FileDown, Trash2, Edit3, Filter, Calendar, AlertCircle } from 'lucide-react';
import { format, parseISO, startOfDay, endOfDay, isValid } from 'date-fns';
import ExcelJS from 'exceljs';
import { cn } from '../lib/utils';

const robustParseDate = (dateInput: any): Date | null => {
  if (!dateInput) return null;
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;
  let str = String(dateInput).trim();
  if (str.startsWith("'")) str = str.substring(1);
  if (!str) return null;

  try {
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
    const native = new Date(str);
    if (!isNaN(native.getTime())) return native;
  } catch(e) {}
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

interface RawAuditReportProps {
  invoices: Invoice[]; // This should include deleted ones
}

export const RawAuditReport: React.FC<RawAuditReportProps> = ({ invoices }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'deleted' | 'edited' | 'normal'>('all');

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, startDate, endDate, statusFilter]);

  const filteredInvoices = useMemo(() => {
    return invoices
      .filter(inv => {
        const matchesSearch = 
          inv.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
          inv.patientId.toLowerCase().includes(searchQuery.toLowerCase());
        
        const invDate = robustParseDate(inv.date);
        const invTime = invDate ? startOfDay(invDate).getTime() : null;
        const sTime = startDate ? startOfDay(parseISO(startDate)).getTime() : null;
        const eTime = endDate ? endOfDay(parseISO(endDate)).getTime() : null;

        let matchesDate = true;
        if (sTime && invTime) matchesDate = matchesDate && invTime >= sTime;
        if (eTime && invTime) matchesDate = matchesDate && invTime <= eTime;

        let matchesStatus = true;
        if (statusFilter === 'deleted') matchesStatus = !!inv.isDeleted;
        else if (statusFilter === 'edited') matchesStatus = !!inv.isEdited && !inv.isDeleted;
        else if (statusFilter === 'normal') matchesStatus = !inv.isDeleted && !inv.isEdited;

        return matchesSearch && matchesDate && matchesStatus;
      })
      .sort((a, b) => {
        const da = robustParseDate(a.date)?.getTime() || 0;
        const db = robustParseDate(b.date)?.getTime() || 0;
        return db - da;
      });
  }, [invoices, searchQuery, startDate, endDate, statusFilter]);

  const paginatedInvoices = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredInvoices.slice(start, start + itemsPerPage);
  }, [filteredInvoices, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(filteredInvoices.length / itemsPerPage);

  const handleExportExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Raw Invoice Audit');

    worksheet.columns = [
      { header: 'Date', key: 'date', width: 12 },
      { header: 'Invoice #', key: 'invoiceNumber', width: 15 },
      { header: 'Patient Name', key: 'patientName', width: 25 },
      { header: 'Patient ID', key: 'patientId', width: 15 },
      { header: 'Service', key: 'service', width: 20 },
      { header: 'Total USD', key: 'total', width: 12 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Action Info', key: 'actionInfo', width: 30 },
      { header: 'Action Date', key: 'actionDate', width: 20 },
      { header: 'Changes Detail', key: 'changesDetail', width: 50 },
    ];

    // Style Header
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' }
    };

    filteredInvoices.forEach(inv => {
      const statusText = inv.isDeleted ? 'DELETED' : inv.isEdited ? 'EDITED' : 'NORMAL';
      const actionInfo = inv.isDeleted 
        ? `Deleted by: ${inv.deleteRequestedBy || inv.deletedBy || 'Unknown'}${inv.approvedBy ? ` (Appr: ${inv.approvedBy})` : ''}` 
        : inv.isEdited 
          ? `Last updated by: ${inv.updatedBy || 'Unknown'}` 
          : '-';
      const actionDate = inv.isDeleted 
        ? safeFormatDate(inv.deletedAt, 'dd/MM/yyyy HH:mm')
        : inv.isEdited
          ? safeFormatDate(inv.updatedAt, 'dd/MM/yyyy HH:mm')
          : '-';

      let changesDetail = '-';
      if (inv.isEdited && inv.editLogs && inv.editLogs.length > 0) {
        changesDetail = inv.editLogs.map(log => {
          const logChanges = log.changes.map(c => {
            if (c.field === 'items') return 'Items list modified';
            return `${c.field}: ${c.oldValue ?? '-'} ➔ ${c.newValue ?? '-'}`;
          }).join(', ');
          return `[${safeFormatDate(log.editedAt, 'dd MMM HH:mm')} by ${log.editedBy}] ${logChanges}`;
        }).join(' | ');
      }

      const row = worksheet.addRow({
        date: safeFormatDate(inv.date, 'dd/MM/yyyy'),
        invoiceNumber: inv.invoiceNumber,
        patientName: inv.patientName,
        patientId: inv.patientId,
        service: inv.items.map(i => i.service).join(', '),
        total: inv.totalAmount || 0,
        status: statusText,
        actionInfo: actionInfo,
        actionDate: actionDate,
        changesDetail: changesDetail
      });

      // Highlight rows
      if (inv.isDeleted) {
        row.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFE4E1' } // Reddish for deleted
          };
          cell.font = { color: { argb: 'FF991B1B' } };
        });
      } else if (inv.isEdited) {
        row.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFF3CD' } // Yellowish for edited
          };
          cell.font = { color: { argb: 'FF856404' } };
        });
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Raw_Invoice_Audit_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-slate-50">
      <div className="p-4 bg-white border-b border-slate-200">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
              <AlertCircle className="text-red-500" />
              Raw Invoice Audit Report
            </h1>
            <p className="text-slate-500 text-xs">Comprehensive log of all records including edited and deleted invoices.</p>
          </div>
          <button 
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white font-black text-xs uppercase tracking-widest rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 active:scale-95"
          >
            <FileDown size={14} />
            Export Raw Data
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mt-6">
          <div className="relative col-span-1 md:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Name, ID, or Invoice #..."
              className="w-full pl-10 pr-4 py-2 bg-slate-100 border-none rounded-xl focus:ring-2 focus:ring-blue-100 outline-none text-sm"
            />
          </div>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-100 border-none rounded-xl text-sm"
            />
          </div>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-100 border-none rounded-xl text-sm"
            />
          </div>
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select 
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full pl-10 pr-4 py-2 bg-slate-100 border-none rounded-xl text-sm appearance-none"
            >
              <option value="all">All Status</option>
              <option value="normal">Normal Only</option>
              <option value="edited">Edited Only</option>
              <option value="deleted">Deleted Only</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Date</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Invoice Info</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Patient</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Amount</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Audit Status</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase text-slate-500 tracking-wider">Action Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedInvoices.map((inv) => (
                <tr 
                  key={inv.id} 
                  className={cn(
                    "hover:bg-slate-50 transition-colors",
                    inv.isDeleted && "bg-red-50/50",
                    inv.isEdited && !inv.isDeleted && "bg-amber-50/30"
                  )}
                >
                  <td className="px-4 py-4 text-sm text-slate-600">
                    {safeFormatDate(inv.date, 'dd/MM/yyyy')}
                  </td>
                  <td className="px-4 py-4">
                    <div className="font-bold text-slate-900">{inv.invoiceNumber}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{inv.id}</div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="font-bold text-slate-800">{inv.patientName}</div>
                    <div className="text-xs text-slate-500">ID: {inv.patientId}</div>
                  </td>
                  <td className="px-4 py-4 font-black text-slate-900">
                    ${(inv.totalAmount || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-4">
                    {inv.isDeleted ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-[10px] font-black uppercase tracking-wider">
                        <Trash2 size={10} /> Deleted
                      </span>
                    ) : inv.isEdited ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-wider">
                        <Edit3 size={10} /> Edited
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-wider">
                        Normal
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    {inv.isDeleted ? (
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-red-900">By: {inv.deleteRequestedBy || inv.deletedBy || 'Unknown'}</div>
                        {inv.approvedBy && (
                          <div className="text-[10px] text-red-700">Appr: {inv.approvedBy}</div>
                        )}
                        <div className="text-[10px] text-red-600">{safeFormatDate(inv.deletedAt, 'dd MMM yyyy, HH:mm')}</div>
                      </div>
                    ) : inv.isEdited ? (
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-amber-900">By: {inv.updatedBy || 'Unknown'}</div>
                        <div className="text-[10px] text-amber-600 mb-1">{safeFormatDate(inv.updatedAt, 'dd MMM yyyy, HH:mm')}</div>
                        {inv.editLogs && inv.editLogs.map((log, i) => (
                          <div key={i} className="text-[10px] border-t border-amber-200/50 pt-1 mt-1 max-w-[250px]">
                            <div className="text-amber-800 font-medium mb-0.5 leading-tight">By {log.editedBy} {safeFormatDate(log.editedAt, '(dd MMM, HH:mm)')}</div>
                            <ul className="list-disc pl-3 text-amber-700/80 space-y-0.5 break-words">
                              {log.changes.map((c, j) => (
                                <li key={j}>
                                  <span className="font-semibold">{c.field}</span>: {' '}
                                  {c.field === 'items' 
                                    ? 'Items list modified' 
                                    : <><span className="line-through opacity-70">{String(c.oldValue ?? '-')}</span> ➔ <span className="font-bold">{String(c.newValue ?? '-')}</span></>}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400italic">No recent changes</div>
                    )}
                  </td>
                </tr>
              ))}
              {paginatedInvoices.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                    No records matches your filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          
          <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">Show</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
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
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <div className="text-sm font-medium text-slate-500">
                Page {currentPage} of {totalPages || 1}
              </div>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages || totalPages === 0}
                className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

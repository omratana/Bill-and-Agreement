import React, { useState, useMemo } from 'react';
import { Invoice, InvoiceItem } from '../types/billing';
import { Search, Printer, Calendar, Filter } from 'lucide-react';
import { format, parseISO, startOfDay, endOfDay, isValid, parse } from 'date-fns';
import { useSettings } from '../hooks/useSettings';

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

interface ReportsViewProps {
  invoices: Invoice[];
}

interface ReportRow {
  invoice: Invoice;
  item?: InvoiceItem;
  itemString?: string; // used when items is just a string
}

export const ReportsView: React.FC<ReportsViewProps> = ({ invoices }) => {
  const { services } = useSettings();
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedService, setSelectedService] = useState<string>('');
  const [selectedPrestation, setSelectedPrestation] = useState<string>('');

  // 1. Flatten invoices into rows. If an invoice has multiple items, it creates multiple rows.
  const allRows = useMemo<ReportRow[]>(() => {
    const rows: ReportRow[] = [];
    invoices.forEach(inv => {
      // Exclude pure debt settlement invoices from prestation reports
      if (inv.items?.length === 1 && (inv.items[0] as any).service === "Debt Repayment") {
        return; // Skip this invoice entirely
      }

      if (Array.isArray(inv.items) && inv.items.length > 0) {
        inv.items.forEach(item => {
          if (item.service !== "Debt Repayment") { // Filter out debt settlements
            rows.push({ invoice: inv, item });
          }
        });
      } else if (typeof inv.items === 'string' && inv.items.trim()) {
        rows.push({ invoice: inv, itemString: inv.items });
      } else {
        // Even if no items, show the invoice
        rows.push({ invoice: inv });
      }
    });
    // Sort by date descending
    return rows.sort((a, b) => {
      const da = robustParseDate(a.invoice.date);
      const db = robustParseDate(b.invoice.date);
      const ta = da ? da.getTime() : 0;
      const tb = db ? db.getTime() : 0;
      return tb - ta;
    });
  }, [invoices]);

  // Extract unique services and prestations for the filters
  const uniqueServices = useMemo(() => {
    const s = new Set<string>();
    services.forEach(srv => {
      if (srv.name) s.add(srv.name);
    });
    return Array.from(s).sort();
  }, [services]);

  const uniquePrestations = useMemo(() => {
    const s = new Set<string>();
    services.forEach(srv => {
      srv.prestations?.forEach(p => {
        if(p.name) s.add(p.name);
      });
    });
    return Array.from(s).sort();
  }, [services]);

  // 2. Filter rows
  const filteredRows = useMemo(() => {
    const sDate = startDate ? startOfDay(parseISO(startDate)).getTime() : null;
    const eDate = endDate ? endOfDay(parseISO(endDate)).getTime() : null;

    return allRows.filter(row => {
      let matchesDate = true;
      let matchesService = true;
      let matchesPrestation = true;

      const invDate = robustParseDate(row.invoice.date);
      const rowTime = invDate ? startOfDay(invDate).getTime() : null;

      if (sDate !== null && rowTime !== null) {
        matchesDate = matchesDate && rowTime >= sDate;
      } else if (sDate !== null && rowTime === null) {
        matchesDate = false;
      }

      if (eDate !== null && rowTime !== null) {
        matchesDate = matchesDate && rowTime <= eDate;
      } else if (eDate !== null && rowTime === null) {
        matchesDate = false;
      }

      if (selectedService) {
        matchesService = row.item?.service === selectedService;
      }

      if (selectedPrestation) {
        matchesPrestation = row.item?.prestation === selectedPrestation;
      }

      return matchesDate && matchesService && matchesPrestation;
    });
  }, [allRows, startDate, endDate, selectedService, selectedPrestation]);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(100);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [startDate, endDate, selectedService, selectedPrestation]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredRows.slice(start, start + itemsPerPage);
  }, [filteredRows, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(filteredRows.length / itemsPerPage);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col min-h-full print:h-auto print:block bg-white print:bg-white relative">
      {/* Header & Controls (Hidden when printing) */}
      <div className="print-hidden p-3 md:p-4 bg-white border-b border-slate-200 shadow-sm sticky top-0 z-10">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 mb-3 md:mb-4">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-slate-800">Reports View</h1>
            <p className="text-slate-500 text-[10px] md:text-xs">Detailed daily items report</p>
          </div>
          <button 
            onClick={handlePrint}
            className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-all shadow-sm active:scale-95"
          >
            <Printer size={14} />
            Print Report
          </button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
          {/* Start Date Filter */}
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="date" 
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-100 outline-none text-slate-700 transition-all"
              placeholder="From Date"
            />
          </div>

          {/* End Date Filter */}
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="date" 
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-100 outline-none text-slate-700 transition-all"
              placeholder="To Date"
            />
          </div>

          {/* Service Filter */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <select 
              value={selectedService}
              onChange={(e) => setSelectedService(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-100 outline-none text-slate-700 appearance-none transition-all"
            >
              <option value="">All Services</option>
              {uniqueServices.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Prestation Filter */}
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <select 
              value={selectedPrestation}
              onChange={(e) => setSelectedPrestation(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-100 outline-none text-slate-700 appearance-none transition-all"
            >
              <option value="">All Prestations</option>
              {uniquePrestations.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Report Table Area (Visible when printing) */}
      <div className="p-1 md:p-2 overflow-x-auto print:flex-none print:p-0 print:overflow-visible my-print-container">
        
        <style>
          {`
            @media print {
              @page {
                size: A4 landscape;
                margin: 10mm 12mm;
              }
              html, body {
                height: max-content !important;
                background: white !important;
                -webkit-print-color-adjust: exact;
              }
              .print-hidden {
                display: none !important;
              }
              .print-block {
                display: block !important;
              }
              .my-print-container {
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
              }
              table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
              }
              th, td {
                padding: 3px 2px !important;
                font-size: 9px !important;
                line-height: 1.2 !important;
                white-space: normal !important;
                word-wrap: break-word !important;
                overflow-wrap: break-word !important;
                border: 1px solid #cbd5e1 !important;
              }
              th {
                background-color: #f8fafc !important;
                color-adjust: exact;
              }
              tr {
                page-break-inside: avoid;
              }
              .print-no-border {
                border: none !important;
              }
              .print-no-shadow {
                box-shadow: none !important;
              }
            }
          `}
        </style>
        
        {/* Print Header (Only visible when printing) */}
        <div className="hidden print-block mb-6 text-center">
          <h2 
            className="text-xl font-normal text-black mb-2" 
            style={{ fontFamily: "'Khmer OS Muol Light', Moul, serif", lineHeight: '1.8' }}
          >
            {selectedPrestation || 'របាយការណ៍ប្រចាំថ្ងៃ'}
          </h2>
          <div className="flex justify-center items-center gap-2 text-sm text-gray-800 font-medium">
            <span>ថ្ងៃខែឆ្នាំ៖ {startDate ? safeFormatDate(parseISO(startDate), 'dd/MM/yyyy') : '...'} {endDate ? ` ដល់ ${safeFormatDate(parseISO(endDate), 'dd/MM/yyyy')}` : ''}</span>
            {selectedService && (
              <>
                <span className="text-gray-400">|</span>
                <span>ផ្នែក៖ {selectedService}</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white border text-sm border-slate-200 rounded-xl shadow-sm overflow-hidden print-no-border print-no-shadow">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 print-table-header text-[11px] uppercase tracking-wider">
              <tr>
                <th className="px-2 py-2 border-b print:border-black print:w-[7%] w-[7%] print:pl-3">ថ្ងៃខែឆ្នាំ</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[8%] w-[8%]">Invoice #</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[10%] w-[8%]">NUB</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[10%] w-[12%]">Patient Name</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[5%] w-[5%]">Sexe</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[3%] w-[4%]">Age</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[12%] w-[13%]">Service</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[12%] w-[13%]">Prestation</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[11%] w-[10%]">Doctor</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[4%] w-[4%]">Ext</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[10%] w-[9%]">Cashier</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[8%] w-[7%] text-right">Price</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[8%] w-[7%] text-right">Paid</th>
                <th className="px-2 py-2 border-b print:border-black print:w-[8%] w-[7%] text-right">Balance</th>
              </tr>
</thead>
            <tbody className="divide-y divide-slate-100 print-table-body text-[12px]">
              {paginatedRows.length > 0 ? (
                paginatedRows.map((row, index) => {
                  let price = 0;
                  let qty = 1;
                  if (row.item) {
                     price = parseFloat(row.item.priceUsd as any) || parseFloat(row.item.price as any) || 0;
                     qty = parseInt(row.item.quantity as any) || 1;
                     const altTotal = parseFloat(row.invoice.totalUsd as any) || parseFloat(row.invoice.totalAmount as any) || 0;
                     if (price === 0 && altTotal > 0 && row.invoice.items && row.invoice.items.length > 0) {
                        price = (altTotal / row.invoice.items.length) / qty;
                     }
                  }
                  const rowPrice = price * qty;
                  const getRowPaid = (inv: Invoice) => {
                    const initial = parseFloat(inv.amountReceivedUsd as any) || 0;
                    const history = inv.paymentHistory?.reduce((sum, p) => sum + (parseFloat(p.amount as any) || 0), 0) || 0;
                    return initial + history;
                  };
                  const paid = row.invoice.paymentType === 'បណ្តាក់' ? getRowPaid(row.invoice) : rowPrice;
                  return (
                    <tr key={`${row.invoice.id}-${index}`} className="hover:bg-slate-50 transition-colors print-row">
                      <td className="px-2 py-1.5 border-b print:border-gray-400 print:whitespace-normal whitespace-nowrap print:pl-3">
                        {safeFormatDate(row.invoice.date, 'dd/MM/yyyy')}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 font-bold text-blue-600 print:text-black print:whitespace-normal">
                        {row.invoice.invoiceNumber}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-500 print:text-black print:whitespace-normal font-mono text-[11px]">
                        {row.invoice.patientId}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 font-bold text-slate-800 print:text-black print:whitespace-normal">
                        {row.invoice.patientName}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400">
                        {row.invoice.gender}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400">
                        {row.invoice.age}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-600 print:text-black">
                        {row.item?.service || <span className="text-slate-400 italic font-normal">N/A</span>}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-600 print:text-black">
                        {row.item?.prestation || row.itemString || <span className="text-slate-400 italic font-normal">N/A</span>}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-600 print:text-black">
                        {row.invoice.doctor || '-'}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-600 print:text-black text-center">
                        {row.invoice.doctorExt || '-'}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-slate-600 print:text-black">
                        {row.invoice.cashier || '-'}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-right font-bold text-emerald-600 print:text-black">
                        ${rowPrice.toFixed(2)}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-right font-bold text-blue-600 print:text-black">
                        ${paid.toFixed(2)}
                      </td>
                      <td className="px-2 py-1.5 border-b print:border-gray-400 text-right font-bold text-orange-600 print:text-black">
                        ${(rowPrice - paid).toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={14} className="p-8 text-center text-slate-500">
                    No records found for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
            {/* Total Footer */}
            {filteredRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t-2 border-slate-200 print:border-black font-bold text-[11px]">
                <tr>
                  <td colSpan={11} className="p-2 text-right">Total:</td>
                  <td className="p-2 text-right text-emerald-700 print:text-black">
                    ${filteredRows.reduce((sum, row) => {
                      let price = 0;
                      let qty = 1;
                      if (row.item) {
                         price = parseFloat(row.item.priceUsd as any) || parseFloat(row.item.price as any) || 0;
                         qty = parseInt(row.item.quantity as any) || 1;
                         const altTotal = parseFloat(row.invoice.totalUsd as any) || parseFloat(row.invoice.totalAmount as any) || 0;
                         if (price === 0 && altTotal > 0 && row.invoice.items && row.invoice.items.length > 0) {
                            price = (altTotal / row.invoice.items.length) / qty;
                         }
                      }
                      return sum + (price * qty);
                    }, 0).toFixed(2)}
                  </td>
                  <td className="p-2 text-right text-blue-700 print:text-black">
                    ${filteredRows.reduce((sum, row) => {
                      let price = 0;
                      let qty = 1;
                      if (row.item) {
                         price = parseFloat(row.item.priceUsd as any) || parseFloat(row.item.price as any) || 0;
                         qty = parseInt(row.item.quantity as any) || 1;
                         const altTotal = parseFloat(row.invoice.totalUsd as any) || parseFloat(row.invoice.totalAmount as any) || 0;
                         if (price === 0 && altTotal > 0 && row.invoice.items && row.invoice.items.length > 0) {
                            price = (altTotal / row.invoice.items.length) / qty;
                         }
                      }
                      const rowPrice = price * qty;
                      
                      const getRowPaid = (inv: Invoice) => {
                        const initial = parseFloat(inv.amountReceivedUsd as any) || 0;
                        const history = inv.paymentHistory?.reduce((sum, p) => sum + (parseFloat(p.amount as any) || 0), 0) || 0;
                        return initial + history;
                      };

                      const paid = row.invoice.paymentType === 'បណ្តាក់' ? getRowPaid(row.invoice) : rowPrice;
                      return sum + paid;
                    }, 0).toFixed(2)}
                  </td>
                  <td className="p-2 text-right text-orange-700 print:text-black">
                    ${filteredRows.reduce((sum, row) => {
                      let price = 0;
                      let qty = 1;
                      if (row.item) {
                         price = parseFloat(row.item.priceUsd as any) || parseFloat(row.item.price as any) || 0;
                         qty = parseInt(row.item.quantity as any) || 1;
                         const altTotal = parseFloat(row.invoice.totalUsd as any) || parseFloat(row.invoice.totalAmount as any) || 0;
                         if (price === 0 && altTotal > 0 && row.invoice.items && row.invoice.items.length > 0) {
                            price = (altTotal / row.invoice.items.length) / qty;
                         }
                      }
                      const rowPrice = price * qty;
                      
                      const getRowPaid = (inv: Invoice) => {
                        const initial = parseFloat(inv.amountReceivedUsd as any) || 0;
                        const history = inv.paymentHistory?.reduce((sum, p) => sum + (parseFloat(p.amount as any) || 0), 0) || 0;
                        return initial + history;
                      };

                      const paid = row.invoice.paymentType === 'បណ្តាក់' ? getRowPaid(row.invoice) : rowPrice;
                      return sum + (rowPrice - paid);
                    }, 0).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>

          {/* Pagination Controls */}
          <div className="print-hidden p-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50">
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


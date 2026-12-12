import React from 'react';
import { format } from 'date-fns';
import { Invoice } from '../types/billing';

interface ArchiveReportPrintProps {
  dateRange: string;
  groupedData: Record<string, Invoice[]>;
  managerName?: string;
}

export const ArchiveReportPrint: React.FC<ArchiveReportPrintProps> = ({
  dateRange,
  groupedData,
  managerName,
}) => {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2
    }).format(amount);
  };

  const calculateTotal = (inv: Invoice) => {
    if (inv.totalAmount !== undefined) return inv.totalAmount;
    if (!inv.items) return 0;
    return inv.items.reduce((sum: number, item: any) => {
      const price = Number(item.priceUsd) || Number(item.price) || 0;
      const qty = Number(item.quantity) || 1;
      return sum + (price * qty);
    }, 0);
  };

  return (
    <>
      <style>
        {`
          @media print {
            body * {
              visibility: hidden;
            }
            #archive-report-print, #archive-report-print * {
              visibility: visible;
            }
            #archive-report-print {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
            }
            @page {
              size: A4 portrait;
              margin: 10mm;
            }
          }
        `}
      </style>
      <div className="bg-white p-2 sm:p-4 text-slate-900 font-sans print:p-0 print:bg-transparent" id="archive-report-print">
      {/* Header */}
      <div className="text-center mb-4 space-y-1">
        <h1 className="text-xl font-black text-slate-800">
           របាយការណ៍បណ្ណសារ (Archive Report)
        </h1>
        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
           Financial Period: {dateRange}
        </div>
      </div>

      {/* Grouped Sections */}
      {(Object.entries(groupedData) as [string, Invoice[]][]).map(([dept, items]) => {
        let displayTitle = dept;
        const deptUpper = dept.toUpperCase();
        
        if (deptUpper === 'CE' || dept === 'General') {
          displayTitle = 'ពិគ្រោះវេជ្ជបណ្ឌិត (ទូទៅ និងឯកទេស)';
        } else if (deptUpper === 'DENTIST' || deptUpper === 'DENT') {
          displayTitle = 'ជំងឺមាត់ធ្មេញ';
        } else if (deptUpper === 'IMG' || deptUpper === 'RADIO' || deptUpper === 'ECHO' || deptUpper === 'SCAN' || deptUpper === 'MED') {
          displayTitle = 'អ៊ុលត្រាសោន/វិទ្យាសាស្ត្រ/ស្កេន';
        } else if (deptUpper === 'REA' || deptUpper === 'ICU') {
          displayTitle = 'ICU / ប្រពោធនកម្ម';
        } else if (deptUpper === 'PED') {
          displayTitle = 'ផ្នែកកុមារ';
        } else if (deptUpper === 'GO') {
          displayTitle = 'ផ្នែកសម្ភព និងរោគស្ត្រី';
        } else if (deptUpper === 'CH') {
          displayTitle = 'ផ្នែកវះកាត់';
        }
        
        let titleColor = 'text-blue-600';
        if (deptUpper === 'CE' || dept === 'General') titleColor = 'text-slate-800';
        else if (deptUpper === 'DENTIST' || deptUpper === 'DENT') titleColor = 'text-blue-900';
        else if (deptUpper === 'IMG' || deptUpper === 'RADIO' || deptUpper === 'ECHO' || deptUpper === 'SCAN' || deptUpper === 'MED') titleColor = 'text-red-600';
        else if (deptUpper === 'REA' || deptUpper === 'ICU') titleColor = 'text-emerald-600';
        
        return (
          <div key={dept} className="mb-4 break-inside-avoid">
            <div className="text-center py-1">
               <h2 className={`text-base font-black ${titleColor} uppercase tracking-tighter decoration-slate-300 underline-offset-4`}>
                 {displayTitle}
               </h2>
            </div>
          
          <table className="w-full border-collapse border border-slate-300 text-[9px]">
            <thead>
              <tr className="bg-[#D9EAF7] text-slate-900">
                <th className="border border-slate-300 px-2 py-1 text-left">Patient Name</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Patient ID</th>
                <th className="border border-slate-300 px-1 py-1">Sexe</th>
                <th className="border border-slate-300 px-1 py-1">Age</th>
                <th className="border border-slate-300 px-2 py-1 text-left">PRESTATION</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Doctor</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Extension</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Cashier</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Payment Type</th>
                <th className="border border-slate-300 px-2 py-1 text-right">Total ($)</th>
                <th className="border border-slate-300 px-2 py-1 text-right">Paid ($)</th>
                <th className="border border-slate-300 px-2 py-1 text-right">Balance ($)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((inv, idx) => (
                <tr key={inv.id || `inv-${idx}`} className="hover:bg-slate-50">
                  <td className="border border-slate-300 px-2 py-0.5 font-bold font-khmer">{inv.patientName}</td>
                  <td className="border border-slate-300 px-2 py-0.5 font-mono">{inv.patientId}</td>
                  <td className="border border-slate-300 px-1 py-0.5 text-center">{inv.gender === 'Female' ? 'Féminin' : 'Masculin'}</td>
                  <td className="border border-slate-300 px-1 py-0.5 text-center">{inv.age}</td>
                  <td className="border border-slate-300 px-2 py-0.5 font-khmer">
                    {inv.items?.map((i: any) => i.prestation).join(', ')}
                  </td>
                  <td className="border border-slate-300 px-2 py-0.5">{inv.doctor || 'N/A'}</td>
                  <td className="border border-slate-300 px-2 py-0.5">{inv.doctorExt || '-'}</td>
                  <td className="border border-slate-300 px-2 py-0.5 font-medium">{inv.cashier}</td>
                  <td className="border border-slate-300 px-2 py-0.5">{inv.paymentType}</td>
                  <td className="border border-slate-300 px-2 py-0.5 text-right font-bold">{formatCurrency(calculateTotal(inv))}</td>
                  <td className="border border-slate-300 px-2 py-0.5 text-right font-bold text-blue-600">{formatCurrency(inv.amountReceivedUsd + (inv.paymentHistory?.reduce((sum, p) => sum + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv)))}</td>
                  <td className="border border-slate-300 px-2 py-0.5 text-right font-bold text-orange-600">{formatCurrency(calculateTotal(inv) - (inv.amountReceivedUsd + (inv.paymentHistory?.reduce((sum, p) => sum + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv))))}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td colSpan={9} className="border border-slate-300 px-2 py-1 text-right uppercase text-[7px]">Subtotal {dept}</td>
                <td className="border border-slate-300 px-2 py-1 text-right text-blue-700">
                  {formatCurrency(items.reduce((sum: number, inv: Invoice) => sum + calculateTotal(inv), 0))}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-right text-emerald-700">
                  {formatCurrency(items.reduce((sum: number, inv: Invoice) => sum + (inv.amountReceivedUsd + (inv.paymentHistory?.reduce((s, p) => s + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv))), 0))}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-right text-orange-700">
                  {formatCurrency(items.reduce((sum: number, inv: Invoice) => sum + (calculateTotal(inv) - (inv.amountReceivedUsd + (inv.paymentHistory?.reduce((s, p) => s + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv)))), 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        );
      })}

      {/* Totals Summary */}
      <div className="mt-4 border-t border-slate-900 pt-3 flex justify-between items-start">
        <div className="space-y-2">
          <div className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Report Summary</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10px]">
            <span className="text-slate-600 font-bold">Total Invoices:</span>
            <span className="font-black">{(Object.values(groupedData).flat() as Invoice[]).length}</span>
            <span className="text-slate-600 font-bold">Grand Total (USD):</span>
            <span className="font-black text-blue-700">
               {formatCurrency((Object.values(groupedData).flat() as Invoice[]).reduce((sum: number, inv: Invoice) => sum + calculateTotal(inv), 0))}
            </span>
            <span className="text-slate-600 font-bold">Total Paid (USD):</span>
            <span className="font-black text-emerald-700">
               {formatCurrency((Object.values(groupedData).flat() as Invoice[]).reduce((sum: number, inv: Invoice) => sum + (inv.amountReceivedUsd + (inv.paymentHistory?.reduce((s, p) => s + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv))), 0))}
            </span>
            <span className="text-slate-600 font-bold">Remaining Balance (USD):</span>
            <span className="font-black text-orange-700">
               {formatCurrency((Object.values(groupedData).flat() as Invoice[]).reduce((sum: number, inv: Invoice) => sum + (calculateTotal(inv) - (inv.amountReceivedUsd + (inv.paymentHistory?.reduce((s, p) => s + p.amount, 0) || 0) || (inv.paymentType === 'បណ្តាក់' ? 0 : calculateTotal(inv)))), 0))}
            </span>
          </div>
        </div>
        
        <div className="text-center space-y-8 mt-2">
          <div className="space-y-1">
             <div className="text-[9px] text-slate-400 uppercase font-bold tracking-widest">Prepared By</div>
             <div className="h-0.5 bg-slate-100 w-24 mx-auto" />
             <div className="text-xs font-black text-slate-900">{managerName || 'System Generated'}</div>
          </div>
        </div>
      </div>

      <div className="mt-8 text-center text-[7px] text-slate-300 uppercase tracking-[0.2em]">
        End of Archive Report — Printed on {format(new Date(), 'dd/MM/yyyy HH:mm')}
      </div>
    </div>
    </>
  );
};

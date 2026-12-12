import React, { useEffect } from 'react';
import { format, isValid } from 'date-fns';
import { Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

const safeFormatDate = (dateStr: any, formatStr: string) => {
  if (!dateStr) return "N/A";
  try {
    const d = new Date(dateStr);
    if (!isValid(d)) return "N/A";
    return format(d, formatStr);
  } catch (e) {
    return "N/A";
  }
};

export const PrintInvoice = ({ invoice, layout, onPrinted }: any) => {

  const calculateTotal = (inv: any) => {
    const altTotal = parseFloat((inv.totalAmount || inv.amount || inv.total) as any) || 0;
    
    const itemsTotal = inv.items?.reduce((sum: number, item: any) => {
      let price = parseFloat(item.priceUsd as any) || parseFloat(item.price as any) || 0;
      const qty = parseFloat(item.quantity as any) || 1;
      
      if (price === 0 && altTotal > 0 && inv.items.length > 0) {
         price = (altTotal / inv.items.length) / qty;
      }
      
      return sum + (price * qty);
    }, 0) || 0;

    if (itemsTotal === 0 && altTotal) return altTotal;
    return itemsTotal;
  };

  const getPaidAmount = (inv: any) => {
    const initial = parseFloat(inv.amountReceivedUsd as any) || 0;
    const history = inv.paymentHistory?.reduce((sum: number, p: any) => sum + (parseFloat(p.amount as any) || 0), 0) || 0;
    return initial + history;
  };

  const usdToKhr = (usd: any, rate: any) => {
    const r = parseFloat(rate) || 4000;
    const u = parseFloat(usd) || 0;
    return Math.round(u * r);
  };

  const renderTextWithVars = (text: string) => {
    if (!text) return '';
    let output = text;
    output = output.replace(/\{nub\}/g, invoice.patientId || 'N/A');
    output = output.replace(/\{invoiceNumber\}/g, invoice.invoiceNumber || '');
    output = output.replace(/\{patientName\}/g, invoice.patientName || '');
    output = output.replace(/\{patientId\}/g, invoice.patientId || '');
    output = output.replace(/\{date\}/g, invoice.date ? safeFormatDate(invoice.date, 'dd/MM/yyyy') : '');
    output = output.replace(/\{gender\}/g, invoice.gender || '');
    output = output.replace(/\{age\}/g, invoice.age?.toString() || '');
    output = output.replace(/\{guichet\}/g, invoice.guichet || 'N/A');
    output = output.replace(/\{origine\}/g, 'Cambodian Passenger');
    output = output.replace(/\{cashier\}/g, invoice.cashier || '');
    output = output.replace(/\{residence\}/g, 'ព្រះសីហនុ');
    output = output.replace(/\{statut\}/g, '(C) Organization');
    output = output.replace(/\{doctor\}/g, invoice.doctor || '');
    output = output.replace(/\{paymentType\}/g, invoice.paymentType || 'N/A');
    const hasCtStandbyInLayout = Array.isArray(layout) && layout.some((el: any) => el.type === 'text' && el.content && el.content.includes('{ctScanStandby}'));
    const standbyLabel = invoice.ctScanStandby ? `CT-Scan Standby: ${invoice.ctScanStandby}` : '';
    const combinedNotes = !hasCtStandbyInLayout
      ? [standbyLabel, invoice.notes || ''].filter(Boolean).join('\n')
      : (invoice.notes || '');
    output = output.replace(/\{ctScanStandby\}/g, standbyLabel);
    output = output.replace(/\{notes\}/g, combinedNotes);
    const paidAmount = getPaidAmount(invoice);
    const totalAmount = calculateTotal(invoice);
    output = output.replace(/\{totalReceived\}/g, (invoice.paymentType === 'បណ្តាក់' ? paidAmount : totalAmount).toFixed(2));
    output = output.replace(/\{amountPaid\}/g, paidAmount.toFixed(2));
    output = output.replace(/\{balanceDue\}/g, (totalAmount - paidAmount).toFixed(2));
    output = output.replace(/\{totalReturned\}/g, '0.00');
    output = output.replace(/\{totalRiels\}/g, usdToKhr(totalAmount, invoice.exchangeRate).toLocaleString());
    output = output.replace(/\{amountPaidRiels\}/g, usdToKhr(paidAmount, invoice.exchangeRate).toLocaleString());
    output = output.replace(/\{balanceDueRiels\}/g, usdToKhr(totalAmount - paidAmount, invoice.exchangeRate).toLocaleString());
    return output;
  };

  useEffect(() => {
    if (invoice) {
      // Delay printing until React commits the DOM update and images/fonts have a chance to load
      const timerId = setTimeout(() => {
        try {
          window.print();
        } catch (e) {
          console.error("Print failed:", e);
        }
      }, 1500);

      const handleAfterPrint = () => {
        // Small delay to ensure the browser has finished its print-related state changes
        setTimeout(() => {
          onPrinted();
        }, 200);
      };
      
      window.addEventListener('afterprint', handleAfterPrint);

      return () => {
        clearTimeout(timerId);
        window.removeEventListener('afterprint', handleAfterPrint);
      };
    }
  }, [invoice, onPrinted]);

  if (!invoice) return null;

  return (
    <>
      <style>
        {`
          @media print {
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              box-sizing: border-box !important;
            }
            /* Hide EVERYTHING by default */
            body * {
              visibility: hidden;
            }
            /* Show only the print container and its children */
            .print-only, .print-only * {
              visibility: visible;
            }
            .print-only {
              position: absolute;
              left: 0;
              top: 0;
              width: 100%;
              margin: 0;
              padding: 0;
            }
            
            html, body { 
              margin: 0 !important; 
              padding: 0 !important; 
              background: white !important; 
              height: 100%;
            }
            @page {
              size: A4 portrait;
              margin: 0;
            }
            .print-container {
              width: 210mm !important;
              height: 297mm !important;
              margin: 0 auto !important;
              page-break-inside: avoid;
              page-break-after: avoid;
              box-sizing: border-box !important;
            }
          }
        `}
      </style>
      <div className="fixed inset-0 z-[9998] bg-slate-900/80 flex items-center justify-center print:hidden backdrop-blur-sm">
        <div className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full text-center space-y-4">
           <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto text-blue-600 mb-4">
             <Printer className="w-6 h-6" />
           </div>
           <h3 className="text-xl font-bold text-slate-800">Printing Invoice...</h3>
           <p className="text-slate-500 text-sm">Please wait while the print dialog opens.</p>
           
           {/* iFrame Warning explicitly for printing */}
           <div className="bg-orange-50 border border-orange-200 text-orange-800 text-xs p-3 rounded-xl text-left font-medium">
             <span className="font-bold block mb-1">If no dialog appears:</span>
             Your browser is likely blocking prints inside this embedded preview. Click the <strong className="font-bold">"Open in New Tab"</strong> button at the top right of your screen, and try printing from there.
           </div>

           <button onClick={onPrinted} className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition-colors w-full mt-6">
              Cancel / Close
           </button>
        </div>
      </div>
      <div className="hidden print:block w-full bg-white text-slate-900 font-khmer print-only">
        <div className="relative mx-auto print-container" style={{ width: '794px', height: '1123px' }}>
        {layout.map((el: any) => {
          const style: React.CSSProperties = {
            position: 'absolute',
            left: el.x,
            top: el.y,
            width: el.width,
            height: el.height,
          };

          if (el.type === 'header') {
            return (
              <div key={el.id} style={style}>
                 <div className="w-full h-full flex flex-col justify-center" style={{ textAlign: el.textAlign || 'center', color: el.color }}>
                    <h2 className="text-[17px] font-moul leading-tight">ព្រះរាជាណាចក្រកម្ពុជា</h2>
                    <h2 className="text-[17px] font-moul leading-tight">ជាតិ សាសនា ព្រះមហាក្សត្រ</h2>
                    <h1 className="text-[20px] font-moul mt-6">វិក្កយបត្រ</h1>
                    <h2 className="text-[14px] font-bold tracking-[0.2em] underline underline-offset-4 decoration-2 mt-1">FACTURE</h2>
                 </div>
              </div>
            );
          }

          if (el.type === 'patientInfo') {
            return (
              <div key={el.id} style={style}>
                <div className="w-full h-full grid grid-cols-2 gap-x-12 gap-y-1.5 text-[13.5px] leading-tight content-start font-sans">
                    <div className="flex"><span className="w-24 font-normal">Nub</span><span className="font-bold">: {invoice.patientId || 'N/A'}</span></div>
                    <div className="flex"><span className="w-28 font-normal">Facture N°</span><span className="font-bold">: {invoice.invoiceNumber}</span></div>
                    
                    <div className="flex"><span className="w-24 font-normal">Patient</span><span className="font-bold">: {invoice.patientName}</span></div>
                    <div className="flex"><span className="w-28 font-normal">Date</span><span className="font-bold">: {safeFormatDate(invoice.date, 'dd/MM/yyyy')}</span></div>
                    
                    <div className="flex"><span className="w-24 font-normal">Sexe, Age</span><span className="font-bold">: {invoice.gender}, {invoice.age} ans</span></div>
                    <div className="flex"><span className="w-28 font-normal">Guichet</span><span className="font-bold">: {invoice.guichet || 'N/A'}</span></div>
                    
                    <div className="flex"><span className="w-24 font-normal">Origine</span><span className="font-bold">: Cambodian Passenger</span></div>
                    <div className="flex"><span className="w-28 font-normal">Cashier</span><span className="font-bold">: {invoice.cashier}</span></div>
                    
                    <div className="flex"><span className="w-24 font-normal">Residence</span><span className="font-bold font-khmer">: ព្រះសីហនុ</span></div>
                    <div className="flex"><span className="w-28 font-normal">Paiement</span><span className="font-bold font-khmer">: {invoice.paymentType || 'N/A'}</span></div>
                    
                    {invoice.doctor && (<div className="flex col-span-2 mt-1"><span className="w-24 font-normal">Doctor</span><span className="font-bold">: {invoice.doctor}</span></div>)}
                </div>
              </div>
            );
          }

          if (el.type === 'line') {
            return (
              <div key={el.id} style={{ ...style, backgroundColor: el.color || '#000', borderRadius: '4px', transform: `rotate(${el.rotation || 0}deg)` }} />
            );
          }

          if (el.type === 'table') {
            const columns = el.columns || [];
            const bw = el.borderWidth || 2;
            const rowCount = el.rowCount || 1;

            return (
              <div key={el.id} style={style}>
                <div className="w-full h-full overflow-hidden">
                  <table 
                    className="w-full border-collapse text-[12px] font-sans bg-white"
                    style={{ border: `${bw}px solid black` }}
                  >
                    <thead>
                      <tr className="text-center font-bold" style={{ borderBottom: `${bw}px solid black` }}>
                        {columns.map((col: any) => (
                          <th key={col.id} className="font-bold p-1 last:border-r-0" style={{ width: col.width, borderRight: `${bw}px solid black` }}>
                            {col.header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: Math.max(invoice.items.length, rowCount) }).map((_, idx) => {
                        const item = invoice.items[idx];
                        let price = item ? (parseFloat(item.priceUsd as any) || parseFloat(item.price as any) || 0) : 0;
                        const qty = item ? (parseFloat(item.quantity as any) || 1) : 0;
                        
                        let itemTotalUsd = price * qty;

                        // If item has a specific total defined, prioritize it
                        if (item && item.total && !isNaN(parseFloat(item.total))) {
                           itemTotalUsd = parseFloat(item.total);
                           if (price === 0 && qty > 0) price = itemTotalUsd / qty;
                        }

                        // Last resort fallback from invoice global total
                        if (item && price === 0 && itemTotalUsd === 0) {
                          const altTotal = parseFloat((invoice.totalAmount || invoice.amount || invoice.total) as any) || 0;
                          if (altTotal > 0 && invoice.items.length > 0) {
                            price = (altTotal / invoice.items.length) / (qty || 1);
                            itemTotalUsd = price * qty;
                          }
                        }
                        
                        return (
                          <tr key={idx} className="text-center h-8" style={{ borderBottom: `${bw}px solid black` }}>
                            {columns.map((col: any) => {
                                let val = '';
                                if (item) {
                                  if (col.key === 'service') val = item.service || '';
                                  if (col.key === 'prestation') val = item.prestation || '';
                                  if (col.key === 'price') val = price > 0 ? price.toFixed(2) : '';
                                  if (col.key === 'quantity') val = qty > 0 ? qty.toString() : '';
                                  if (col.key === 'unit') val = item.unit || '';
                                  if (col.key === 'total') val = itemTotalUsd > 0 ? itemTotalUsd.toFixed(2) : '';
                                  if (col.key === 'riels') val = itemTotalUsd > 0 ? usdToKhr(itemTotalUsd, invoice.exchangeRate).toLocaleString() : '';
                                }
                                
                                return (
                                    <td key={col.id} className={`p-1 last:border-r-0 ${['price', 'total', 'riels'].includes(col.key) ? 'text-right' : (col.key === 'quantity' ? 'text-center' : 'text-left font-khmer')}`} style={{ borderRight: `${bw}px solid black` }}>
                                        {val}
                                    </td>
                                );
                            })}
                          </tr>
                        );
                      })}
                      <tr className="h-8 bg-slate-50 text-blue-700" style={{ borderTop: `${bw}px solid black` }}>
                        <td colSpan={columns.length - 2} className="text-right font-bold p-1 px-2 uppercase" style={{ borderRight: `${bw}px solid black` }}>TOTAL</td>
                        <td className="font-bold p-1 text-right" style={{ borderRight: `${bw}px solid black` }}>{ calculateTotal(invoice).toFixed(2) }</td>
                        <td className="font-bold p-1 text-right">{ usdToKhr(calculateTotal(invoice), invoice.exchangeRate).toLocaleString() }</td>
                      </tr>
                      {invoice.paymentType === 'បណ្តាក់' || (invoice.paymentHistory && invoice.paymentHistory.length > 0) ? (
                        <>
                          {(invoice.paymentHistory && invoice.paymentHistory.length > 0) && (
                            <>
                              <tr className="h-6 bg-slate-50/50" style={{ borderTop: `${bw}px solid black` }}>
                                <td colSpan={columns.length - 2} className="text-right p-1 px-2 text-slate-600 text-[10px] italic" style={{ borderRight: `${bw}px solid black` }}>
                                  INITIAL PAYMENT ({safeFormatDate(invoice.date, "dd/MM/yyyy")})
                                </td>
                                <td className="p-1 text-right text-slate-600 text-[10px] italic" style={{ borderRight: `${bw}px solid black` }}>{ (parseFloat(invoice.amountReceivedUsd as any) || 0).toFixed(2) }</td>
                                <td className="p-1 text-right text-slate-600 text-[10px] italic">{ usdToKhr(parseFloat(invoice.amountReceivedUsd as any) || 0, invoice.exchangeRate).toLocaleString() }</td>
                              </tr>
                              {invoice.paymentHistory.map((pmt: any, idx: number) => (
                                <tr key={idx} className="h-6 bg-slate-50/50" style={{ borderTop: `1px dashed #ccc`, borderBottom: idx === invoice.paymentHistory!.length - 1 ? `${bw}px solid black` : 'none' }}>
                                  <td colSpan={columns.length - 2} className="text-right p-1 px-2 text-slate-600 text-[10px] italic" style={{ borderRight: `${bw}px solid black` }}>
                                    PAYMENT ({safeFormatDate(pmt.date, "dd/MM/yyyy")}) {pmt.note ? `- ${pmt.note}` : ''}
                                  </td>
                                  <td className="p-1 text-right text-slate-600 text-[10px] italic" style={{ borderRight: `${bw}px solid black` }}>{ (parseFloat(pmt.amount as any) || 0).toFixed(2) }</td>
                                  <td className="p-1 text-right text-slate-600 text-[10px] italic">{ usdToKhr(parseFloat(pmt.amount as any) || 0, invoice.exchangeRate).toLocaleString() }</td>
                                </tr>
                              ))}
                            </>
                          )}
                          <tr className="h-8 bg-blue-50/30" style={{ borderTop: (invoice.paymentHistory && invoice.paymentHistory.length > 0) ? 'none' : `${bw}px solid black` }}>
                            <td colSpan={columns.length - 2} className="text-right font-bold p-1 px-2 uppercase text-blue-700" style={{ borderRight: `${bw}px solid black` }}>PAID (TOTAL)</td>
                            <td className="font-bold p-1 text-right text-blue-700" style={{ borderRight: `${bw}px solid black` }}>{ getPaidAmount(invoice).toFixed(2) }</td>
                            <td className="font-bold p-1 text-right text-blue-700">{ usdToKhr(getPaidAmount(invoice), invoice.exchangeRate).toLocaleString() }</td>
                          </tr>
                          <tr className="h-8 bg-orange-50/30" style={{ borderTop: `${bw}px solid black` }}>
                            <td colSpan={columns.length - 2} className="text-right font-bold p-1 px-2 uppercase text-orange-700" style={{ borderRight: `${bw}px solid black` }}>BALANCE DUE</td>
                            <td className="font-bold p-1 text-right text-orange-700" style={{ borderRight: `${bw}px solid black` }}>{ (calculateTotal(invoice) - getPaidAmount(invoice)).toFixed(2) }</td>
                            <td className="font-bold p-1 text-right text-orange-700">{ usdToKhr(calculateTotal(invoice) - getPaidAmount(invoice), invoice.exchangeRate).toLocaleString() }</td>
                          </tr>
                        </>
                      ) : (
                        <tr className="h-8 bg-slate-50 text-blue-700" style={{ borderTop: `${bw}px solid black` }}>
                          <td colSpan={columns.length - 2} className="text-right font-bold p-1 px-2 uppercase" style={{ borderRight: `${bw}px solid black` }}>TOTAL PAID</td>
                          <td className="font-bold p-1 text-right" style={{ borderRight: `${bw}px solid black` }}>{ calculateTotal(invoice).toFixed(2) }</td>
                          <td className="font-bold p-1 text-right">{ usdToKhr(calculateTotal(invoice), invoice.exchangeRate).toLocaleString() }</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }

          if (el.type === 'footer') {
            const total = calculateTotal(invoice);
            const rate = Number(invoice.exchangeRate) || 4000;
            const bw = el.borderWidth || 2;
            const amountPaid = getPaidAmount(invoice);
            const balanceDue = total - amountPaid;
            return (
              <div key={el.id} style={style}>
                <div className="w-full h-full flex flex-col items-end gap-2 text-[12px] font-sans">
                    <table className="border-collapse w-full bg-white shadow-sm" style={{ border: `${bw}px solid black` }}>
                        <tbody className="font-bold">
                            <tr style={{ borderBottom: `${bw}px solid black` }}>
                                <td className="p-1.5 px-3 uppercase text-[10px] w-1/2" style={{ borderRight: `${bw}px solid black` }}>
                                  PAID / MONTANT RECU {invoice.paymentType && <span className="font-khmer font-bold text-blue-900 text-[11px] normal-case ml-1">({invoice.paymentType})</span>}
                                </td>
                                <td className="p-1.5 px-3 text-right text-[11px] whitespace-nowrap" style={{ borderRight: `${bw}px solid black` }}>$US { amountPaid.toFixed(2) }</td>
                                <td className="p-1.5 px-3 text-right text-[11px] whitespace-nowrap">R { usdToKhr(amountPaid, rate).toLocaleString() }</td>
                            </tr>
                            {(invoice.paymentType === 'បណ្តាក់' || (invoice.paymentHistory && invoice.paymentHistory.length > 0)) && (
                              <tr style={{ borderBottom: `${bw}px solid black` }}>
                                <td className="p-1.5 px-3 uppercase text-[10px]" style={{ borderRight: `${bw}px solid black` }}>REMAINING BALANCE</td>
                                <td className="p-1.5 px-3 text-right text-[11px]" style={{ borderRight: `${bw}px solid black` }}>$US { balanceDue.toFixed(2) }</td>
                                <td className="p-1.5 px-3 text-right text-[11px]">R { usdToKhr(balanceDue, rate).toLocaleString() }</td>
                              </tr>
                            )}
                            <tr>
                                <td className="p-1.5 px-3 uppercase text-[10px]" style={{ borderRight: `${bw}px solid black` }}>MONTANT RENDU / CHANGE</td>
                                <td className="p-1.5 px-3 text-right text-[11px]" style={{ borderRight: `${bw}px solid black` }}>$US 0.00</td>
                                <td className="p-1.5 px-3 text-right text-[11px]">R 0</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
              </div>
            );
          }

          if (el.type === 'image') {
            return (
              <div key={el.id} style={{ ...style, backgroundImage: `url(${el.content})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }} />
            );
          }

          if (el.type === 'text') {
            return (
              <div key={el.id} style={style}>
                 <div style={{ fontSize: `${el.fontSize}px`, fontWeight: el.fontWeight, fontStyle: el.fontStyle, textAlign: el.textAlign, color: el.color, width: '100%', height: '100%', wordWrap: 'break-word', whiteSpace: 'pre-wrap', fontFamily: el.fontFamily, lineHeight: el.lineHeight }}>
                   {renderTextWithVars(el.content || '')}
                 </div>
              </div>
            );
          }

          if (el.type === 'qrcode') {
            return (
              <div key={el.id} style={style}>
                <div className="w-full h-full flex items-center justify-center bg-white p-2">
                   <QRCodeSVG 
                    value={renderTextWithVars(el.content || '')} 
                    size={parseFloat(String(el.width)) - 16 || 84} 
                    fgColor={el.color || '#000000'}
                  />
                </div>
              </div>
            );
          }

          return null;
        })}
        {(() => {
          const hasNotesInLayout = layout.some((el: any) => el.type === 'text' && el.content && el.content.includes('{notes}'));
          const hasCtStandbyInLayout = layout.some((el: any) => el.type === 'text' && el.content && el.content.includes('{ctScanStandby}'));
          const fallbackContent = [
            !hasCtStandbyInLayout && invoice.ctScanStandby ? `CT-Scan Standby: ${invoice.ctScanStandby}` : '',
            invoice.notes || ''
          ].filter(Boolean).join('\n');

          if (!hasNotesInLayout && fallbackContent) {
            const tableEl = layout.find((el: any) => el.type === 'table');
            const footerEl = layout.find((el: any) => el.type === 'footer');
            const noteX = tableEl ? tableEl.x : 35.9;
            const noteY = footerEl ? footerEl.y : 878.5;
            
            const tableWidth = tableEl ? (parseFloat(String(tableEl.width)) || 720) : 720;
            const footerWidth = footerEl ? (parseFloat(String(footerEl.width)) || 372) : 372;
            const noteWidth = Math.max(300, tableWidth - footerWidth - 30);

            return (
              <div style={{ position: 'absolute', left: noteX, top: noteY, width: noteWidth }}>
                <div className="font-bold text-[11px] uppercase text-slate-500 mb-1 border-b pb-0.5" style={{ fontFamily: '"Inter", sans-serif' }}>
                  Note / Remarks
                </div>
                <div className="text-[12px] text-slate-800 leading-tight whitespace-pre-wrap font-khmer break-words">
                  {fallbackContent}
                </div>
              </div>
            );
          }
          return null;
        })()}
      </div>
    </div>
    </>
  );
};

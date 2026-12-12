import React, { useState, useEffect } from 'react';
import { Rnd } from 'react-rnd';
import { Settings2, Plus, Type, Image, Trash2, AlignLeft, AlignCenter, AlignRight, ZoomIn, ZoomOut, Save, Check, Bold, Italic, Undo, Redo, Copy, Database, Download, Upload, QrCode, FileText, CreditCard } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

type ElementType = 'header' | 'patientInfo' | 'table' | 'footer' | 'text' | 'image' | 'line' | 'qrcode';

interface TableColumn {
  id: string;
  header: string;
  width: string;
  key: string;
}

interface CustomElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number | string;
  height: number | string;
  content?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold' | string;
  fontStyle?: 'normal' | 'italic' | string;
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  isLocked?: boolean;
  fontFamily?: string;
  lineHeight?: string | number;
  columns?: TableColumn[];
  borderWidth?: number;
  rowCount?: number;
  rotation?: number;
}

export const defaultElements: CustomElement[] = [
  { id: 'header', type: 'header', x: 20, y: 50, width: 754, height: 120, textAlign: 'center' },
  { id: 'patientInfo', type: 'patientInfo', x: 20, y: 200, width: 754, height: 150 },
  { 
    id: 'table', 
    type: 'table', 
    x: 20, 
    y: 360, 
    width: 754, 
    height: 200,
    columns: [
      { id: 'col_1', header: 'Service', width: '25%', key: 'service' },
      { id: 'col_2', header: 'Prestation', width: '25%', key: 'prestation' },
      { id: 'col_3', header: 'PU($US)', width: '12%', key: 'price' },
      { id: 'col_4', header: 'Qte', width: '6%', key: 'quantity' },
      { id: 'col_5', header: 'Unité', width: '8%', key: 'unit' },
      { id: 'col_6', header: 'Prix ($US)', width: '12%', key: 'total' },
      { id: 'col_7', header: 'Prix (Riels)', width: '12%', key: 'riels' }
    ]
  },
  { id: 'footer', type: 'footer', x: 20, y: 920, width: 754, height: 150, borderWidth: 2 }
];

export const LayoutDesigner = ({ 
  onLayoutChange,
  currentElements
}: { 
  onLayoutChange?: (elements: CustomElement[]) => void;
  currentElements?: CustomElement[];
}) => {
  const [zoom, setZoom] = useState<number>(0.7);
  const [elements, setElements] = useState<CustomElement[]>(currentElements || defaultElements);
  
  useEffect(() => {
    if (currentElements) {
      setElements(currentElements);
    }
  }, [currentElements]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [justSavedSlot, setJustSavedSlot] = useState<number | null>(null);
  const [savedSlots, setSavedSlots] = useState<number[]>([]);

  // Find filled slots on mount
  useEffect(() => {
    const filled = [];
    for (let i = 1; i <= 5; i++) {
        if (localStorage.getItem(`invoice-template-slot-${i}`)) filled.push(i);
    }
    setSavedSlots(filled);
  }, []);

  const syncToCloud = async (currentElements: CustomElement[], currentSlots?: any) => {
    // Handled in App.tsx usage which propagates up to useSettings syncing
  };

  // History for Undo/Redo
  const [history, setHistory] = useState<CustomElement[][]>([defaultElements]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const pushToHistory = (newElements: CustomElement[]) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newElements);
    if (newHistory.length > 50) newHistory.shift();
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    if (onLayoutChange) onLayoutChange(newElements);
  };

  const undo = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setElements(history[prevIndex]);
      if (onLayoutChange) onLayoutChange(history[prevIndex]);
    }
  };

  const redo = () => {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setElements(history[nextIndex]);
      if (onLayoutChange) onLayoutChange(history[nextIndex]);
    }
  };

  const saveTemplate = (slot: number) => {
    localStorage.setItem(`invoice-template-slot-${slot}`, JSON.stringify(elements));
    setSavedSlots(prev => prev.includes(slot) ? prev : [...prev, slot].sort((a, b) => a - b));
    setJustSavedSlot(slot);
    syncToCloud(elements);
    setTimeout(() => setJustSavedSlot(null), 2000);
  };

  const clearTemplate = (slot: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm(`Clear Template Slot ${slot}?`)) {
        localStorage.removeItem(`invoice-template-slot-${slot}`);
        setSavedSlots(savedSlots.filter(s => s !== slot));
        syncToCloud(elements);
    }
  };

  const loadTemplate = (slot: number) => {
    const saved = localStorage.getItem(`invoice-template-slot-${slot}`);
    if (saved) {
      if (confirm(`Load Template Slot ${slot}? Current unsaved changes will be lost.`)) {
        const newElements = JSON.parse(saved);
        setElements(newElements);
        pushToHistory(newElements);
        setSelectedId(null);
        syncToCloud(newElements);
        if (onLayoutChange) onLayoutChange(newElements);
      }
    } else {
      if (confirm(`Slot ${slot} is empty. Would you like to SAVE your current design to this slot?`)) {
        saveTemplate(slot);
      }
    }
  };

  const handleSave = () => {
    setIsSaved(true);
    syncToCloud(elements);
    if (onLayoutChange) onLayoutChange(elements);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const handleExportLayout = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(elements));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href",     dataStr     );
    dlAnchorElem.setAttribute("download", "invoice-layout.json");
    dlAnchorElem.click();
  };

  const handleImportLayout = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.readAsText(file, "UTF-8");
        reader.onload = function (evt) {
            try {
                const parsed = JSON.parse(evt.target?.result as string);
                setElements(parsed);
                pushToHistory(parsed);
                setSelectedId(null);
                if (onLayoutChange) onLayoutChange(parsed);
                handleSave(); // Auto-save after import
                alert('Layout imported successfully!');
            } catch (err) {
                alert('Invalid JSON file.');
            }
        }
      }
    };
    input.click();
  };

  const updateElement = (id: string, updates: Partial<CustomElement>) => {
    const newElements = elements.map(el => el.id === id ? { ...el, ...updates } : el);
    setElements(newElements);
    pushToHistory(newElements);
  };

  const addTextElement = () => {
    const newEl: CustomElement = {
      id: `text_${Date.now()}`,
      type: 'text',
      x: 50,
      y: 50,
      width: 200,
      height: 50,
      content: 'New Text Content',
      fontSize: 14,
      fontWeight: 'normal',
      textAlign: 'left',
      color: '#000000'
    };
    const newElements = [...elements, newEl];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(newEl.id);
  };

  const addImageElement = () => {
    const url = prompt('Enter Image URL:', 'https://via.placeholder.com/150');
    if (url) {
      const newEl: CustomElement = {
        id: `img_${Date.now()}`,
        type: 'image',
        x: 50,
        y: 50,
        width: 150,
        height: 150,
        content: url
      };
      const newElements = [...elements, newEl];
      setElements(newElements);
      pushToHistory(newElements);
      setSelectedId(newEl.id);
    }
  };

  const addQrCodeElement = () => {
    const newEl: CustomElement = {
      id: `qr_${Date.now()}`,
      type: 'qrcode',
      x: 650,
      y: 50,
      width: 100,
      height: 100,
      content: '{patientId}',
      color: '#000000'
    };
    const newElements = [...elements, newEl];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(newEl.id);
  };

  const addLineElement = () => {
    const newEl: CustomElement = {
      id: `line_${Date.now()}`,
      type: 'line',
      x: 50,
      y: 100,
      width: 700,
      height: 2,
      color: '#000000',
      rotation: 0
    };
    const newElements = [...elements, newEl];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(newEl.id);
  };

  const addNotesElement = () => {
    const newEl: CustomElement = {
      id: `notes_${Date.now()}`,
      type: 'text',
      x: 35.9,
      y: 800,
      width: 350,
      height: 80,
      content: 'Note / Remarks:\n{notes}',
      fontSize: 13,
      fontWeight: 'normal',
      textAlign: 'left',
      color: '#000000',
      fontFamily: '"Inter", sans-serif',
      lineHeight: '1.4'
    };
    const newElements = [...elements, newEl];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(newEl.id);
  };

  const addPaymentTypeElement = () => {
    const newEl: CustomElement = {
      id: `payment_${Date.now()}`,
      type: 'text',
      x: 35.9,
      y: 320,
      width: 250,
      height: 40,
      content: 'Paiement: {paymentType}',
      fontSize: 13.5,
      fontWeight: 'bold',
      textAlign: 'left',
      color: '#000000',
      fontFamily: '"Noto Sans Khmer", sans-serif',
      lineHeight: '1.4'
    };
    const newElements = [...elements, newEl];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(newEl.id);
  };

  const addTableElement = () => {
    const colsCountStr = prompt('Enter number of columns:', '4');
    const rowsCountStr = prompt('Enter number of rows (empty ones):', '3');
    
    if (colsCountStr && rowsCountStr) {
      const colsCount = parseInt(colsCountStr) || 4;
      const rowsCount = parseInt(rowsCountStr) || 3;
      
      const newCols: TableColumn[] = [];
      for (let i = 1; i <= colsCount; i++) {
        newCols.push({ id: `col_${Date.now()}_${i}`, header: `Col ${i}`, width: `${Math.floor(100/colsCount)}%`, key: '' });
      }

      const newEl: CustomElement = {
        id: `table_${Date.now()}`,
        type: 'table',
        x: 50,
        y: 300,
        width: 754,
        height: 150,
        columns: newCols,
        rowCount: rowsCount,
        borderWidth: 2
      };
      const newElements = [...elements, newEl];
      setElements(newElements);
      pushToHistory(newElements);
      setSelectedId(newEl.id);
    }
  };

  const deleteElement = (id: string) => {
    const newElements = elements.filter(el => el.id !== id);
    setElements(newElements);
    pushToHistory(newElements);
    if (selectedId === id) setSelectedId(null);
  };

  const resetLayout = () => {
    if (confirm('Are you sure you want to reset layout back to the standard invoice template?')) {
       setElements(defaultElements);
       setSelectedId(null);
       pushToHistory(defaultElements);
       syncToCloud(defaultElements);
    }
  };

  const clearAll = () => {
    if (confirm('Are you sure you want to delete ALL elements on the canvas?')) {
       setElements([]);
       setSelectedId(null);
       pushToHistory([]);
       syncToCloud([]);
    }
  };

  const selectedElement = elements.find(el => el.id === selectedId);

  const handleUngroup = (id: string, type: string) => {
    const el = elements.find(e => e.id === id);
    if (!el) return;

    const uid = () => `text_${Math.random().toString(36).substr(2, 9)}`;
    const children: CustomElement[] = [];

    const ex = typeof el.x === 'number' ? el.x : 0;
    const ey = typeof el.y === 'number' ? el.y : 0;
    const ew = typeof el.width === 'number' ? el.width : 754;

    if (type === 'header') {
        const khmerFont = '"Khmer OS System", "Noto Sans Khmer", sans-serif';
        const moulFont = '"Moul", serif';
        children.push(
          { id: uid(), type: 'text', x: ex, y: ey + 20, width: ew, height: 26, content: 'ព្រះរាជាណាចក្រកម្ពុជា', textAlign: 'center', fontSize: 17, fontFamily: moulFont },
          { id: uid(), type: 'text', x: ex, y: ey + 46, width: ew, height: 26, content: 'ជាតិ សាសនា ព្រះមហាក្សត្រ', textAlign: 'center', fontSize: 17, fontFamily: moulFont },
          { id: uid(), type: 'text', x: ex, y: ey + 80, width: ew, height: 35, content: 'វិក្កយបត្រ', textAlign: 'center', fontSize: 20, fontWeight: 'bold', fontFamily: moulFont },
          { id: uid(), type: 'text', x: ex, y: ey + 115, width: ew, height: 24, content: 'FACTURE', textAlign: 'center', fontSize: 14, fontWeight: 'bold', fontFamily: khmerFont }
        );
    } else if (type === 'patientInfo') {
        const halfW = typeof ew === 'number' ? ew / 2 : 300;
        const khmerFont = '"Khmer OS System", "Noto Sans Khmer", sans-serif';
        const lh = '30px'; // Line height to spread 5 lines across 160px height
        
        const leftLabels = ['Nub', 'Patient', 'Sexe, Age', 'Origine', 'Residence'].join('\n');
        const leftValues = [': {nub}', ': {patientName}', ': {gender}, {age} ans', ': {origine}', ': {residence}'].join('\n');
        
        const rightLabels = ['Facture N°', 'Date', 'Guichet', 'Cashier', 'Paiement'].join('\n');
        const rightValues = [': {invoiceNumber}', ': {date}', ': {guichet}', ': {cashier}', ': {paymentType}'].join('\n');
        
        children.push(
            { id: uid(), type: 'text', x: ex, y: ey, width: 80, height: 160, content: leftLabels, fontSize: 13.5, fontFamily: khmerFont, lineHeight: lh },
            { id: uid(), type: 'text', x: ex + 80, y: ey, width: halfW - 80, height: 160, content: leftValues, fontSize: 13.5, fontFamily: khmerFont, lineHeight: lh },
            { id: uid(), type: 'text', x: ex + halfW + 120, y: ey, width: 90, height: 160, content: rightLabels, fontSize: 13.5, fontFamily: khmerFont, lineHeight: lh },
            { id: uid(), type: 'text', x: ex + halfW + 210, y: ey, width: halfW - 120 - 90, height: 160, content: rightValues, fontSize: 13.5, fontFamily: khmerFont, lineHeight: lh }
        );
    } else if (type === 'footer') {
        const khmerFont = '"Khmer OS System", "Noto Sans Khmer", sans-serif';
        children.push(
           { id: uid(), type: 'text', x: ex + ew - 330, y: ey, width: 330, height: 26, content: 'MONTANT RECU:  $US {totalReceived}  |  R {totalRiels}', fontSize: 12, fontWeight: 'bold', textAlign: 'right', fontFamily: khmerFont },
           { id: uid(), type: 'text', x: ex + ew - 330, y: ey + 30, width: 330, height: 26, content: 'MONTANT RENDU:  $US {totalReturned}  |  R 0', fontSize: 12, fontWeight: 'bold', textAlign: 'right', fontFamily: khmerFont }
        );
    } else if (type === 'table') {
        alert("Tables cannot be ungrouped visually yet due to complex borders. You can delete it and manually add text blocks if needed.");
        return;
    }

    const newElements = [...elements.filter(e => e.id !== id), ...children];
    setElements(newElements);
    pushToHistory(newElements);
    setSelectedId(null);
  };

  const renderContent = (el: CustomElement) => {
    if (el.type === 'text') {
      return (
        <div style={{ 
          fontSize: `${el.fontSize}px`, 
          fontWeight: el.fontWeight, 
          fontStyle: el.fontStyle,
          textAlign: el.textAlign, 
          color: el.color, 
          width: '100%', 
          height: '100%', 
          wordWrap: 'break-word', 
          whiteSpace: 'pre-wrap', 
          fontFamily: el.fontFamily, 
          lineHeight: el.lineHeight 
        }}>
          {el.content}
        </div>
      );
    }
    
    if (el.type === 'header') {
       return (
         <div className="w-full h-full flex flex-col justify-center" style={{ textAlign: el.textAlign || 'center', color: el.color }}>
            <h2 className="text-[17px] font-moul leading-tight">ព្រះរាជាណាចក្រកម្ពុជា</h2>
            <h2 className="text-[17px] font-moul leading-tight">ជាតិ សាសនា ព្រះមហាក្សត្រ</h2>
            <h1 className="text-[20px] font-moul mt-6">វិក្កយបត្រ</h1>
            <h2 className="text-[14px] font-bold tracking-[0.2em] underline underline-offset-4 decoration-2 mt-1">FACTURE</h2>
         </div>
       );
    }
    if (el.type === 'patientInfo') {
        return (
            <div className="w-full h-full grid grid-cols-2 gap-x-12 gap-y-1.5 text-[13.5px] leading-tight content-start font-sans">
                <div className="flex"><span className="w-24 font-normal">Nub</span><span className="font-bold">: </span></div>
                <div className="flex"><span className="w-28 font-normal">Facture N°</span><span className="font-bold">: INV-00746971</span></div>
                
                <div className="flex"><span className="w-24 font-normal">Patient</span><span className="font-bold">: Cana Sina (SSB_11)</span></div>
                <div className="flex"><span className="w-28 font-normal">Date</span><span className="font-bold">: 31/03/2026</span></div>
                
                <div className="flex"><span className="w-24 font-normal">Sexe, Age</span><span className="font-bold">: Féminin, 41 ans</span></div>
                <div className="flex"><span className="w-28 font-normal">Guichet</span><span className="font-bold">: N/A</span></div>
                
                <div className="flex"><span className="w-24 font-normal">Origine</span><span className="font-bold">: Cambodian Passenger</span></div>
                <div className="flex"><span className="w-28 font-normal">Cashier</span><span className="font-bold">: OM RATANA</span></div>
                
                <div className="flex"><span className="w-24 font-normal">Residence</span><span className="font-bold font-khmer">: ព្រះសីហនុ</span></div>
                <div className="flex"><span className="w-28 font-normal">Paiement</span><span className="font-bold font-khmer">: សាច់ប្រាក់ (Cash)</span></div>
            </div>
        );
    }
    if (el.type === 'line') {
      return (
        <div style={{ 
          width: '100%', 
          height: '100%', 
          backgroundColor: el.color || '#000000',
          borderRadius: '4px',
          transform: `rotate(${el.rotation || 0}deg)`
        }} />
      );
    }

    if (el.type === 'table') {
        const columns = el.columns || [];
        const bw = el.borderWidth || 2;
        const rowCount = el.rowCount || 1;
        
        return (
            <div className="w-full h-full overflow-hidden">
                <table 
                  className="w-full border-collapse bg-white text-[12px] font-sans"
                  style={{ border: `${bw}px solid black` }}
                >
                    <thead>
                        <tr className="text-center font-bold" style={{ borderBottom: `${bw}px solid black` }}>
                            {columns.map(col => (
                                <th key={col.id} className="font-bold p-1 last:border-r-0" style={{ width: col.width, borderRight: `${bw}px solid black` }}>
                                    {col.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rowCount }).map((_, rIdx) => (
                          <tr key={rIdx} className="text-center h-8" style={{ borderBottom: rIdx === rowCount - 1 ? 'none' : `${bw}px solid black` }}>
                              {columns.map(col => (
                                  <td key={col.id} className="p-1 last:border-r-0" style={{ borderRight: `${bw}px solid black` }}>...</td>
                              ))}
                          </tr>
                        ))}
                        <tr className="h-8 bg-slate-50 text-blue-700" style={{ borderTop: `${bw}px solid black` }}>
                            <td colSpan={columns.length - 2} className="text-right font-bold p-1 px-2 uppercase" style={{ borderRight: `${bw}px solid black` }}>TOTAL</td>
                            <td className="font-bold p-1 text-right" style={{ borderRight: `${bw}px solid black` }}>0.00</td>
                            <td className="font-bold p-1 text-right">0</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        );
    }
    if (el.type === 'footer') {
        const bw = el.borderWidth || 2;
        return (
            <div className="w-full h-full flex flex-col items-end gap-2 text-[12px] font-sans">
                <table className="border-collapse w-full bg-white shadow-sm" style={{ border: `${bw}px solid black` }}>
                    <tbody className="font-bold">
                        <tr style={{ borderBottom: `${bw}px solid black` }}>
                            <td className="p-1.5 px-3 uppercase w-1/2" style={{ borderRight: `${bw}px solid black` }}>MONTANT RECU</td>
                            <td className="p-1.5 px-3 text-right" style={{ borderRight: `${bw}px solid black` }}>$US 0.00</td>
                            <td className="p-1.5 px-3 text-right">R 0</td>
                        </tr>
                        <tr>
                            <td className="p-1.5 px-3 uppercase w-1/2" style={{ borderRight: `${bw}px solid black` }}>MONTANT RENDU</td>
                            <td className="p-1.5 px-3 text-right" style={{ borderRight: `${bw}px solid black` }}>$US 0.00</td>
                            <td className="p-1.5 px-3 text-right">R 0</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        );
    }
    if (el.type === 'qrcode') {
      return (
        <div className="w-full h-full flex items-center justify-center bg-white p-2">
           <QRCodeSVG 
            value={el.content || 'QR'} 
            size={parseFloat(String(el.width)) - 16 || 80} 
            fgColor={el.color || '#000000'}
          />
        </div>
      );
    }
    return null;
  };

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden font-khmer font-sans">
      
      {/* Property Sidebar (Left) */}
      <div className="w-80 bg-white border-r border-slate-200 flex flex-col shadow-sm z-10 hidden md:flex">
         <div className="p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div className="flex items-center gap-2 text-slate-800 font-bold">
              <Settings2 className="w-5 h-5 text-blue-600" />
              Page Builder
            </div>
         </div>
         
         <div className="p-4 border-b border-slate-100 grid grid-cols-2 gap-2">
            <button onClick={addTextElement} className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors text-[11px] font-bold uppercase tracking-tight">
                <Type className="w-4 h-4" /> Text
            </button>
            <button onClick={addTableElement} className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors text-[11px] font-bold uppercase tracking-tight">
                <Settings2 className="w-4 h-4" /> Table
            </button>
            <button onClick={addLineElement} className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors text-[11px] font-bold uppercase tracking-tight">
                <div className="w-4 h-[2px] bg-current"></div> Line
            </button>
            <button onClick={addImageElement} className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors text-[11px] font-bold uppercase tracking-tight">
                <Image className="w-4 h-4" /> Image
            </button>
            <button onClick={addQrCodeElement} className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg hover:border-blue-400 hover:text-blue-600 transition-colors text-[11px] font-bold uppercase tracking-tight">
                <QrCode className="w-4 h-4" /> QR Code
            </button>
            <button onClick={addNotesElement} className="col-span-2 flex items-center justify-center gap-2 p-2.5 border border-indigo-200 bg-indigo-50/40 text-indigo-700 rounded-xl hover:bg-indigo-50 hover:border-indigo-400 transition-all text-xs font-black uppercase tracking-wide">
                <FileText className="w-4.5 h-4.5" /> + Add Note / Remarks
            </button>
            <button onClick={addPaymentTypeElement} className="col-span-2 flex items-center justify-center gap-2 p-2.5 border border-emerald-200 bg-emerald-50/40 text-emerald-700 rounded-xl hover:bg-emerald-50 hover:border-emerald-400 transition-all text-xs font-black uppercase tracking-wide">
                <CreditCard className="w-4.5 h-4.5 text-emerald-600" /> + Add Payment Type ({'{paymentType}'})
            </button>
            
            <button 
                onClick={handleSave} 
                className={`col-span-2 mt-2 flex items-center justify-center gap-2 p-3 rounded-lg text-xs font-bold transition-all shadow-sm ${isSaved ? 'bg-emerald-500 text-white shadow-emerald-500/30' : 'bg-slate-800 text-white hover:bg-slate-700 shadow-slate-800/30'}`}
            >
                {isSaved ? <><Check className="w-5 h-5" /> Saved & Ready!</> : <><Save className="w-5 h-5" /> Save Layout</>}
            </button>
            
            <div className="col-span-2 mt-4 pt-4 border-t border-slate-100 flex flex-col gap-2">
                <div className="mb-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2 px-1">Design Templates (5 Slots)</label>
                    <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5].map(slot => (
                            <div key={slot} className="flex flex-col gap-1">
                                <button 
                                    onClick={() => loadTemplate(slot)}
                                    title={savedSlots.includes(slot) ? `Load Slot ${slot}` : `Slot ${slot} is empty`}
                                    className={`h-10 border rounded-lg flex items-center justify-center text-xs font-bold transition-all relative group/slot ${justSavedSlot === slot ? 'bg-emerald-500 text-white border-emerald-600 scale-105' : savedSlots.includes(slot) ? 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100' : 'bg-slate-50 text-slate-300 border-slate-200 hover:bg-slate-100'}`}
                                >
                                    {justSavedSlot === slot ? <Check className="w-4 h-4" /> : slot}
                                    {savedSlots.includes(slot) && justSavedSlot !== slot && (
                                        <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white shadow-sm"></div>
                                    )}
                                </button>
                                <div className="flex flex-col">
                                    <button 
                                        onClick={() => saveTemplate(slot)}
                                        title={`Save to Slot ${slot}`}
                                        className="p-1 hover:bg-slate-100 rounded text-[8px] text-slate-500 font-bold uppercase text-center"
                                    >
                                        Save
                                    </button>
                                    {savedSlots.includes(slot) && (
                                        <button 
                                            onClick={(e) => clearTemplate(slot, e)}
                                            className="p-1 hover:bg-rose-50 rounded text-[8px] text-rose-400 font-bold uppercase text-center"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col gap-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2 px-1 text-center">Global Table Line Size</label>
                    <div className="flex items-center gap-2 px-1">
                        <select 
                            onChange={(e) => {
                                const size = parseInt(e.target.value);
                                if (size > 0) {
                                    const newElements = elements.map(el => 
                                        (el.type === 'table' || el.type === 'footer') ? { ...el, borderWidth: size } : el
                                    );
                                    setElements(newElements);
                                    pushToHistory(newElements);
                                }
                            }}
                            className="w-full text-xs p-2.5 border border-slate-200 rounded-lg bg-slate-50 font-bold focus:ring-2 focus:ring-blue-100 outline-none text-center"
                        >
                            <option value="">Choose All Table Line Size</option>
                            {[1, 2, 3, 4, 5, 6, 8, 10].map(s => <option key={s} value={s}>{s} px</option>)}
                        </select>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100">
                    <button 
                        onClick={handleExportLayout} 
                        className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all text-[11px] font-bold uppercase tracking-wider"
                    >
                        <Download className="w-4 h-4" /> Export
                    </button>
                    <button 
                        onClick={handleImportLayout} 
                        className="flex items-center justify-center gap-2 p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all text-[11px] font-bold uppercase tracking-wider"
                    >
                        <Upload className="w-4 h-4" /> Import
                    </button>
                </div>

                <button 
                    onClick={resetLayout} 
                    className="w-full mt-2 flex items-center justify-center gap-2 p-2.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all text-[11px] font-bold uppercase tracking-wider"
                >
                    <Undo className="w-4 h-4" /> Reset to Original Layout
                </button>
                <button 
                    onClick={clearAll} 
                    className="w-full flex items-center justify-center gap-2 p-2.5 border border-red-100 rounded-lg text-red-500 hover:bg-red-50 hover:border-red-200 transition-all text-[11px] font-bold uppercase tracking-wider"
                >
                    <Trash2 className="w-4 h-4" /> Clear All Canvas
                </button>
            </div>
         </div>

         <div className="flex-1 overflow-y-auto p-5">
            {selectedElement ? (
               <div className="space-y-6">
                  <div>
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex justify-between items-center">
                       Element Properties
                       <div className="flex gap-2">
                         {['header', 'patientInfo', 'footer'].includes(selectedElement.type) && (
                            <button onClick={() => handleUngroup(selectedElement.id, selectedElement.type)} className="text-blue-500 hover:bg-blue-50 px-2 py-1 rounded text-[10px] font-bold uppercase border border-blue-200">
                               Ungroup
                            </button>
                         )}
                         <button onClick={() => deleteElement(selectedElement.id)} className="text-rose-500 hover:bg-rose-50 p-1 rounded">
                           <Trash2 className="w-4 h-4" />
                         </button>
                       </div>
                    </h3>
                    
                    <div className="space-y-4">
                       <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="text-xs text-slate-500 mb-1 block">X (Position)</label>
                            <input type="number" value={Math.round(selectedElement.x)} onChange={(e) => updateElement(selectedElement.id, { x: Number(e.target.value) })} className="w-full text-sm p-2 border rounded bg-slate-50" />
                          </div>
                          <div>
                            <label className="text-xs text-slate-500 mb-1 block">Y (Position)</label>
                            <input type="number" value={Math.round(selectedElement.y)} onChange={(e) => updateElement(selectedElement.id, { y: Number(e.target.value) })} className="w-full text-sm p-2 border rounded bg-slate-50" />
                          </div>
                       </div>
                       <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="text-xs text-slate-500 mb-1 block">Width</label>
                            <input type="number" value={Math.round(parseFloat(String(selectedElement.width)) || 0)} onChange={(e) => updateElement(selectedElement.id, { width: Number(e.target.value) })} className="w-full text-sm p-2 border rounded bg-slate-50" />
                          </div>
                          <div>
                            <label className="text-xs text-slate-500 mb-1 block">Height</label>
                            <input type="number" value={Math.round(parseFloat(String(selectedElement.height)) || 0)} onChange={(e) => updateElement(selectedElement.id, { height: Number(e.target.value) })} className="w-full text-sm p-2 border rounded bg-slate-50" />
                          </div>
                       </div>

                       {/* Table Settings */}
                       {selectedElement.type === 'table' && (
                        <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl space-y-3 !mt-4">
                           <h4 className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Table Settings</h4>
                           <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="text-[9px] text-slate-400 uppercase font-black mb-1 block">Inner Rows</label>
                                <input 
                                  type="number" 
                                  min="1" 
                                  max="30"
                                  value={selectedElement.rowCount || 1} 
                                  onChange={(e) => updateElement(selectedElement.id, { rowCount: Number(e.target.value) })} 
                                  className="w-full text-xs p-2 border border-blue-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-100 outline-none font-bold" 
                                />
                              </div>
                              <div>
                                <label className="text-[9px] text-slate-400 uppercase font-black mb-1 block">Line Size</label>
                                <input 
                                  type="number" 
                                  min="1" 
                                  max="10"
                                  value={selectedElement.borderWidth || 2} 
                                  onChange={(e) => updateElement(selectedElement.id, { borderWidth: Number(e.target.value) })} 
                                  className="w-full text-xs p-2 border border-blue-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-100 outline-none font-bold" 
                                />
                              </div>
                           </div>
                        </div>
                       )}
                    </div>
                  </div>

                  {(selectedElement.type === 'text' || selectedElement.type === 'header' || selectedElement.type === 'qrcode') && (
                     <div className="space-y-4 pt-4 border-t border-slate-100">
                        {(selectedElement.type === 'text' || selectedElement.type === 'qrcode') && (
                           <div>
                              <label className="text-xs text-slate-500 mb-1 block">
                                {selectedElement.type === 'qrcode' ? 'QR Value (Variables allowed)' : 'Content'}
                              </label>
                              <textarea 
                                 value={selectedElement.content} 
                                 onChange={(e) => updateElement(selectedElement.id, { content: e.target.value })}
                                 className="w-full text-sm p-2 border rounded bg-slate-50 resize-y"
                                 rows={selectedElement.type === 'qrcode' ? 2 : 3}
                              />
                              <div className="mt-2 p-2 bg-blue-50/70 border border-blue-100 rounded-lg text-xs text-slate-600">
                                <span className="font-bold text-blue-800 block mb-1.5 text-[11px] uppercase tracking-wider">Click to Insert Variables:</span>
                                <div className="flex flex-wrap gap-1">
                                  {[
                                    '{paymentType}', '{doctor}', '{patientName}', '{invoiceNumber}', '{date}', 
                                    '{cashier}', '{gender}', '{age}', '{patientId}', '{totalReceived}', '{totalRiels}', '{notes}', '{ctScanStandby}'
                                  ].map(v => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() => updateElement(selectedElement.id, { content: (selectedElement.content || '') + ' ' + v })}
                                      className="px-1.5 py-0.5 bg-white border border-blue-200 hover:bg-blue-600 hover:text-white hover:border-blue-600 rounded text-[10px] font-mono font-bold text-blue-700 transition-colors shadow-2xs"
                                    >
                                      + {v}
                                    </button>
                                  ))}
                                </div>
                              </div>
                           </div>
                        )}
                        {selectedElement.type !== 'qrcode' && (
                          <div>
                             <label className="text-xs text-slate-500 mb-1 block">Font Family</label>
                             <select 
                               value={selectedElement.fontFamily || ''} 
                               onChange={(e) => updateElement(selectedElement.id, { fontFamily: e.target.value })} 
                               className="w-full text-sm p-2 border rounded bg-slate-50"
                             >
                                <option value="">Default (Inherit)</option>
                                <option value='"Noto Sans Khmer", sans-serif'>Noto Sans Khmer</option>
                                <option value='"Siemreap", sans-serif'>Siemreap</option>
                                <option value='"Moul", serif'>Moul</option>
                                <option value='"Tacteing", "Khmer OS Tacteing", sans-serif'>Tacteing</option>
                                <option value='"Inter", sans-serif'>Inter (English default)</option>
                                <option value='monospace'>Monospace</option>
                             </select>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                           {selectedElement.type !== 'qrcode' ? (
                             <>
                               <div>
                                 <label className="text-xs text-slate-500 mb-1 block">Font Size (px)</label>
                                 <input type="number" value={selectedElement.fontSize || 14} onChange={(e) => updateElement(selectedElement.id, { fontSize: Number(e.target.value) })} className="w-full text-sm p-2 border rounded bg-slate-50" />
                               </div>
                               <div>
                                 <label className="text-xs text-slate-500 mb-1 block">Style</label>
                                 <div className="flex border rounded bg-slate-50 overflow-hidden">
                                    <button 
                                      onClick={() => updateElement(selectedElement.id, { fontWeight: selectedElement.fontWeight === 'bold' ? 'normal' : 'bold' })} 
                                      className={`flex-1 p-2 flex justify-center hover:bg-slate-200 border-r ${selectedElement.fontWeight === 'bold' ? 'bg-slate-200 text-blue-600' : 'text-slate-500'}`}
                                      title="Bold"
                                    >
                                      <Bold className="w-4 h-4" />
                                    </button>
                                    <button 
                                      onClick={() => updateElement(selectedElement.id, { fontStyle: selectedElement.fontStyle === 'italic' ? 'normal' : 'italic' })} 
                                      className={`flex-1 p-2 flex justify-center hover:bg-slate-200 ${selectedElement.fontStyle === 'italic' ? 'bg-slate-200 text-blue-600' : 'text-slate-500'}`}
                                      title="Italic"
                                    >
                                      <Italic className="w-4 h-4" />
                                    </button>
                                 </div>
                               </div>
                               <div className="col-span-2">
                                 <label className="text-xs text-slate-500 mb-1 block font-bold">Text Color / ពណ៌អត្ថបទ</label>
                                 <div className="flex items-center gap-3">
                                   <input 
                                     type="color" 
                                     value={selectedElement.color || '#000000'} 
                                     onChange={(e) => updateElement(selectedElement.id, { color: e.target.value })} 
                                     className="w-12 h-9 p-1 border rounded bg-slate-100 cursor-pointer flex-shrink-0" 
                                   />
                                   <input 
                                     type="text" 
                                     value={selectedElement.color || '#000000'} 
                                     onChange={(e) => updateElement(selectedElement.id, { color: e.target.value })} 
                                     placeholder="#000000" 
                                     className="flex-1 text-sm p-2 border rounded bg-slate-50 uppercase font-mono outline-none focus:ring-2 focus:ring-blue-100 focus:bg-white" 
                                   />
                                 </div>
                                 <div className="flex flex-wrap gap-1.5 mt-2">
                                   {[
                                     { name: 'Black', hex: '#000000' },
                                     { name: 'Slate', hex: '#475569' },
                                     { name: 'Blue', hex: '#1e3a8a' },
                                     { name: 'Teal', hex: '#0f766e' },
                                     { name: 'Red', hex: '#b91c1c' },
                                     { name: 'Orange', hex: '#c2410c' }
                                   ].map((preset) => (
                                     <button
                                       key={preset.hex}
                                       type="button"
                                       onClick={() => updateElement(selectedElement.id, { color: preset.hex })}
                                       className="flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[10px] font-medium hover:bg-slate-50 transition-colors"
                                       style={{ borderColor: (selectedElement.color || '#000000').toLowerCase() === preset.hex.toLowerCase() ? preset.hex : '#e2e8f0' }}
                                     >
                                       <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.hex }}></span>
                                       {preset.name}
                                     </button>
                                   ))}
                                 </div>
                               </div>
                             </>
                           ) : (
                             <div className="col-span-2">
                                <label className="text-xs text-slate-500 mb-1 block">QR Color</label>
                                <input type="color" value={selectedElement.color || '#000000'} onChange={(e) => updateElement(selectedElement.id, { color: e.target.value })} className="w-full h-8 p-1 border rounded bg-slate-100 cursor-pointer" />
                             </div>
                           )}
                        </div>
                        {selectedElement.type !== 'qrcode' && (
                          <div>
                             <label className="text-xs text-slate-500 mb-1 block">Text Align</label>
                             <div className="flex border rounded bg-slate-50 overflow-hidden">
                                <button onClick={() => updateElement(selectedElement.id, { textAlign: 'left' })} className={`flex-1 p-2 flex justify-center hover:bg-slate-200 ${selectedElement.textAlign === 'left' ? 'bg-slate-200 text-blue-600' : ''}`}><AlignLeft className="w-4 h-4" /></button>
                                <button onClick={() => updateElement(selectedElement.id, { textAlign: 'center' })} className={`flex-1 p-2 flex justify-center hover:bg-slate-200 border-l border-r ${selectedElement.textAlign === 'center' ? 'bg-slate-200 text-blue-600' : ''}`}><AlignCenter className="w-4 h-4" /></button>
                                <button onClick={() => updateElement(selectedElement.id, { textAlign: 'right' })} className={`flex-1 p-2 flex justify-center hover:bg-slate-200 ${selectedElement.textAlign === 'right' ? 'bg-slate-200 text-blue-600' : ''}`}><AlignRight className="w-4 h-4" /></button>
                             </div>
                          </div>
                        )}
                     </div>
                  )}

                  {selectedElement.type === 'line' && (
                     <div className="space-y-4 pt-4 border-t border-slate-100">
                        <div>
                           <label className="text-xs text-slate-500 mb-1 block">Line Color</label>
                           <input type="color" value={selectedElement.color || '#000000'} onChange={(e) => updateElement(selectedElement.id, { color: e.target.value })} className="w-full h-8 p-1 border rounded bg-slate-100 cursor-pointer" />
                        </div>
                        <div>
                           <label className="text-xs text-slate-500 mb-1 block">Thickness: {parseFloat(String(selectedElement.height)) || 2}px</label>
                           <input type="range" min="1" max="20" value={parseFloat(String(selectedElement.height)) || 2} onChange={(e) => updateElement(selectedElement.id, { height: Number(e.target.value) })} className="w-full accent-blue-600" />
                        </div>
                        <div>
                           <label className="text-xs text-slate-500 mb-1 block">Rotation: {selectedElement.rotation || 0}°</label>
                           <input type="range" min="0" max="360" value={selectedElement.rotation || 0} onChange={(e) => updateElement(selectedElement.id, { rotation: Number(e.target.value) })} className="w-full accent-blue-600" />
                        </div>
                     </div>
                  )}

                  {selectedElement.type === 'table' && (
                     <div className="space-y-4 pt-4 border-t border-slate-100">
                        <div className="flex flex-wrap gap-2 justify-between items-center">
                           <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Table Columns Manager</label>
                           <div className="flex gap-2">
                             <button 
                               onClick={() => {
                                 const cols = [...(selectedElement.columns || [])];
                                 if (cols.length === 0) return;
                                 const equalWidth = `${(100 / cols.length).toFixed(1)}%`;
                                 const updatedCols = cols.map(c => ({ ...c, width: equalWidth }));
                                 updateElement(selectedElement.id, { columns: updatedCols });
                               }}
                               className="text-[10px] text-blue-600 font-bold bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 uppercase transition-all"
                               title="Set all columns to same width"
                             >
                               Equalize Width
                             </button>
                             <button 
                               onClick={() => {
                                 const cols = [...(selectedElement.columns || [])];
                                 cols.push({ id: `col_${Date.now()}`, header: 'New Header', width: '15%', key: '' });
                                 updateElement(selectedElement.id, { columns: cols });
                               }}
                               className="text-[10px] text-white font-bold bg-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-700 uppercase transition-all shadow-sm"
                             >
                               + Add Column
                             </button>
                           </div>
                        </div>
                        <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                           {(selectedElement.columns || []).map((col, idx) => (
                              <div key={col.id} className="p-4 border border-slate-200 rounded-xl bg-white shadow-sm space-y-3 relative group ring-1 ring-slate-200/50 hover:ring-blue-300 transition-all">
                                 <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Col #{idx + 1}</span>
                                    <div className="flex gap-1">
                                       <button 
                                          disabled={idx === 0}
                                          onClick={() => {
                                             const cols = [...(selectedElement.columns || [])];
                                             [cols[idx], cols[idx-1]] = [cols[idx-1], cols[idx]];
                                             updateElement(selectedElement.id, { columns: cols });
                                          }}
                                          className="p-1 hover:bg-slate-100 rounded disabled:opacity-20 text-slate-400 hover:text-slate-600"
                                          title="Move Left"
                                       >
                                          <Undo className="w-3 h-3 rotate-90" />
                                       </button>
                                       <button 
                                          disabled={idx === (selectedElement.columns?.length || 0) - 1}
                                          onClick={() => {
                                             const cols = [...(selectedElement.columns || [])];
                                             [cols[idx], cols[idx+1]] = [cols[idx+1], cols[idx]];
                                             updateElement(selectedElement.id, { columns: cols });
                                          }}
                                          className="p-1 hover:bg-slate-100 rounded disabled:opacity-20 text-slate-400 hover:text-slate-600"
                                          title="Move Right"
                                       >
                                          <Redo className="w-3 h-3 rotate-90" />
                                       </button>
                                       <button 
                                          onClick={() => {
                                             const cols = selectedElement.columns?.filter(c => c.id !== col.id);
                                             updateElement(selectedElement.id, { columns: cols });
                                          }}
                                          className="p-1 hover:bg-rose-50 rounded text-rose-400 hover:text-rose-600 ml-1"
                                          title="Delete Column"
                                       >
                                          <Trash2 className="w-3 h-3" />
                                       </button>
                                    </div>
                                 </div>

                                 <div className="grid grid-cols-2 gap-3">
                                    <div>
                                       <label className="text-[9px] text-slate-400 uppercase font-black mb-1 block">Column Header</label>
                                       <input 
                                         value={col.header} 
                                         onChange={(e) => {
                                            const cols = [...(selectedElement.columns || [])];
                                            cols[idx].header = e.target.value;
                                            updateElement(selectedElement.id, { columns: cols });
                                         }}
                                         placeholder="Name..."
                                         className="w-full text-xs p-2 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                                       />
                                    </div>
                                    <div>
                                       <label className="text-[9px] text-slate-400 uppercase font-black mb-1 block">Width (e.g. 20% or 100px)</label>
                                       <div className="flex gap-1">
                                          <input 
                                            value={col.width} 
                                            onChange={(e) => {
                                               const cols = [...(selectedElement.columns || [])];
                                               cols[idx].width = e.target.value;
                                               updateElement(selectedElement.id, { columns: cols });
                                            }}
                                            placeholder="25%..."
                                            className="w-full text-xs p-2 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all text-center font-mono"
                                          />
                                       </div>
                                    </div>
                                 </div>
                                 <div>
                                    <label className="text-[9px] text-slate-400 uppercase font-black mb-1 block">Data Key (Link to Invoice data)</label>
                                    <select 
                                      value={col.key || ''} 
                                      onChange={(e) => {
                                         const cols = [...(selectedElement.columns || [])];
                                         cols[idx].key = e.target.value;
                                         updateElement(selectedElement.id, { columns: cols });
                                      }}
                                      className="w-full text-xs p-2 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                                    >
                                       <option value="">-- Manual/Static --</option>
                                       <option value="service">Service Name (Khmer/English)</option>
                                       <option value="prestation">Prestation/Details</option>
                                       <option value="price">Unit Price (USD)</option>
                                       <option value="quantity">Quantity (Qty)</option>
                                       <option value="unit">Unit (Box, Pcs...)</option>
                                       <option value="total">Total Price (USD)</option>
                                       <option value="riels">Total Price (Riels)</option>
                                    </select>
                                 </div>

                                 <button 
                                    onClick={() => {
                                       const cols = [...(selectedElement.columns || [])];
                                       const currentWidth = cols[idx].width;
                                       let halfWidth = '10%';
                                       
                                       // Logic to split/halve the width
                                       if (typeof currentWidth === 'string') {
                                          if (currentWidth.endsWith('%')) {
                                             const val = parseFloat(currentWidth);
                                             halfWidth = `${(val / 2).toFixed(1)}%`;
                                             cols[idx].width = halfWidth; // Halve current
                                          } else if (currentWidth.endsWith('px')) {
                                             const val = parseFloat(currentWidth);
                                             halfWidth = `${Math.round(val / 2)}px`;
                                             cols[idx].width = halfWidth; // Halve current
                                          }
                                       }
                                       
                                       cols.splice(idx + 1, 0, { id: `col_${Date.now()}`, header: 'Split Col', width: halfWidth, key: '' });
                                       updateElement(selectedElement.id, { columns: cols });
                                    }}
                                    className="w-full py-2 mt-2 border-2 border-dashed border-blue-100 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-600 rounded-xl text-[10px] font-black text-blue-400 uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                                 >
                                    <Copy className="w-3.5 h-3.5" /> Split into Two (Halve Width)
                                 </button>
                              </div>
                           ))}
                        </div>
                     </div>
                  )}
               </div>
            ) : (
               <div className="text-center text-slate-400 mt-10">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                     <span className="text-2xl">🖱️</span>
                  </div>
                  <p className="text-sm">Click any element on the A4 canvas to edit its properties, resize it, or drag it around.</p>
               </div>
            )}
         </div>
      </div>

      {/* Canvas Area (Right/Center) */}
      <div className="flex-1 overflow-auto bg-slate-200/50 flex flex-col p-8 items-center" onClick={() => setSelectedId(null)}>
         
         {/* Zoom & History Controls */}
         <div className="mb-6 flex items-center gap-3 bg-white p-2 rounded-xl shadow-sm z-10 sticky top-0" onClick={e => e.stopPropagation()}>
             <div className="flex border-r border-slate-100 pr-2 mr-1 gap-1">
               <button 
                 onClick={undo} 
                 disabled={historyIndex === 0}
                 className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 disabled:opacity-20"
                 title="Undo"
               >
                 <Undo className="w-5 h-5" />
               </button>
               <button 
                 onClick={redo} 
                 disabled={historyIndex === history.length - 1}
                 className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 disabled:opacity-20"
                 title="Redo"
               >
                 <Redo className="w-5 h-5" />
               </button>
             </div>

             <button onClick={() => setZoom(z => Math.max(0.3, z - 0.1))} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500">
                <ZoomOut className="w-5 h-5" />
             </button>
             <span className="text-sm font-bold text-slate-700 w-12 text-center select-none">{Math.round(zoom * 100)}%</span>
             <button onClick={() => setZoom(z => Math.min(2, z + 0.1))} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500">
                <ZoomIn className="w-5 h-5" />
             </button>
             <div className="w-[1px] h-6 bg-slate-200 mx-1"></div>
             <button onClick={() => setZoom(1)} className="px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 rounded-lg">
                Reset
             </button>
         </div>

         {/* Canvas Wrapper scaled dynamically */}
         <div 
             className="relative flex-shrink-0 transition-transform duration-200 ease-out" 
             style={{ 
                 transform: `scale(${zoom})`, 
                 transformOrigin: 'top center',
                 marginBottom: `${(zoom - 1) * 1123}px` // prevent huge extra scroll space at bottom when zoomed out
             }}
         >
             <div className="select-none relative shadow-xl bg-white mx-auto print-canvas-area" style={{ width: '210mm', height: '297mm', minWidth: '794px', minHeight: '1123px' }}>
                
                {/* Visual Page Margin Guides (Helpful for printing safe area) */}
                <div className="absolute inset-x-0 border-t border-dashed border-red-300 pointer-events-none z-0" style={{ top: '10mm' }}></div>
                <div className="absolute inset-x-0 border-b border-dashed border-red-300 pointer-events-none z-0" style={{ bottom: '10mm' }}></div>
                <div className="absolute inset-y-0 border-l border-dashed border-red-300 pointer-events-none z-0" style={{ left: '10mm' }}></div>
                <div className="absolute inset-y-0 border-r border-dashed border-red-300 pointer-events-none z-0" style={{ right: '10mm' }}></div>
                
                {/* Label for Margin */}
                <div className="absolute top-[2mm] left-5 text-[10px] text-red-400 font-bold tracking-widest uppercase pointer-events-none">Safe Margin (10mm)</div>

                <div className="absolute -left-10 top-0 text-slate-400 text-sm transform -rotate-90 origin-top-left pointer-events-none">A4 Height</div>
                <div className="absolute top-0 -top-8 left-1/2 text-slate-400 text-sm transform -translate-x-1/2 pointer-events-none">A4 Width (210mm)</div>

                {elements.map(el => (
                   <Rnd
                      key={el.id}
                      scale={zoom}
                      size={{ width: el.width, height: el.height }}
                      position={{ x: el.x, y: el.y }}
                      onDragStop={(e, d) => updateElement(el.id, { x: d.x, y: d.y })}
                      onResizeStop={(e, direction, ref, delta, position) => {
                         updateElement(el.id, {
                            width: parseFloat(ref.style.width) || 100,
                            height: parseFloat(ref.style.height) || 100,
                            ...position,
                         });
                      }}
                      bounds="parent"
                      onClick={(e: Event) => {
                         e.stopPropagation();
                         setSelectedId(el.id);
                      }}
                      className={`
                         ${selectedId === el.id ? 'outline-2 outline-blue-500 outline-dashed bg-blue-50/10 z-50' : 'hover:outline-1 hover:outline-blue-400 hover:outline-dashed hover:bg-blue-50/5 z-10'}
                         transition-colors cursor-move absolute
                      `}
                      enableResizing={el.isLocked ? false : { top:true, right:true, bottom:true, left:true, topRight:true, bottomRight:true, bottomLeft:true, topLeft:true }}
                      disableDragging={el.isLocked}
                   >
                      <div className="w-full h-full relative" style={{ cursor: el.isLocked ? 'default' : 'move' }}>
                         {renderContent(el)}
                         
                         {/* Resize Handles Overlay for selection visibility */}
                         {selectedId === el.id && (
                            <div className="absolute -top-3 -right-3 bg-blue-600 text-white text-[10px] px-2 py-1 rounded shadow-sm opacity-80 pointer-events-none">
                               {el.type}
                            </div>
                         )}
                      </div>
                   </Rnd>
                ))}
            </div>
         </div>
         <div className="text-center text-slate-400 mt-12 text-sm">
             Drag exactly where you want it. Changes save automatically.
         </div>
      </div>
    </div>
  );
};

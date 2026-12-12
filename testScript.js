/**
 * GOOGLE APPS SCRIPT - UNIVERSAL SYNC v3.1
 * 
 * 1. Open Google Sheets
 * 2. Extensions > Apps Script
 * 3. Paste this code (replacing everything)
 * 4. Deploy > New Deployment
 * 5. Select type: 'Web App'
 * 6. Execute as: "Me"
 * 7. Who has access: "Anyone" <--- MANDATORY! Do NOT choose "Anyone with Google Account"
 * 8. Click Deploy, Authorize access (click advanced/continue if warned), and copy the Web App URL.
 * 9. Paste the URL into AI Studio Settings > GOOGLE_SCRIPT_URL.
 */

function doGet(e) {
  return handleRequest({ action: 'getInvoices' });
}

function doPost(e) {
  try {
    var contents = JSON.parse(e.postData.contents);
    return handleRequest(contents);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ "success": false, "error": err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleRequest(contents) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var invoiceSheet = ss.getSheetByName('Invoices') || ss.insertSheet('Invoices');
  var settingsSheet = ss.getSheetByName('Settings') || ss.insertSheet('Settings');
  var objSheet = ss; // Just for referencing

  if (invoiceSheet.getLastRow() === 0) {
    invoiceSheet.appendRow(['No', 'Invoice Number', 'Date', 'Patient Name', 'Patient ID', 'Sexe', 'Age', 'Doctor', 'Extension', 'Cashier', 'Services', 'Prestation', 'Price', 'Quantity', 'Total ($)', 'Total (៛)', 'Payment Type', 'Notes', 'Sync Date']);
  }

  // Helper to ensure settlements sheet exists
  function getSettlementSheet() {
    var sheet = ss.getSheetByName('Settlements');
    if (!sheet) {
        sheet = ss.insertSheet('Settlements');
        sheet.appendRow(['ID', 'Date', 'Cashier', 'Total Invoices', 'System Amount Usd', 'Settled Amount Usd', 'Settled Amount Khr', 'Variance', 'Notes', 'Details']);
    }
    return sheet;
  }

  // --- GET INVOICES ---
  if (contents.action === 'getInvoices') {
    var data = invoiceSheet.getDataRange().getValues();
    if (data.length <= 1) return jsonResponse({ "success": true, "invoices": [] });
    var headers = data.shift();
    
    // Group rows back into invoices by Invoice Number
    var invoicesMap = {};
    data.forEach(function(row) {
      var invNum = String(row[1]); // Invoice Number is index 1
      if (!invNum || invNum === "" || invNum === "undefined") return;
      
      if (!invoicesMap[invNum]) {
        invoicesMap[invNum] = {
          invoiceNumber: invNum,
          date: row[2],
          patientName: row[3],
          patientId: row[4],
          gender: row[5],
          age: row[6],
          doctor: row[7],
          doctorExt: row[8],
          cashier: row[9],
          totalAmount: Number(row[14]) || 0, // Index 14
          totalKhr: Number(row[15]) || 0, // Index 15
          paymentType: row[16], // Index 16
          notes: row[17], // Index 17
          items: [],
          id: invNum
        };
      }
      
      // Add item if present
      var serviceName = String(row[10] || "");
      var prestationName = String(row[11] || "");
      var price = Number(row[12]) || 0;
      var qty = Number(row[13]) || 1;
      
      if (serviceName || prestationName) {
        invoicesMap[invNum].items.push({
          service: serviceName,
          prestation: prestationName,
          priceUsd: price,
          quantity: qty
        });
      }
    });
    
    var invoices = Object.keys(invoicesMap).map(function(k) { return invoicesMap[k]; });
    return jsonResponse({ "success": true, "invoices": invoices });
  }

  // --- SYNC ALL INVOICES (OVERWRITE) ---
  if (contents.action === 'sync') {
    var invoices = contents.invoices || [];
    if (invoiceSheet.getLastRow() > 1) {
      invoiceSheet.getRange(2, 1, invoiceSheet.getLastRow() - 1, invoiceSheet.getLastColumn()).clearContent();
    }
    
    if (invoices.length > 0) {
      var rows = [];
      var syncDate = new Date().toLocaleString();
      var counter = 1;
      
      invoices.forEach(function(inv) {
        var items = inv.items || [];
        var totalAmount = Number(inv.totalAmount) || 0;
        var totalKhr = Number(inv.totalKhr) || 0;
        
        if (items.length === 0) {
          rows.push([
            counter++,
            inv.invoiceNumber || "",
            inv.date || "",
            inv.patientName || "",
            inv.patientId || "",
            inv.gender || "",
            inv.age || "",
            inv.doctor || "",
            inv.doctorExt || "",
            inv.cashier || "",
            "", // Services
            "", // Prestation
            0,  // Price
            1,  // Quantity
            totalAmount,
            totalKhr,
            inv.paymentType || "",
            inv.notes || "",
            syncDate
          ]);
        } else {
          items.forEach(function(item) {
            rows.push([
              counter++,
              inv.invoiceNumber || "",
              inv.date || "",
              inv.patientName || "",
              inv.patientId || "",
              inv.gender || "",
              inv.age || "",
              inv.doctor || "",
              inv.doctorExt || "",
              inv.cashier || "",
              item.service || "",
              item.prestation || "",
              Number(item.priceUsd) || 0,
              Number(item.quantity) || 1,
              totalAmount,
              totalKhr,
              inv.paymentType || "",
              inv.notes || "",
              syncDate
            ]);
          });
        }
      });
      
      if (rows.length > 0) {
        invoiceSheet.getRange(2, 1, rows.length, 19).setValues(rows);
      }
    }
    return jsonResponse({ "success": true, "count": invoices.length });
  }

  // --- DELETE SINGLE INVOICE ---
  if (contents.action === 'delete' && contents.invoiceNumber) {
    var values = invoiceSheet.getDataRange().getValues();
    var deleted = false;
    for (var i = values.length - 1; i >= 1; i--) {
      if (String(values[i][1]) === String(contents.invoiceNumber)) { // Invoice Number is index 1
        invoiceSheet.deleteRow(i + 1);
        deleted = true;
      }
    }
    return jsonResponse({ "success": deleted, "message": deleted ? "Deleted" : "Not found" });
  }

  // --- SETTINGS: SAVE ---
  if (contents.action === 'saveSettings' && contents.settings) {
    settingsSheet.clear();
    settingsSheet.appendRow(['key', 'value']);
    settingsSheet.appendRow(['full_config', JSON.stringify(contents.settings)]);
    return jsonResponse({ "success": true });
  }

  // --- SETTINGS: GET ---
  if (contents.action === 'getSettings') {
    var values = settingsSheet.getDataRange().getValues();
    var config = null;
    for (var i = 0; i < values.length; i++) {
       if (values[i][0] === 'full_config') {
         try { config = JSON.parse(values[i][1]); } catch(e) {}
         break;
       }
    }
    return jsonResponse({ "success": true, "settings": config });
  }

  // --- GET SETTLEMENTS ---
  if (contents.action === 'getSettlements') {
    var sSheet = getSettlementSheet();
    var data = sSheet.getDataRange().getValues();
    if (data.length <= 1) return jsonResponse({ "success": true, "settlements": [] });
    var headers = data.shift();
    
    var settlements = data.map(function(row) {
      return {
        id: row[0],
        timestamp: row[1],
        cashier: row[2],
        totalInvoices: row[3],
        totalAmountUsd: row[4],
        settledAmountUsd: row[5],
        settledAmountKhr: row[6],
        variance: row[7],
        notes: row[8],
        details: row[9]
      };
    });
    return jsonResponse({ "success": true, "settlements": settlements });
  }

  // --- ADD SINGLE SETTLEMENT ---
  if (contents.action === 'addSettlement') {
    var sSheet = getSettlementSheet();
    var s = contents.data;
    if (s) {
      sSheet.appendRow([
        s.id || "",
        s.formattedDate || s.timestamp || "",
        s.cashier || "",
        s.totalInvoices || 0,
        s.totalAmountUsd || 0,
        s.settledAmountUsd || 0,
        s.settledAmountKhr || 0,
        s.variance || 0,
        s.notes || "",
        s.details || ""
      ]);
    }
    return jsonResponse({ "success": true });
  }

  // --- SAVE ALL SETTLEMENTS (OVERWRITE) ---
  if (contents.action === 'saveSettlements') {
    var sSheet = getSettlementSheet();
    var settlements = contents.settlements || [];
    if (sSheet.getLastRow() > 1) {
      sSheet.getRange(2, 1, sSheet.getLastRow() - 1, sSheet.getLastColumn()).clearContent();
    }
    
    if (settlements.length > 0) {
      var rows = settlements.map(function(s) {
        return [
          s.id || "",
          s.formattedDate || s.timestamp || "",
          s.cashier || "",
          s.totalInvoices || 0,
          s.totalAmountUsd || 0,
          s.settledAmountUsd || 0,
          s.settledAmountKhr || 0,
          s.variance || 0,
          s.notes || "",
          typeof s.details === 'object' ? JSON.stringify(s.details) : (s.details || "")
        ];
      });
      sSheet.getRange(2, 1, rows.length, 10).setValues(rows);
    }
    return jsonResponse({ "success": true, "count": settlements.length });
  }

  return jsonResponse({ "success": false, "message": "Unknown action: " + contents.action });
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

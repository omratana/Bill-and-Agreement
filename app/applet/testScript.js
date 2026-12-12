function ContentServiceClass() {
  this.createTextOutput = function(t){return this;};
  this.setMimeType = function(m){return this;};
  this.MimeType = {JSON: "JSON"};
}
var ContentService = new ContentServiceClass();

function SpreadsheetAppClass() {
  this.getActiveSpreadsheet = function() {
    return {
      getActiveSheet: function() {
        return {
          getDataRange: function() {
            return {
              getValues: function() {
                return [["invoiceNumber", "Name"], ["INV-001", "Test"]];
              }
            }
          },
          getLastRow: function() { return 1; },
          appendRow: function() {},
          deleteRow: function() {},
          getRange: function() {
            return { setValues: function(){} };
          }
        }
      }
    }
  }
}
var SpreadsheetApp = new SpreadsheetAppClass();

var e = {
  postData: {
    contents: JSON.stringify({
      invoices: [{
        invoiceNumber: "INV-002",
        date: "2023-01-01",
        patientName: "John",
        items: [{service: "A", prestation: "B", priceUsd: 10, quantity: 1}]
      }]
    })
  }
};

function doPost(e) {
  try {
    var contents = JSON.parse(e.postData.contents);
    
    // === NEW DELETION LOGIC ===
    // Use "contents" instead of "data" to fix the bug!
    if (contents.action === 'delete' && contents.invoiceNumber) {
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
      var values = sheet.getDataRange().getValues();
      if (values.length > 0) {
        var headers = values[0];
        
        // Auto-detect the Invoice column regardless of exactly how you named the header
        var invoiceColIndex = -1;
        for (var col = 0; col < headers.length; col++) {
          var headerStr = String(headers[col]).toLowerCase().replace(/[^a-z0-9]/g, '');
          if (headerStr.indexOf('invoice') > -1 || headerStr === 'id' || headerStr.indexOf('inv') > -1) {
            invoiceColIndex = col;
            break; // Found the column!
          }
        }
        
        if (invoiceColIndex > -1) {
          // We search backward so deleting a row doesn't break the loop
          for (var i = values.length - 1; i >= 1; i--) {
            // If the cell text contains the invoice number, erase the whole row
            if (String(values[i][invoiceColIndex]).indexOf(contents.invoiceNumber) > -1) {
              sheet.deleteRow(i + 1); // Permanently delete
              return ContentService.createTextOutput(JSON.stringify({
                "success": true, 
                "message": "Row permanently deleted"
              })).setMimeType(ContentService.MimeType.JSON);
            }
          }
        }
      }
    }
    // === END NEW DELETION LOGIC ===

    // === NORMAL SAVE/SYNC LOGIC ===
    var invoices = contents.invoices;
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Invoice Number", "Date", "Patient Name", "Patient ID", 
        "Sexe", "Age", "Doctor", "Extension", "Service", "Prestation", 
        "Cashier", "Payment Type", "Total USD"
      ]);
    }
    
    var existingData = sheet.getDataRange().getValues();
    var existingIds = existingData.map(function(row) { return row[0].toString(); });

    if (invoices && invoices.length > 0) {
      invoices.forEach(function(inv) {
        var total = 0;
        var serviceName = "";
        var prestationName = "";

        if (inv.items && inv.items.length > 0) {
          serviceName = inv.items[0].service;
          prestationName = inv.items[0].prestation;
          if (inv.items.length > 1) {
            prestationName += " (+" + (inv.items.length - 1) + " more)";
          }
          
          total = inv.items.reduce(function(sum, item) { 
            return sum + (item.priceUsd * item.quantity); 
          }, 0);
        } else {
          total = inv.totalAmount || 0;
        }

        var rowData = [
          inv.invoiceNumber,
          inv.date,
          inv.patientName,
          inv.patientId,
          inv.gender,
          inv.age,
          inv.doctor || "",
          inv.doctorExt || "",
          serviceName,
          prestationName,
          inv.cashier,
          inv.paymentType,
          total
        ];

        var rowIndex = existingIds.indexOf(inv.invoiceNumber.toString());
        if (rowIndex > -1) {
          sheet.getRange(rowIndex + 1, 1, 1, rowData.length).setValues([rowData]);
        } else {
          sheet.appendRow(rowData);
        }
      });
    }

    return ContentService.createTextOutput(JSON.stringify({ "result": "success" }))
      .setMimeType(ContentService.MimeType.JSON);
      
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ "result": "error", "error": err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

console.log('Result:', JSON.stringify(doPost(e)));

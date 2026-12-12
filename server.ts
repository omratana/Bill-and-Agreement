import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';
import axios from 'axios';
import https from 'https';
import events from 'events';
import { google } from 'googleapis';
import cron from 'node-cron';
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';

// In case of many concurrent connections, raise the global max listeners.
events.defaultMaxListeners = 200;

dotenv.config();

// Configure a custom HTTPS agent with keepAlive and higher maxSockets
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 200,
});
axios.defaults.httpsAgent = httpsAgent;

// ESM/CJS compatibility for __dirname
const currentDir = typeof __dirname !== 'undefined' 
  ? __dirname 
  : path.dirname(fileURLToPath(import.meta.url));

// Data files should be relative to the project root (process.cwd()) 
// to ensure they work correctly when the server is bundled into dist/
const rootDir = process.cwd();
const settingsFile = path.join(rootDir, 'settings.json');
const invoicesFile = path.join(rootDir, 'invoices.json');
const settlementsFile = path.join(rootDir, 'settlements.json');
const tokensFile = path.join(rootDir, 'backup-tokens.json');

const SERVER_TOKEN_DOC_ID = 'e8b3a1a5-814e-4f59-83bc-2d1f4b0e9e99';
let db: any = null;
try {
  const firebaseConfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-applet-config.json'), 'utf-8'));
  const firebaseApp = initializeApp(firebaseConfig);
  db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
} catch (e) {
  console.warn('Could not initialize Firebase for server tokens:', e);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));
  
  // API Request Logger
  app.use('/api', (req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
  
  // Create API Router
  const apiRouter = express.Router();

  // Helpers to get current script URLs
  const getScriptUrls = () => {
    let googleScriptUrl = process.env.GOOGLE_SCRIPT_URL;
    let settlementScriptUrl = process.env.SETTLEMENT_SCRIPT_URL;

    if (fs.existsSync(settingsFile)) {
      try {
        const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
        if (settings.googleScriptUrl) googleScriptUrl = settings.googleScriptUrl;
        if (settings.settlementScriptUrl) settlementScriptUrl = settings.settlementScriptUrl;
      } catch (e) {}
    }
    return { 
      googleScriptUrl, 
      settlementScriptUrl: settlementScriptUrl || googleScriptUrl 
    };
  };

  const getScriptUrl = () => getScriptUrls().googleScriptUrl;
  const getSettlementScriptUrl = () => getScriptUrls().settlementScriptUrl;

  // --- Google Drive Backup Logic ---
  const getOAuth2Client = (req?: express.Request) => {
    // Priority 1: Explicitly provided environment variable (Required if doing exact match in Google Cloud)
    if (process.env.GOOGLE_REDIRECT_URI) {
      return new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_REDIRECT_URI
      );
    }

    let redirectUri = process.env.APP_URL ? `${process.env.APP_URL}/api/backup/callback` : undefined;
    
    // Priority 2: Dynamically get the current domain (handles both Dev URL and Shared URL)
    if (req) {
      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      let host = req.headers['x-forwarded-host'] || req.get('host');
      if (host) {
        host = host.toString().split(',')[0].trim(); // Handle comma-separated list
        redirectUri = `${protocol}://${host}/api/backup/callback`;
      }
    }

    // Priority 3: Default fallback
    if (!redirectUri) {
      redirectUri = 'http://localhost:3000/api/backup/callback';
    }

    return new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      redirectUri
    );
  };

  const saveTokens = async (tokens: any) => {
    fs.writeFileSync(tokensFile, JSON.stringify(tokens));
    try {
      let settings: any = {};
      if (fs.existsSync(settingsFile)) {
        settings = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
      }
      settings.backupTokens = tokens;
      fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
    } catch(e) {}
    
    // Save to Firestore securely
    if (db) {
      try {
        await setDoc(doc(db, 'server_tokens', SERVER_TOKEN_DOC_ID), { backupTokens: tokens });
        console.log('[Auth] Tokens saved to Firestore securely.');
      } catch (e: any) {
        console.error('[Auth] Failed to save tokens to Firestore:', e.message);
      }
    }
  };

  const loadTokensAsync = async (oauth2Client: any) => {
    let tokens = null;
    
    // 1. Try loading from Firestore first
    if (db) {
      try {
        const snap = await getDoc(doc(db, 'server_tokens', SERVER_TOKEN_DOC_ID));
        if (snap.exists()) {
          const data = snap.data();
          if (data && data.backupTokens) {
            tokens = data.backupTokens;
          }
        }
      } catch (e: any) {
        console.error('[Auth] Failed to load tokens from Firestore:', e.message);
      }
    }

    // 2. Fallback to settings file
    if (!tokens && fs.existsSync(settingsFile)) {
       try {
         const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
         if (settings.backupTokens) {
           tokens = settings.backupTokens;
         }
       } catch (e) {}
    }

    // 3. Fallback to tokensFile
    if (!tokens && fs.existsSync(tokensFile)) {
      try {
        tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf-8'));
      } catch (e) {}
    }

    if (tokens) {
       oauth2Client.setCredentials(tokens);
       return tokens;
    }
    return null;
  };

  const performBackupToDrive = async () => {
    console.log('[Backup] Starting automatic backup to Google Drive...');
    const oauth2Client = getOAuth2Client();
    const tokens = await loadTokensAsync(oauth2Client);
    if (!tokens) {
      console.warn('[Backup] No tokens found. Backup skipped.');
      return { skipped: true, reason: 'No tokens found' };
    }

    try {
      const drive = google.drive({ version: 'v3', auth: oauth2Client });
      
      // Create a folder for backups if it doesn't exist
      let folderId = '';
      const folderRes = await drive.files.list({
        q: "name = 'AppBackups' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
        fields: 'files(id)',
      });

      if (folderRes.data.files && folderRes.data.files.length > 0) {
        folderId = folderRes.data.files[0].id!;
      } else {
        const folderMetadata = {
          name: 'AppBackups',
          mimeType: 'application/vnd.google-apps.folder',
        };
        const folder = await drive.files.create({
          requestBody: folderMetadata,
          fields: 'id',
        });
        folderId = folder.data.id!;
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupData = {
        invoices: fs.existsSync(invoicesFile) ? JSON.parse(fs.readFileSync(invoicesFile, 'utf-8')) : [],
        settlements: fs.existsSync(settlementsFile) ? JSON.parse(fs.readFileSync(settlementsFile, 'utf-8')) : [],
        settings: fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf-8')) : {},
        backupAt: new Date().toISOString()
      };

      const fileMetadata = {
        name: `backup_${timestamp}.json`,
        parents: [folderId],
      };
      const media = {
        mimeType: 'application/json',
        body: JSON.stringify(backupData, null, 2),
      };

      const file = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: 'id',
      });

      console.log('[Backup] Backup successfully uploaded to Drive. File ID:', file.data.id);
      return { success: true, fileId: file.data.id };
    } catch (e: any) {
      console.error('[Backup] Failed to perform backup:', e.message);
      if (e.message === 'invalid_grant' || (e.response && e.response.status === 401)) {
        await saveTokens(null); // Clear the invalid tokens
        throw new Error('invalid_grant: Credentials expired. Please reconnect your Google Drive account.');
      }
      throw e;
    }
  };

  // Schedule: 6 times a day (Every 4 hours)
  cron.schedule('0 */4 * * *', () => {
    performBackupToDrive();
  });

  // Backup Endpoints
  apiRouter.get('/backup/auth-url', (req, res) => {
    const oauth2Client = getOAuth2Client(req as any);
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/drive.file'],
      prompt: 'consent'
    });
    res.json({ url });
  });

  apiRouter.get('/backup/callback', async (req, res) => {
    const { code } = req.query;
    try {
      const oauth2Client = getOAuth2Client(req as any);
      const { tokens } = await oauth2Client.getToken(code as string);
      oauth2Client.setCredentials(tokens);
      await saveTokens(tokens);
      res.send('<html><body><h1>Connection Successful!</h1><p>You can close this window now.</p><script>window.close()</script></body></html>');
    } catch (e: any) {
      res.status(500).send(`Auth failed: ${e.message}`);
    }
  });

  apiRouter.get('/backup/status', async (req, res) => {
    const oauth2Client = getOAuth2Client(req as any);
    const tokens = await loadTokensAsync(oauth2Client);
    res.json({ connected: !!tokens });
  });

  apiRouter.post('/backup/now', async (req, res) => {
    try {
      const result = await performBackupToDrive();
      res.json({ success: true, result });
    } catch (e: any) {
      console.error(e);
      res.json({ success: false, error: e.message, stack: e.stack });
    }
  });

  // --- Settings and Status Management ---
  const normalizeSettlement = (s: any) => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;

    // Fast path: already clean object containing what we need
    if (s.id && s.totalAmountUsd !== undefined && s.invoiceIds !== undefined) return s;

    let invoiceIds: string[] = [];
    if (Array.isArray(s.invoiceIds)) {
       invoiceIds = s.invoiceIds;
    } else if (typeof s.invoiceIds === 'string') {
       invoiceIds = s.invoiceIds.split(',');
    } else if (s.details) {
       try {
           const parsedDetails = typeof s.details === 'string' ? JSON.parse(s.details) : s.details;
           if (Array.isArray(parsedDetails)) {
               // Extract invoice ids from details if available (we might have used invoiceNumber here depending on earlier implementation, but let's try to grab whatever looks like ID)
               invoiceIds = parsedDetails.map(d => d.id || d.invoiceNumber).filter(Boolean);
           }
       } catch(e) {}
    }

    // Helper to find value by case-insensitive key or common variations
    const getVal = (possibleKeys: string[]) => {
      const entry = Object.entries(s).find(([k]) => 
        possibleKeys.some(pk => k.toLowerCase().replace(/[^a-z0-9]/g, '').includes(pk.toLowerCase().replace(/[^a-z0-9]/g, '')))
      );
      return entry ? entry[1] : undefined;
    };

    // Otherwise try to map from common Sheet headers
    const rawId = getVal(["ID", "id"]);
    const rawTimestamp = getVal(["Date", "timestamp"]);
    const rawTotalAmount = getVal(["System Amount", "totalAmountUsd", "SystemAmount"]);

    // If it's a completely empty row from sheets, drop it
    if (!rawId && !rawTimestamp && !rawTotalAmount && !s.totalAmountUsd && !s.id) {
      return null;
    }

    const totalAmount = rawTotalAmount || 0;
    const settledAmount = getVal(["Settled Amount", "settledAmountUsd", "SettledAmount"]) || 0;
    const totalInv = getVal(["Total Invoices", "totalInvoices", "TotalInvoices"]) || 0;
    const timestamp = rawTimestamp || new Date().toISOString();
    
    return {
      ...s,
      id: String(rawId || s.id || `gs_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`),
      timestamp: typeof timestamp === 'string' && timestamp.includes('/') ? new Date(timestamp.split(' ')[0].split('/').reverse().join('-') + ' ' + (timestamp.split(' ')[1] || '')).toISOString() : timestamp,
      totalInvoices: Number(totalInv),
      totalAmountUsd: Number(String(totalAmount).replace(/[^0-9.-]+/g, "")),
      settledAmountUsd: Number(String(settledAmount).replace(/[^0-9.-]+/g, "")),
      settledAmountKhr: Number(getVal(["Settled Amount (KHR)", "settledAmountKhr"]) || 0),
      cashier: String(getVal(["Cashier", "cashier"]) || ""),
      notes: String(getVal(["Notes", "notes"]) || ""),
      invoiceIds: invoiceIds,
      details: s.details || "",
    };
  };

  const normalizeInvoice = (inv: any) => {
    if (!inv || typeof inv !== 'object' || Array.isArray(inv)) return null;

    // Helper to find value by case-insensitive key or common variations
    const getVal = (possibleKeys: string[]) => {
      const entry = Object.entries(inv).find(([k]) => 
        possibleKeys.some(pk => {
          const normalizedK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
          const normalizedPk = pk.toLowerCase().replace(/[^a-z0-9]/g, '');
          return normalizedK === normalizedPk || normalizedK.includes(normalizedPk);
        })
      );
      return entry ? entry[1] : undefined;
    };

    // If it has id and invoiceNumber, it's likely already normalized or correct
    if (inv.id && inv.invoiceNumber && inv.date) return inv;

    return {
      ...inv,
      id: String(getVal(["ID", "id"]) || inv.id || `inv_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`),
      invoiceNumber: String(getVal(["Invoice Number", "invoiceNumber", "InvoiceNumber"]) || inv.invoiceNumber || ""),
      date: String(getVal(["Date", "date"]) || inv.date || ""),
      patientName: String(getVal(["Patient Name", "patientName", "PatientName"]) || inv.patientName || ""),
      patientId: String(getVal(["Patient ID", "patientId", "PatientId"]) || inv.patientId || ""),
      patientGender: String(getVal(["Gender", "Sex", "patientGender"]) || inv.patientGender || ""),
      patientAge: String(getVal(["Age", "patientAge"]) || inv.patientAge || ""),
      totalAmount: Number(String(getVal(["Total Amount", "totalAmount", "TotalAmount"]) || inv.totalAmount || 0).replace(/[^0-9.-]+/g, "")),
      paymentType: String(getVal(["Payment Type", "paymentType", "PaymentType"]) || inv.paymentType || ""),
      cashier: String(getVal(["Cashier", "cashier"]) || inv.cashier || ""),
      settledAt: getVal(["Settled At", "settledAt", "SettledAt"]) || inv.settledAt || null,
      settlementId: getVal(["Settlement ID", "settlementId", "SettlementId"]) || inv.settlementId || null,
      settledBy: getVal(["Settled By", "settledBy", "SettledBy"]) || inv.settledBy || null
    };
  };

  const convert2DToObjects = (rows: any[][]) => {
    if (!Array.isArray(rows) || rows.length < 2) return [];
    const headers = rows[0].map(h => String(h).trim());
    return rows.slice(1).map(row => {
      const obj: any = {};
      headers.forEach((h, i) => {
        obj[h] = row[i];
      });
      return obj;
    });
  };

  // Settlements Fetch
  // Patients List (Unique patients from invoices)
  apiRouter.get('/patients', async (req, res) => {
    try {
      const forceFetch = req.query.force === 'true';
      let invoices = [];
      
      const fileExists = fs.existsSync(invoicesFile);
      if (fileExists && !forceFetch) {
        try {
          invoices = JSON.parse(fs.readFileSync(invoicesFile, 'utf-8'));
        } catch (e) {}
      }

      // If we want fresh data or have none, try fetching from Sheets
      const scriptUrl = getScriptUrl();
      if (scriptUrl && scriptUrl.startsWith('http') && (invoices.length === 0 || forceFetch)) {
        try {
          console.log('[Sync] Fetching fresh invoices from Sheets for patients list...');
          const response = await axios.get(scriptUrl, { timeout: 45000 });
          let gsInvoices = response.data?.invoices || (Array.isArray(response.data) ? response.data : []);
          
          if (Array.isArray(gsInvoices) && gsInvoices.length > 0) {
            // Detection: If first element is an array, it's a 2D array
            if (Array.isArray(gsInvoices[0])) {
              gsInvoices = convert2DToObjects(gsInvoices);
            }
            invoices = gsInvoices.map(normalizeInvoice).filter(Boolean);
            fs.writeFileSync(invoicesFile, JSON.stringify(invoices, null, 2));
          }
        } catch (e: any) {
          console.warn('[Sync] Failed to fetch invoices from Sheets for patient list:', e.message);
        }
      }

      if (!Array.isArray(invoices)) return res.json([]);

      // Extract unique patients by ID or Name
      const patientMap = new Map();
      
      // Sort by date descending so we get the most recent data (age might change)
      const sortedInvoices = [...invoices].sort((a, b) => 
        new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
      );

      sortedInvoices.forEach(inv => {
        const patientId = String(inv.patientId || '').trim();
        const patientName = String(inv.patientName || '').trim();
        
        // Use a composite key or just ID if available
        const key = patientId || patientName;
        if (key && !patientMap.has(key.toLowerCase())) {
          patientMap.set(key.toLowerCase(), {
            patientId: inv.patientId,
            patientName: inv.patientName,
            patientGender: inv.patientGender || inv.gender || inv.sex || '',
            patientAge: inv.patientAge || inv.age || '',
            lastVisit: inv.date
          });
        }
      });

      res.json(Array.from(patientMap.values()));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // External Hospital Network Patient Lookup Config & Proxy
  const hospitalConfigFile = path.join(rootDir, 'hospital-config.json');

  const readHospitalConfig = () => {
    let saved: any = {};
    if (fs.existsSync(hospitalConfigFile)) {
      try {
        saved = JSON.parse(fs.readFileSync(hospitalConfigFile, 'utf-8'));
      } catch (e) {}
    }
    return {
      apiUrl: saved.apiUrl || process.env.VISIT_READER_URL || process.env.HOSPITAL_API_URL || '',
      method: saved.method || 'GET',
      authHeader: saved.authHeader || (process.env.HOSPITAL_API_KEY ? `Bearer ${process.env.HOSPITAL_API_KEY}` : ''),
      useProxy: saved.useProxy !== undefined ? Boolean(saved.useProxy) : true,
    };
  };

  apiRouter.get('/hospital/config', (req, res) => {
    const cfg = readHospitalConfig();
    res.json({
      apiUrl: cfg.apiUrl,
      method: cfg.method,
      hasAuthHeader: Boolean(cfg.authHeader),
      useProxy: cfg.useProxy,
    });
  });

  apiRouter.post('/hospital/config', (req, res) => {
    try {
      const current = readHospitalConfig();
      const next = {
        apiUrl: typeof req.body?.apiUrl === 'string' ? req.body.apiUrl.trim() : current.apiUrl,
        method: req.body?.method === 'POST' ? 'POST' : 'GET',
        authHeader: typeof req.body?.authHeader === 'string' ? req.body.authHeader.trim() : current.authHeader,
        useProxy: req.body?.useProxy !== undefined ? Boolean(req.body.useProxy) : current.useProxy,
      };
      fs.writeFileSync(hospitalConfigFile, JSON.stringify(next, null, 2));
      res.json({ ok: true, apiUrl: next.apiUrl, method: next.method, useProxy: next.useProxy });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // --- Hospital patient lookup (via Visit Reader, same service the agreement app uses) ---
  apiRouter.get('/hospital/patient/:no', async (req, res) => {
    const no = String(req.params.no || '').trim();
    if (!/^[A-Za-z0-9._\/\-]{1,30}$/.test(no)) {
      return res.status(422).json({ ok: false, error: 'Invalid patient card number' });
    }
    const stored = readHospitalConfig();
    const rawBase = (process.env.VISIT_READER_URL || stored.apiUrl || 'http://127.0.0.1:8000').trim();
    const base = rawBase
      .replace(/\/api\/patient\/\{card_?no\}.*$/i, '')
      .replace(/\/+$/, '');
    const user = process.env.VISIT_READER_USER || 'admin';
    const pass = process.env.VISIT_READER_PASS || '';
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (pass) {
        headers.Authorization = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
      } else if (stored.authHeader) {
        headers.Authorization = stored.authHeader;
      }
      const targetUrl = rawBase.includes('{cardNo}') || rawBase.includes('{card_no}')
        ? rawBase.replace(/\{cardNo\}|\{card_no\}/g, encodeURIComponent(no))
        : `${base}/api/patient/${encodeURIComponent(no)}`;
      const upstream = await axios.get(targetUrl, {
        headers,
        timeout: 45000,
        validateStatus: () => true,
      });
      if (upstream.status >= 400) {
        return res.status(502).json({
          ok: false,
          error:
            upstream.status === 401
              ? 'Visit Reader needs a password (set VISIT_READER_PASS in .env)'
              : upstream.data?.detail || upstream.data?.error || `Visit Reader HTTP ${upstream.status}`,
        });
      }
      return res.json(upstream.data);
    } catch {
      return res.status(503).json({
        ok: false,
        error: 'Cannot reach Visit Reader. Start it first.',
      });
    }
  });

  apiRouter.post('/hospital/lookup', async (req, res) => {
    try {
      const cardNo = String(req.body?.cardNo || '').trim();
      if (!cardNo) {
        return res.status(400).json({ ok: false, error: 'Card number is required.' });
      }

      const stored = readHospitalConfig();
      const targetBaseUrl = String(
        req.body?.apiUrl || stored.apiUrl || process.env.VISIT_READER_URL || ''
      ).trim();
      const method = (req.body?.method || stored.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
      let authHeader = String(req.body?.authHeader || stored.authHeader || '').trim();
      if (!authHeader && process.env.VISIT_READER_PASS) {
        const vrUser = process.env.VISIT_READER_USER || 'admin';
        authHeader = 'Basic ' + Buffer.from(`${vrUser}:${process.env.VISIT_READER_PASS}`).toString('base64');
      }

      if (!targetBaseUrl) {
        return res.status(200).json({ ok: false, notConfigured: true, error: 'Hospital API URL is not configured.' });
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetBaseUrl.replace(/\{cardNo\}|\{card_no\}/g, encodeURIComponent(cardNo)));
      } catch {
        return res.status(400).json({ ok: false, error: 'Invalid Hospital API URL.' });
      }
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        return res.status(400).json({ ok: false, error: 'Hospital API URL must use http or https.' });
      }

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (authHeader) {
        headers['Authorization'] = authHeader;
      }

      let response;
      if (method === 'POST') {
        response = await axios.post(
          targetBaseUrl,
          { cardNo, card_no: cardNo, patientId: cardNo, patient_no: cardNo },
          { headers: { ...headers, 'Content-Type': 'application/json' }, timeout: 45000, validateStatus: () => true }
        );
      } else {
        let finalUrl = targetBaseUrl;
        if (finalUrl.includes('{cardNo}')) {
          finalUrl = finalUrl.replace(/\{cardNo\}/g, encodeURIComponent(cardNo));
        } else if (finalUrl.includes('{card_no}')) {
          finalUrl = finalUrl.replace(/\{card_no\}/g, encodeURIComponent(cardNo));
        } else if (/^https?:\/\/[^/]+$/i.test(finalUrl.replace(/\/+$/, ''))) {
          finalUrl = `${finalUrl.replace(/\/+$/, '')}/api/patient/${encodeURIComponent(cardNo)}`;
        } else {
          const sep = finalUrl.includes('?') ? '&' : '?';
          finalUrl = `${finalUrl}${sep}cardNo=${encodeURIComponent(cardNo)}`;
        }
        response = await axios.get(finalUrl, { headers, timeout: 45000, validateStatus: () => true });
      }

      if (response.status >= 400) {
        return res.status(502).json({
          ok: false,
          error:
            response.status === 401
              ? 'Hospital API unauthorized (check credentials / VISIT_READER_PASS).'
              : response.data?.detail || response.data?.error || response.data?.message || `Hospital API HTTP ${response.status}`,
        });
      }

      const payload = response.data;
      if (payload && typeof payload === 'object' && 'ok' in payload) {
        return res.json(payload);
      }
      return res.json({ ok: true, patient: payload });
    } catch (e: any) {
      return res.status(503).json({
        ok: false,
        error: e.message || 'Cannot reach Hospital API / Visit Reader.',
      });
    }
  });

  apiRouter.get('/settlements', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    try {
      let settlements = [];
      const fileExists = fs.existsSync(settlementsFile);
      if (fileExists) {
        const data = fs.readFileSync(settlementsFile, 'utf-8');
        settlements = JSON.parse(data);
      }
      
      const scriptUrl = getSettlementScriptUrl();
      // If local file is missing/empty and we have a script URL, try fetching from GS
      if (scriptUrl && scriptUrl.startsWith("http") && (!fileExists || settlements.length === 0)) {
        try {
          console.log('[Sync] No local settlements found. Attempting fetch from Sheets...');
          const response = await axios.post(scriptUrl, { action: 'getSettlements' }, { timeout: 30000 });
          
          let rawData = response.data?.settlements || response.data?.data || response.data;
          let gsSettlements = Array.isArray(rawData) ? rawData : [];

          // Detection: If first element is an array, it's a 2D array
          if (gsSettlements.length > 0 && Array.isArray(gsSettlements[0])) {
            gsSettlements = convert2DToObjects(gsSettlements);
          }

          if (gsSettlements.length > 0) {
            settlements = gsSettlements.map(normalizeSettlement).filter(Boolean);
            fs.writeFileSync(settlementsFile, JSON.stringify(settlements, null, 2));
          }
        } catch (e: any) {
          console.warn('[Sync] Initial settlement fetch failed:', e.message);
        }
      }
      
      res.json({ settlements });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch settlements' });
    }
  });

  // Force Fetch Settlements from Google Sheets
  apiRouter.get('/sheets/force-fetch-settlements', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const scriptUrl = getSettlementScriptUrl();
    if (!scriptUrl) return res.status(400).json({ error: 'SETTLEMENT_SCRIPT_URL missing' });
    try {
      console.log('[Sync] Force fetching settlements from Google Sheets...');
      const response = await axios.post(scriptUrl, { action: 'getSettlements' }, { timeout: 30000 });
      
      // Better extraction: handle nested data, settlements key, or direct array
      let rawData = response.data?.settlements || response.data?.data || response.data;
      let gsSettlements = Array.isArray(rawData) ? rawData : [];

      // Detection: If first element is an array, it's a 2D array
      if (gsSettlements && gsSettlements.length > 0 && Array.isArray(gsSettlements[0])) {
        console.log('[Sync] Detected 2D array from Sheets, converting to objects...');
        gsSettlements = convert2DToObjects(gsSettlements);
      }

      if (Array.isArray(gsSettlements)) {
        // Normalize keys - mapping Google Sheet headers to Settlement type fields
        const normalized = gsSettlements.map(normalizeSettlement).filter(Boolean);

        fs.writeFileSync(settlementsFile, JSON.stringify(normalized, null, 2));
        console.log(`[Sync] Settlement force fetch success. Count: ${normalized.length}`);
        return res.json({ success: true, count: normalized.length });
      } else {
        console.warn('[Sync] Settlement fetch returned unexpected format:', JSON.stringify(response.data).substring(0, 500));
        return res.json({ success: true, count: 0, warning: 'No settlements found or invalid format' });
      }
    } catch (e: any) {
      console.error('[Sync] Settlement force fetch error:', e.message);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Settlements Save
  apiRouter.post('/settlements', async (req, res) => {
    try {
      const settlements = req.body.settlements;
      if (!Array.isArray(settlements)) {
        return res.status(400).json({ error: "Invalid data" });
      }

      let isNewAddition = false;
      let newSettlement = null;

      if (fs.existsSync(settlementsFile)) {
        try {
          const oldData = JSON.parse(fs.readFileSync(settlementsFile, 'utf-8'));
          if (Array.isArray(oldData)) {
            // Check if it's likely a single additions (length increased by 1 and last element is likely the new one)
            if (settlements.length === oldData.length + 1) {
              const lastInNew = settlements[settlements.length - 1];
              const existsInOld = oldData.some((s: any) => s.id === lastInNew.id);
              if (!existsInOld) {
                isNewAddition = true;
                newSettlement = lastInNew;
              }
            }
          }
        } catch (e) {}
      } else if (settlements.length === 1) {
        isNewAddition = true;
        newSettlement = settlements[0];
      }

      const formatSheetDate = (ts: string) => {
        if (!ts) return '';
        try {
          const d = new Date(ts);
          if (isNaN(d.getTime())) return ts;
          const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Phnom_Penh',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false
          }).formatToParts(d);
          const p: any = {};
          parts.forEach(part => p[part.type] = part.value);
          return `'${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
        } catch(e) {
          return ts;
        }
      };

      const formatInvoiceDate = (ts: string) => {
        if (!ts) return '';
        try {
          let d: Date;
          if (typeof ts === 'string' && ts.includes('/')) {
            const parts = ts.split('/');
            // Check if it's dd/MM/yyyy
            if (parts.length === 3 && parts[2].length === 4) {
              d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
            } else if (parts.length === 3 && parts[0].length === 4) { // yyyy/MM/dd
              d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            } else {
              d = new Date(ts);
            }
          } else {
            d = new Date(ts);
          }
          if (isNaN(d.getTime())) return ts;
          const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Phnom_Penh',
            year: 'numeric', month: '2-digit', day: '2-digit'
          }).formatToParts(d);
          const p: any = {};
          parts.forEach(part => p[part.type] = part.value);
          // Return dd/MM/yyyy
          return `${p.day}/${p.month}/${p.year}`;
        } catch(e) {
          return ts;
        }
      };

      // Sync with Google Sheets if configured
      const scriptUrl = getSettlementScriptUrl();
      if (scriptUrl && scriptUrl.startsWith("http")) {
        try {
          if (isNewAddition && newSettlement) {
            // Append single row for new settlement
            // Try to find invoice details if they exist locally
            let detailedInvoices = [];
            if (fs.existsSync(invoicesFile)) {
               try {
                 const allInvoices = JSON.parse(fs.readFileSync(invoicesFile, 'utf-8'));
                 detailedInvoices = (newSettlement.invoiceIds || []).map((id: string) => 
                   allInvoices.find((inv: any) => inv.id === id)
                 ).filter(Boolean);
               } catch (e) {}
            }

            const formatInvoiceDetailsString = (detailedInvoices: any[]) => {
              return detailedInvoices.map(inv => {
                const date = formatInvoiceDate(inv.date);
                const prestations = (inv.items || []).map((i: any) => i.prestation).join(", ");
                return `${inv.invoiceNumber} (${date}) - ${inv.patientName}\nPrestations: ${prestations}\nTotal: $${inv.totalAmount} (${inv.paymentType})`;
              }).join("\n\n");
            };

            const enrichedSettlement = {
              ...newSettlement,
              totalInvoices: String(newSettlement.totalInvoices), // Force string to prevent auto-date formatting
              formattedDate: formatSheetDate(newSettlement.timestamp),
              variance: String((newSettlement.settledAmountUsd || 0) - (newSettlement.totalAmountUsd || 0)),
              details: formatInvoiceDetailsString(detailedInvoices)
            };
            
            const response = await axios.post(
              scriptUrl,
              {
                action: "addSettlement",
                data: enrichedSettlement,
              },
              { timeout: 60000 },
            );
            if (response.data && response.data.success === false) {
               console.error("[Settlement Sync Error]", response.data.message);
               return res.status(400).json({ error: "Cloud script error: " + response.data.message + ". Please update your Apps Script from Settings." });
            }
          } else {
            // Bulk sync (for edits/deletes)
            let allInvoices: any[] = [];
            if (fs.existsSync(invoicesFile)) {
              try {
                allInvoices = JSON.parse(fs.readFileSync(invoicesFile, 'utf-8'));
              } catch (e) {}
            }

            const formatInvoiceDetailsString = (detailedInvoices: any[]) => {
              return detailedInvoices.map(inv => {
                const date = formatInvoiceDate(inv.date);
                const prestations = (inv.items || []).map((i: any) => i.prestation).join(", ");
                return `${inv.invoiceNumber} (${date}) - ${inv.patientName}\nPrestations: ${prestations}\nTotal: $${inv.totalAmount} (${inv.paymentType})`;
              }).join("\n\n");
            };

            const enrichedSettlements = settlements.map(s => {
              const detailedInvoices = (s.invoiceIds || []).map((id: string) => 
                allInvoices.find((inv: any) => inv.id === id)
              ).filter(Boolean);

              return {
                ...s,
                totalInvoices: String(s.totalInvoices), // Force string to prevent auto-date formatting
                formattedDate: formatSheetDate(s.timestamp),
                variance: String((s.settledAmountUsd || 0) - (s.totalAmountUsd || 0)),
                details: formatInvoiceDetailsString(detailedInvoices)
              };
            });
            
            const response = await axios.post(
              scriptUrl,
              {
                action: "saveSettlements",
                settlements: enrichedSettlements,
              },
              { timeout: 60000 },
            );
            if (response.data && response.data.success === false) {
               console.error("[Settlement Sync Error]", response.data.message);
               return res.status(400).json({ error: "Cloud script error: " + response.data.message + ". Please update your Apps Script from Settings." });
            }
          }
        } catch (e: any) {
          console.error("[Settlement Sync Error]", e.message);
          return res.status(500).json({ error: e.message });
        }
      }

      fs.writeFileSync(settlementsFile, JSON.stringify(settlements, null, 2));
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to save settlements" });
    }
  });

  // --- API Routes (via apiRouter) ---

  // Health Check
  apiRouter.get('/health', (req, res) => res.json({ status: 'ok' }));

  // Settings Fetch
  apiRouter.get('/config/load', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    // console.log('[API] Fetching settings...');
    try {
      // 1. Load Local Workspace File FIRST (Durable & Fast)
      let localSettings = null;
      if (fs.existsSync(settingsFile)) {
        try {
          const data = fs.readFileSync(settingsFile, 'utf-8');
          localSettings = JSON.parse(data);
        } catch (e) {
          console.error('Error parsing local settings:', e);
        }
      }

      const scriptUrl = getScriptUrl();
      
      // 2. Try Google Sheets if configured
      if (scriptUrl && scriptUrl.startsWith('http')) {
        try {
          // Use shorter timeout for cloud fetch to avoid hanging the client
          const response = await axios.post(scriptUrl, { action: 'getSettings' }, { 
            timeout: 15000, // 15s instead of 60s
            validateStatus: (status) => status < 500
          });
          
          const contentType = response.headers['content-type'];
          const isJson = typeof contentType === 'string' && contentType.includes('application/json');
          
          if (response.status === 200 && response.data && response.data.settings && isJson) {
            // Update local file with the latest settings from Sheets
            fs.writeFileSync(settingsFile, JSON.stringify(response.data.settings, null, 2));
            return res.json(response.data.settings);
          }
        } catch (gsError: any) {
          // GS failed, but we have local settings, so we proceed silently
          // console.warn(`[Sync Info] Google Script Settings fetch failed (${gsError.message}).`);
        }
      }

      // 3. Return local settings (or empty object) if cloud fetch failed/skipped
      res.json(localSettings || {});
    } catch (error: any) {
      console.error('Settings Fetch Global Error:', error.message);
      res.status(500).json({ error: 'Settings fetch failed' });
    }
  });

  // Settings Sync
  apiRouter.post('/config/save', async (req, res) => {
    try {
      // 1. Save to Local Workspace File
      let existingSettings = {};
      if (fs.existsSync(settingsFile)) {
        try {
          existingSettings = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
        } catch (e) {}
      }
      
      const mergedSettings = { ...existingSettings, ...req.body };
      fs.writeFileSync(settingsFile, JSON.stringify(mergedSettings, null, 2));

      // Auto Backup
      try {
        const backupDir = path.join(__dirname, 'backups');
        if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir);
        const today = new Date().toISOString().split('T')[0];
        const backupPath = path.join(backupDir, `settings_backup_${today}.json`);
        fs.writeFileSync(backupPath, JSON.stringify(mergedSettings, null, 2));
      } catch (err) {}

      // 2. Also try sending to Google Apps Script
      let gsStatus = 'skipped';
      const scriptUrl = getScriptUrl();
      if (scriptUrl && scriptUrl.startsWith('http')) {
        try {
          const response = await axios.post(scriptUrl, {
            action: 'saveSettings',
            settings: mergedSettings
          }, { 
            timeout: 30000,
            validateStatus: (status) => status < 500
          });
          if (response.status === 200) {
            gsStatus = 'success';
          } else {
            gsStatus = 'private_access_error';
          }
        } catch(e: any) {
          gsStatus = 'error';
        }
      }
      res.json({ success: true, gsStatus });
    } catch (error: any) {
      res.status(500).json({ error: 'Settings sync failed' });
    }
  });

  // Invoices Fetch
  apiRouter.get('/invoices', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    try {
      let localInvoices = [];
      const fileExists = fs.existsSync(invoicesFile);
      if (fileExists) {
        try {
          const fileData = fs.readFileSync(invoicesFile, 'utf-8');
          if (fileData.trim()) {
            localInvoices = JSON.parse(fileData);
          }
        } catch (parseError) {
          console.error('Error parsing local invoices:', parseError);
        }
      }
      
      const scriptUrl = getScriptUrl();
      // If file doesn't exist, we MUST fetch from GS
      if (scriptUrl && scriptUrl.startsWith('http') && !fileExists) {
        try {
          const response = await axios.get(scriptUrl, { timeout: 45000 });
          let gsInvoices = response.data?.invoices || (Array.isArray(response.data) ? response.data : []);
          
          if (Array.isArray(gsInvoices) && gsInvoices.length > 0) {
            // Detection: If first element is an array, it's a 2D array
            if (Array.isArray(gsInvoices[0])) {
              gsInvoices = convert2DToObjects(gsInvoices);
            }
            localInvoices = gsInvoices.map(normalizeInvoice).filter(Boolean);
            fs.writeFileSync(invoicesFile, JSON.stringify(localInvoices, null, 2));
          }
        } catch (e: any) {
          console.warn('[Sync] Initial invoice fetch failed:', e.message);
        }
      }
      res.json({ invoices: localInvoices });
    } catch (error: any) {
      res.status(500).json({ error: 'Fetch failed' });
    }
  });

  // Force Fetch from Google Sheets (Overrides local)
  apiRouter.get('/sheets/force-fetch', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    const scriptUrl = getScriptUrl();
    if (!scriptUrl) return res.status(400).json({ error: 'GOOGLE_SCRIPT_URL missing' });
    try {
      console.log('[Sync] Force fetching from Google Sheets...');
      const response = await axios.get(scriptUrl, { timeout: 45000 });
      let gsInvoices = response.data?.invoices || (Array.isArray(response.data) ? response.data : []);
      
      // Detection: If first element is an array, it's a 2D array
      if (Array.isArray(gsInvoices) && gsInvoices.length > 0 && Array.isArray(gsInvoices[0])) {
        gsInvoices = convert2DToObjects(gsInvoices);
      }

      if (Array.isArray(gsInvoices)) {
        const normalized = gsInvoices.map(normalizeInvoice).filter(Boolean);
        fs.writeFileSync(invoicesFile, JSON.stringify(normalized, null, 2));
        console.log(`[Sync] Force fetch success. Count: ${normalized.length}`);
        return res.json({ success: true, count: normalized.length });
      }
      res.status(400).json({ success: false, error: 'Invalid data format from Sheets' });
    } catch (e: any) {
      console.error('[Sync] Force fetch error:', e.message);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Wipe All (Local + GS)
  apiRouter.post('/sheets/wipe-all', async (req, res) => {
    try {
      fs.writeFileSync(invoicesFile, JSON.stringify([], null, 2));
      const scriptUrl = getScriptUrl();
      if (scriptUrl && scriptUrl.startsWith('http')) {
        try {
          await axios.post(scriptUrl, { action: 'sync', invoices: [] }, { timeout: 30000 });
        } catch (e) {}
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Invoices Save/Sync
  apiRouter.post('/invoices', async (req, res) => {
    try {
      let existingInvoices: any[] = [];
      if (fs.existsSync(invoicesFile)) {
        try {
          existingInvoices = JSON.parse(fs.readFileSync(invoicesFile, 'utf-8'));
        } catch (e) {
          existingInvoices = [];
        }
      }

      const { invoices: rawInvoices } = req.body;
      if (!rawInvoices || !Array.isArray(rawInvoices)) {
        return res.status(400).json({ error: 'Invalid invoice data' });
      }

      const newInvoices = rawInvoices.map(inv => {
        let safeItems: any[] = [];
        if (Array.isArray(inv.items)) {
          safeItems = inv.items.map((item: any) => ({
            ...item,
            service: item.service || '',
            prestation: item.prestation || '',
            priceUsd: Number(item.priceUsd) || 0,
            quantity: Number(item.quantity) || 1
          }));
        }
        
        // Ensure date is a clean string, and updatedAt is better formatted for the sheet
        const now = new Date();
        const formattedDate = inv.date?.includes('T') ? inv.date.split('T')[0] : inv.date;
        
        return {
          ...inv,
          date: formattedDate,
          invoiceNumber: inv.invoiceNumber || inv.id || '',
          totalAmount: Number(inv.totalAmount) || 0,
          items: safeItems,
          updatedAt: now.toLocaleString('en-GB') // Format: dd/mm/yyyy, hh:mm:ss
        };
      });

      // Merge logic: use invoiceNumber or id as unique key
      const map = new Map();
      for (const i of existingInvoices) {
        const key = i.invoiceNumber || i.id;
        if (key) map.set(key, i);
      }
      for (const inv of newInvoices) {
        const key = inv.invoiceNumber || inv.id;
        if (key) map.set(key, inv);
      }
      
      const updatedInvoices = Array.from(map.values()).map(inv => {
        // Final sanity check for dates on all invoices before sending to Sheets
        let dateVal = inv.date || '';
        
        // Strip leading apostrophe if present
        if (typeof dateVal === 'string' && dateVal.startsWith("'")) {
          dateVal = dateVal.substring(1);
        }

        try {
          let d: Date;
          if (typeof dateVal === 'string' && dateVal.includes('/')) {
            const parts = dateVal.split('/');
            if (parts.length === 3 && parts[2].length === 4) {
              d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
            } else if (parts.length === 3 && parts[0].length === 4) {
              d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            } else {
              d = new Date(dateVal);
            }
          } else {
            d = new Date(dateVal);
          }
          if (!isNaN(d.getTime())) {
            const parts = new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Asia/Phnom_Penh',
              year: 'numeric', month: '2-digit', day: '2-digit'
            }).formatToParts(d);
            const p: any = {};
            parts.forEach(part => p[part.type] = part.value);
            // Prefix with apostrophe to prevent Google Sheets from altering it!
            dateVal = `'${p.day}/${p.month}/${p.year}`;
          }
        } catch(e) {}
        
        return {
          ...inv,
          // Add human-readable aliases for Sheet headers
          "ID": inv.id,
          "Date": dateVal,
          "Invoice Number": inv.invoiceNumber || inv.id,
          "Patient Name": inv.patientName,
          "Total Amount": Number(inv.totalAmount) || 0,
          "Payment Type": inv.paymentType,
          "Cashier": inv.cashier,
          "Settled At": inv.settledAt,
          "Settlement ID": inv.settlementId,
          "Settled By": inv.settledBy,
          
          date: dateVal,
          // Ensure other numbers are actually numbers
          totalAmount: Number(inv.totalAmount) || 0,
          exchangeRate: Number(inv.exchangeRate) || 4000
        };
      });
      fs.writeFileSync(invoicesFile, JSON.stringify(updatedInvoices, null, 2));

      // STRONG SYNC: Wait for Google Sheets acknowledgment
      let remoteSyncSuccess = true;
      const scriptUrl = getScriptUrl();
      if (scriptUrl && scriptUrl.startsWith('http')) {
         try {
           console.log(`[Sync] Syncing ${updatedInvoices.length} invoices to Sheets...`);
           const syncResponse = await axios.post(scriptUrl, { action: 'sync', invoices: updatedInvoices }, { timeout: 45000 });
           if (syncResponse.status !== 200) {
             remoteSyncSuccess = false;
             console.error('[Sync] Sheets sync returned non-200 status');
           }
         } catch (syncError: any) {
           remoteSyncSuccess = false;
           console.error('[Sync] Sheets sync failed:', syncError.message);
         }
      }

      res.json({ 
        success: true, 
        count: updatedInvoices.length,
        remoteSync: remoteSyncSuccess 
      });
    } catch (error: any) {
      res.status(500).json({ error: 'Failed to save data securely' });
    }
  });

  // Delete Invoice
  apiRouter.delete('/invoices/:id', async (req, res) => {
    try {
      let invNum = '';
      if (fs.existsSync(invoicesFile)) {
        let invoices: any[] = [];
        try {
          const fileData = fs.readFileSync(invoicesFile, 'utf-8');
          if (fileData.trim()) {
            invoices = JSON.parse(fileData);
          }
        } catch (parseError) {
          console.error('Error parsing invoices for deletion:', parseError);
        }
        
        const found = invoices.find(inv => inv.id === req.params.id);
        if (found) {
          invNum = found.invoiceNumber;
          invoices = invoices.filter(inv => inv.id !== req.params.id);
          fs.writeFileSync(invoicesFile, JSON.stringify(invoices, null, 2));
        }
      }

      const scriptUrl = getScriptUrl();
      if (scriptUrl && scriptUrl.startsWith('http') && invNum) {
        // Wait for delete sync
        try {
          await axios.post(scriptUrl, { action: 'delete', invoiceNumber: invNum }, { timeout: 30000 });
        } catch (e) {}
      }

      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: 'Delete failed' });
    }
  });

  // Connection Test Endpoints
  apiRouter.get('/sheets/script-fetch', async (req, res) => {
    const scriptUrl = getScriptUrl();
    if (!scriptUrl) return res.status(400).json({ error: 'GOOGLE_SCRIPT_URL missing' });

    try {
      const response = await axios.get(scriptUrl, { timeout: 30000, validateStatus: (status) => status < 500 });
      return res.json(response.data);
    } catch(e: any) {
      return res.status(500).json({ success: false, error: e.message });
    }
  });

  apiRouter.post('/sheets/script-sync', async (req, res) => {
    const scriptUrl = getScriptUrl();
    if (!scriptUrl) return res.status(400).json({ error: 'GOOGLE_SCRIPT_URL missing' });

    try {
      const response = await axios.post(scriptUrl, req.body, { timeout: 30000, validateStatus: (status) => status < 500 });
      return res.json({ success: true, googleResponse: response.data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // --- Mount API Router ---
  app.use('/api', apiRouter);

  // --- Catch-all API 404 (only for /api/*) ---
  apiRouter.all('*', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
  });

  const httpServer = http.createServer(app);

  // --- Vite Middleware (Development) ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});


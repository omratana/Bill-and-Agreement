import { useState, useEffect, useRef } from 'react';
import { User } from '../types/auth';
import { ServiceConfig, PaymentRestriction } from '../types/settings';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';

const DEFAULT_USERS: User[] = [
  { id: '1', name: 'OM RATANA', username: 'om_ratana', role: 'Administrator', password: '123', isPremium: true },
  { id: '2', name: 'MORM MAKARA', username: 'morm_makara', role: 'Administrator', password: '123', isPremium: true },
  { id: '3', name: 'DONG TY', username: 'dong_ty', role: 'Cashier', password: '123' },
  { id: '4', name: 'KIM VOUCH', username: 'kim_vouch', role: 'Cashier', password: '123' },
  { id: '5', name: 'OU SOKHA', username: 'ou_sokha', role: 'Cashier', password: '123' },
  { id: '6', name: 'BAO BOREY', username: 'bao_borey', role: 'Cashier', password: '123' },
  { id: '7', name: 'KHOEM VITOU', username: 'khoem_vitou', role: 'Cashier', password: '123' },
  { id: '8', name: 'KAN SOKPHEAP', username: 'kan_sokpheap', role: 'Cashier', password: '123' }
];

const DEFAULT_SERVICES: ServiceConfig[] = [
  {
    id: 's1',
    name: 'ផ្នែកពិគ្រោះជំងឺក្រៅ ( វ៉ាក់សាំង)',
    prestations: [
      { id: 'p1', name: 'វ៉ាក់សាំងសត្វខាំ', priceUsd: 15 }
    ]
  },
  {
    id: 's2',
    name: 'ផ្នែកអេកូសាស្ត្រ/ផ្នែកវិទ្យាសាស្ត្រ/ស្កែន',
    prestations: [
      { id: 'p2', name: 'CT-SCAN IN', priceUsd: 100 },
      { id: 'p3', name: 'CT-SCAN-OUT', priceUsd: 110 },
      { id: 'p4', name: 'CT-SCAN-FOREIGNER', priceUsd: 130 }
    ]
  },
  {
    id: '0kdvp56q3',
    name: 'បន្ទប់ពិសេស',
    prestations: [
      { id: 'qfe62yent', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ១នាក់ (ផ្នែកសម្ភពនិងរោគស្រ្តី)', priceUsd: 40 },
      { id: 'n0s1sg0ri', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ២នាក់ (ផ្នែកសម្ភពនិងរោគស្រ្តី)', priceUsd: 25 },
      { id: '89phyco8r', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ១នាក់ (ផ្នែកកុមារ)', priceUsd: 40 },
      { id: '7ke7lhhof', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ១នាក់ (ផ្នែកវះកាត់)', priceUsd: 40 },
      { id: 'jsoe142yb', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ១នាក់ (ផ្នែកជំងឺទូទៅ)', priceUsd: 40 },
      { id: '4foo7ijyj', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ២នាក់ (ផ្នែកជំងឺទូទៅ)', priceUsd: 25 },
      { id: 'rjbk5jz6s', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ១នាក់ (ផ្នែកសង្គ្រោះបន្ទាន់)', priceUsd: 40 },
      { id: '3u7oy4cha', name: 'បន្ទប់ពិសេសសំរាប់ជំងឺ២នាក់ (ផ្នែកសង្គ្រោះបន្ទាន់)', priceUsd: 25 }
    ]
  },
  {
    id: 'u5ap5ov81',
    name: 'ផ្នែកព្យាបាលជំងឺមាត់ធ្មេញ',
    prestations: [
      { id: 'qfnrz14a2', name: 'ស្កែនធ្មេញ', priceUsd: 20 },
      { id: 'nwqirye05', name: 'កក់ធ្មេញ', priceUsd: 0 },
      { id: 'b6nnsznwk', name: 'សេវាដាក់ធ្មេញ', priceUsd: 0 }
    ]
  },
  {
    id: 'woxbetzfr',
    name: 'Emergency Case',
    prestations: [
      { id: '63bys3myf', name: 'ICU', priceUsd: 0 },
      { id: '83lulm7xg', name: 'Rea VIP', priceUsd: 50 }
    ]
  },
  {
    id: 'umxhysqip',
    name: 'សេវាតម្តល់សព',
    prestations: [
      { id: 'rrrhei2pj', name: 'សេវាសំរាប់ជនជាតិខ្មែរ និង បរទេស សំរាប់១ថ្ងៃ', priceUsd: 50 }
    ]
  }
];

const DEFAULT_DOCTORS: string[] = [
  'ទូទៅ',
  'Dr. OM RATANA',
  'Dr. MORM MAKARA',
  'Dr. DONG TY'
];

const DEFAULT_RESTRICTIONS: PaymentRestriction[] = [
  {
    id: 'r1',
    label: 'Strictly Full Pay Services',
    triggerNames: [
      "ផ្នែកជំងឺមាត់ធ្មេញ", 
      "ផ្នែកព្យាបាលជំងឺមាត់ធ្មេញ",
      "ICU", 
      "បន្ទប់ពិសេស", 
      "Emergency Case", 
      "វះកាត់ដាក់ដែក", 
      "សេវាតម្កល់សព",
      "សេវាបន្ទប់រថយន្តសង្គ្រោះ"
    ],
    disabledPaymentTypes: ["បសស", "មូលនិធិ", "លើកលែង"]
  },
  {
    id: 'r2',
    label: 'CT Scan Restrictions',
    triggerNames: ["CT-SCAN IN", "CT-SCAN-OUT", "CT-SCAN-FOREIGNER"],
    disabledPaymentTypes: ["មូលនិធិ", "លើកលែង"]
  }
];

const DEFAULT_PAYMENT_TYPES: string[] = ["បង់ពេញថ្លៃ", "បសស", "មូលនិធិ", "លើកលែង", "បណ្តាក់"];

export function useSettings() {
  const [users, setUsers] = useState<User[]>(DEFAULT_USERS);
  const [services, setServices] = useState<ServiceConfig[]>(DEFAULT_SERVICES);
  const [doctors, setDoctors] = useState<string[]>(DEFAULT_DOCTORS);
  const [paymentRestrictions, setPaymentRestrictions] = useState<PaymentRestriction[]>(DEFAULT_RESTRICTIONS);
  const [paymentTypes, setPaymentTypes] = useState<string[]>(DEFAULT_PAYMENT_TYPES);
  const [layout, setLayout] = useState<string | null>(null);
  const [hiddenDoctors, setHiddenDoctors] = useState<string[]>([]);
  const [googleScriptUrl, setGoogleScriptUrl] = useState<string>('');
  const [settlementScriptUrl, setSettlementScriptUrl] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  
  const mounted = useRef(false);
  const isUpdatingFromCloud = useRef(false);

  useEffect(() => {
    let unsub = () => {};
    const authUnsub = auth.onAuthStateChanged((user) => {
      unsub();
      unsub = () => {};
      if (user) {
        unsub = onSnapshot(doc(db, 'global_settings', 'settings'), (docSnap) => {
          if (docSnap.exists()) {
             isUpdatingFromCloud.current = true;
             const data = docSnap.data();
             
             if (data.users) {
                try {
                  const parsedUsers = typeof data.users === 'string' ? JSON.parse(data.users) : data.users;
                  setUsers(prev => JSON.stringify(prev) !== JSON.stringify(parsedUsers) ? parsedUsers : prev);
                } catch(e) { console.error("Error parsing users", e); }
             }
             if (data.services) {
                try {
                  const parsedServices = typeof data.services === 'string' ? JSON.parse(data.services) : data.services;
                  // Auto-merge any critical default services if they are missing in the cloud to prevent losing them
                  const mergedServices = [...parsedServices];
                  DEFAULT_SERVICES.forEach(defSvc => {
                    const exists = mergedServices.some(s => s.name === defSvc.name || s.id === defSvc.id);
                    if (!exists) {
                      mergedServices.push(defSvc);
                    }
                  });
                  setServices(prev => JSON.stringify(prev) !== JSON.stringify(mergedServices) ? mergedServices : prev);
                } catch(e) { console.error("Error parsing services", e); }
             }
             if (data.doctors) {
                try {
                  const parsedDoctors = typeof data.doctors === 'string' ? JSON.parse(data.doctors) : data.doctors;
                  setDoctors(prev => JSON.stringify(prev) !== JSON.stringify(parsedDoctors) ? parsedDoctors : prev);
                } catch(e) { console.error("Error parsing doctors", e); }
             }
             if (data.layout) {
                setLayout(prev => prev !== data.layout ? data.layout : prev);
             }
             if (data.hiddenDoctors) {
                try {
                  const parsedHidden = typeof data.hiddenDoctors === 'string' ? JSON.parse(data.hiddenDoctors) : data.hiddenDoctors;
                  setHiddenDoctors(prev => JSON.stringify(prev) !== JSON.stringify(parsedHidden) ? parsedHidden : prev);
                } catch(e) { console.error("Error parsing hidden doctors", e); }
             }
             if (data.paymentRestrictions) {
                try {
                  const parsedRestrictions = typeof data.paymentRestrictions === 'string' ? JSON.parse(data.paymentRestrictions) : data.paymentRestrictions;
                  setPaymentRestrictions(prev => JSON.stringify(prev) !== JSON.stringify(parsedRestrictions) ? parsedRestrictions : prev);
                } catch(e) { console.error("Error parsing restrictions", e); }
             }
             if (data.paymentTypes) {
                try {
                  const parsedTypes = typeof data.paymentTypes === 'string' ? JSON.parse(data.paymentTypes) : data.paymentTypes;
                  setPaymentTypes(prev => JSON.stringify(prev) !== JSON.stringify(parsedTypes) ? parsedTypes : prev);
                } catch(e) { console.error("Error parsing payment types", e); }
             }
             
             setHasLoaded(true);
             setTimeout(() => { isUpdatingFromCloud.current = false; }, 500);
          } else {
             // Firestore settings doc does not exist yet! Load local file first as fallback
             fetch('/api/config/load')
               .then(res => res.ok ? res.json() : null)
               .then(localSettings => {
                 if (localSettings && Object.keys(localSettings).length > 0) {
                   if (localSettings.users) setUsers(localSettings.users);
                   if (localSettings.services) {
                     const parsedServices = localSettings.services;
                     const mergedServices = [...parsedServices];
                     DEFAULT_SERVICES.forEach(defSvc => {
                       const exists = mergedServices.some(s => s.name === defSvc.name || s.id === defSvc.id);
                       if (!exists) {
                         mergedServices.push(defSvc);
                       }
                     });
                     setServices(mergedServices);
                   }
                   if (localSettings.doctors) setDoctors(localSettings.doctors);
                   if (localSettings.layout) {
                     setLayout(localSettings.layout);
                   }
                   if (localSettings.hiddenDoctors) setHiddenDoctors(localSettings.hiddenDoctors);
                   if (localSettings.paymentRestrictions) setPaymentRestrictions(localSettings.paymentRestrictions);
                   if (localSettings.paymentTypes) setPaymentTypes(localSettings.paymentTypes);
                 }
                 setHasLoaded(true);
               })
               .catch(err => {
                 console.error("Failed to load fallback settings from local server:", err);
                 setHasLoaded(true);
               });
          }
        }, (error) => {
           handleFirestoreError(error, OperationType.GET, 'global_settings/settings');
        });
      } else {
        // Logged out
        unsub();
      }
    });

    return () => {
      unsub();
      authUnsub();
    };
  }, []);

  const syncSettingsToCloud = async (
    currentUsers: User[], 
    currentServices: ServiceConfig[], 
    currentDoctors: string[], 
    currentLayout: string | null, 
    currentHidden: string[], 
    currentGSU: string, 
    currentSSU: string,
    currentRestrictions: PaymentRestriction[],
    currentPaymentTypes: string[]
  ) => {
    if (!hasLoaded || isUpdatingFromCloud.current || !auth.currentUser) return; 
    
    setIsSyncing(true);
    try {
      const payload = {
        users: currentUsers,
        services: currentServices,
        doctors: currentDoctors,
        layout: currentLayout,
        hiddenDoctors: currentHidden,
        paymentRestrictions: currentRestrictions,
        paymentTypes: currentPaymentTypes,
        updatedAt: Date.now()
      };

      await setDoc(doc(db, 'global_settings', 'settings'), payload);

      // Push to server for local JSON backup (used by Google Drive background cron)
      try {
        await fetch('/api/config/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch (e) {
        console.warn("Failed to sync settings to local server for backup.");
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'global_settings/settings');
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!mounted.current || isUpdatingFromCloud.current) return;
    syncSettingsToCloud(users, services, doctors, layout, hiddenDoctors, googleScriptUrl, settlementScriptUrl, paymentRestrictions, paymentTypes);
  }, [users, services, doctors, layout, hiddenDoctors, googleScriptUrl, settlementScriptUrl, paymentRestrictions, paymentTypes]);

  useEffect(() => {
    mounted.current = true;
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;
    let modified = false;
    const newServices = [...services];
    let targetService = newServices.find(s => s.name === "វះកាត់ដាក់ដែក");
    
    if (!targetService) {
      targetService = { id: `s_${Date.now()}_metal`, name: "វះកាត់ដាក់ដែក", prestations: [] };
      newServices.push(targetService);
    }
    
    const newPrestationsData = [
      ["1 វះកាត់ការភ្ជាប់សន្លាក់", 400], ["2 វះបន្ទួរសម្ពាធសាច់ដុំ", 300], ["3 វះកាត់លាងសំអាតរបួសបើកមុខ", 300], ["4 វះកាត់ដោយដាក់ដែកនៅខាងក្រៅ", 350], ["5 វះដកដែកដោយប្រើថ្នាំសណ្ដំ ឬសន្លប់", 300],
      ["6 វះដកដែកដោយប្រើថ្នាំស្ពឹក", 250], ["7 វះកាត់យកសន្លាក់ឆ្អឹងស្លាបប្រចៀវ និងដើមដៃ", 500], ["8 វះកាត់យកសន្លាក់ឆ្អឹងត្រគៀក និងភ្លៅ", 500], ["9 វះកាត់ឆ្អឹងម្រាមដៃឬជើង", 300],
      ["10 កាត់ឆ្អឹងតាមបច្ចេកទេស Lisfranc, chopart, syme", 350], ["11 កាត់ឆ្អឹងដើមដៃ ឬកំភួនដៃ", 300], ["12 កាត់ឆ្អឹងត្រឹមភ្លៅ", 400], ["13 កាត់ឆ្អឹងត្រឹមកំភួនជើង", 350],
      ["14 វះកាត់មហារីកឆ្អឹង (ករណីធំ)", 400], ["15 វះកាត់មហារីកឆ្អឹង (ករណីមធ្យម)", 350], ["16 វះកាត់យកកោសិកាមហារីកឆ្អឹងចេញ", 300], ["17 ច្រឹបឆ្អឹងដើម្បីពិនិត្យរកកោសិកាមហារីក", 250],
      ["18 វះកាត់ភ្ជាប់សន្លាក់ (ត្រគៀក ជង្គង់ កជើង ស្មា ...)", 400], ["19 វះកាត់កែសម្រួលឆ្អឹងវៀច (កំភួនដៃ ដើមដៃ)", 350], ["20 វះកាត់កែសម្រួលឆ្អឹងវៀច (កំភួនជើង)", 400],
      ["21 វះកាត់កែសម្រួលឆ្អឹងវៀច (ភ្លៅ)", 450], ["22 វះកាត់ប្តូរសន្លាក់ (កែងដៃ ស្មា ជង្គង់ កជើង)", 500], ["23 វះកាត់ប្តូរក្បាលឆ្អឹងភ្លៅ (ប្រើ Moore)", 450],
      ["24A វះកាត់ប្តូរក្បាលឆ្អឹងភ្លៅ (ទាំងស្រុង) (CH)", 1250], ["24B វះកាត់ប្តូរក្បាលឆ្អឹងភ្លៅ (ទាំងស្រុង) (IND)", 500], ["25 វះកាត់ឆ្អឹងត្រគៀកទាំងស្រុង", 1750],
      ["26 វះកាត់ប្តូរសន្លាក់ជង្គង់ទាំងស្រុង", 2500], ["27 ចោះលាងសំអាតសន្លាក់ជង្គង់", 350], ["28 តសរសៃពួរ (កដៃ កជើង) តិចជាងឬស្មើបីសរសៃ", 350], ["29 តសរសៃពួរ (កដៃ កជើង) ច្រើនជាងឬស្មើបួនសរសៃ", 400],
      ["30 តសរសៃពួរ កែងជើង", 450], ["31 វះកាត់បាក់កឆ្អឹងស្លាបប្រជៀវ", 500], ["32 វះកាត់បាក់ឆ្អឹងស្លាបប្រជៀវ (កន្លែងផ្សេងៗ)", 400], ["33 វះកាត់បាក់ឆ្អឹងដងកាំបិត (ប្រើ Broche)", 300],
      ["34 វះកាត់បាក់ឆ្អឹងដងកាំបិត (ប្រើ Plaque)", 350], ["35 វះកាត់ភ្លាត់ឆ្អឹងស្មា (បច្ចេកទេស Haubanage)", 350], ["36 វះកាត់ភ្លាត់ឆ្អឹងស្មា (ប្រើវីស ឬសរសៃសិប្បនិម្មិត)", 400],
      ["37 វះកាត់បាក់ក្បាលឆ្អឹងដើមដៃធម្មតា", 400], ["38 វះកាត់បាក់ក្បាលឆ្អឹងដើមដៃស្មុគស្មាញ", 450], ["39 វះកាត់បាក់ដើមឆ្អឹងកំភួនដៃធម្មតា", 400], ["40 វះកាត់បាក់ដើមឆ្អឹងកំភួនដៃស្មុគស្មាញ", 450],
      ["41 វះកាត់បាក់តួឆ្អឹងកំភួនដៃធម្មតា", 300], ["42 វះកាត់បាក់តួឆ្អឹងកំភួនដៃស្មុគស្មាញ", 400], ["43 វះកាត់បាក់ចុងឆ្អឹងកំភួនដៃធម្មតា", 350], ["44 វះកាត់បាក់ចុងឆ្អឹងកំភួនដៃស្មុគស្មាញ", 450],
      ["45 វះកាត់បាក់ឆ្អឹងកែងដៃ", 450], ["46 វះកាត់បាក់ក្បាលឆ្អឹង Radius (ប្រើវីស ឬដែកបន្ទះ)", 350], ["47 វះកាត់ប្ដូរក្បាលឆ្អឹង Radius", 450], ["48 វះកាត់ដកក្បាលឆ្អឹង Radius", 300],
      ["49 វះកាត់បាក់ឆ្អឹងកែងដៃធម្មតា", 300], ["50 វះកាត់បាក់ឆ្អឹងកែងដៃស្មុគស្មាញ", 350], ["51 វះកាត់បាក់ឆ្អឹងដើមដៃធម្មតា (ឆ្អឹងមួយ)", 300], ["52 វះកាត់បាក់ឆ្អឹងដើមដៃស្មុគស្មាញ (ឆ្អឹងមួយ)", 350],
      ["53 វះកាត់បាក់ឆ្អឹងដើមដៃធម្មតា (ឆ្អឹងពីរ)", 350], ["54 វះកាត់បាក់ឆ្អឹងដើមដៃស្មុគស្មាញ (ឆ្អឹងពីរ)", 400], ["55 វះកាត់បាក់ចុងឆ្អឹងដើមដៃ (ប្រើ Broches)", 300],
      ["56 វះកាត់បាក់ចុងឆ្អឹងដើមដៃ (ប្រើPlaque)", 350], ["57 វះកាត់បាក់ឆ្អឹងកដៃ (ប្រើវីស ឬ Broches)", 300], ["58 វះកាត់បាក់ឆ្អឹងប្រអប់ដៃ ឬម្រាមដៃមួយ (ប្រើ Broches)", 250],
      ["59 វះកាត់បាក់ឆ្អឹងប្រអប់ដៃ ឬម្រាមដៃមួយ (ប្រើ Plaque)", 300], ["60 វះកាត់បាក់ឆ្អឹងប្រអប់ដៃ ឬម្រាមដៃច្រើន (ប្រើ Broches)", 300], ["61 វះកាត់បាក់ឆ្អឹងប្រអប់ដៃ ឬម្រាមដៃច្រើន (ប្រើPlaque)", 400],
      ["62 វះកាត់បាក់ឆ្អឹងអាងត្រគៀក", 550], ["63 វះកាត់បាក់ឆ្អឹង ឬភ្លាត់សន្លាក់ចង្កេះ និង ត្រគៀក", 550], ["64 វះកាត់បាក់ល្អាងត្រគៀកផ្នែកខាងមុខ", 500], ["65 វះកាត់បាក់ឆ្អឹងផាលត្រគៀក", 500],
      ["66 វះកាត់បាក់កឆ្អឹងភ្លៅ (ប្រើវីស)", 400], ["67 វះកាត់បែកក្បាលឆ្អឹងភ្លៅ (ប្រើវីស)", 450], ["68 វះកាត់បាក់ដើមឆ្អឹងភ្លៅធម្មតា", 950], ["69 វះកាត់បាក់ដើមឆ្អឹងភ្លៅស្មុគស្មាញ", 1000],
      ["70 វះកាត់បាក់តួឆ្អឹងភ្លៅធម្មតា", 350], ["71 វះកាត់បាក់តួឆ្អឹងភ្លៅស្មុគស្មាញ", 450], ["72 វះកាត់បាក់ចុងឆ្អឹងភ្លៅធម្មតា", 400], ["73 វះកាត់បាក់ចុងឆ្អឹងភ្លៅស្មុគស្មាញ)", 500],
      ["74 វះកាត់បាក់ឆ្អឹងអង្គុញធម្មតា", 300], ["75 វះកាត់បាក់ឆ្អឹងអង្គុញស្មុគស្មាញ", 350], ["76 តសរសៃពួរជង្គង់ខាងមុខ (វះបើក)", 1500], ["77 តសរសៃពួរជង្គង់ខាងមុខ (ចោះតូច)", 2000],
      ["78 តសរសៃពួរជង្គង់ខាងក្រោយ", 2000], ["79 វះកាត់បាក់តួឆ្អឹងស្មងជើងធម្មតា", 300], ["80 វះកាត់បាក់តួឆ្អឹងស្មងជើងស្មុគស្មាញ", 350], ["81 វះកាត់បាក់ដើមឆ្អឹងស្មងជើងធម្មតា", 350],
      ["82 វះកាត់បាក់ដើមឆ្អឹងស្មងជើងស្មុគស្មាញ", 450], ["83 វះកាត់បាក់តួឆ្អឹងស្មងជើងទាំងពីរធម្មតា", 350], ["84 វះកាត់បាក់តួឆ្អឹងស្មងជើងទាំងពីរស្មុគស្មាញ", 450], ["85 វះកាត់បែកឆ្អឹងភ្នែកគោល (មួយ)", 300],
      ["86 វះកាត់បែកឆ្អឹងភ្នែកគោល(ទាំងពីរ)", 350], ["87 វះកាត់បែកឆ្អឹងកែងជើង (ប្រើ Broche)", 300], ["88 វះកាត់បែកឆ្អឹងកែងជើង (ប្រើដែកបន្ទះ)", 400], ["89 វះកាត់បែកឆ្អឹងកជើង (Astragale)", 400],
      ["90 វះកាត់បែកឆ្អឹងប្រអប់ជើង (តួកណ្ដាល និងម្រាមជើងដោយប្រើ Broche)", 300], ["91 វះកាត់បែកឆ្អឹងប្រអប់ជើង (តួកណ្ដាល និងម្រាមជើងដោយប្រើដែកបន្ទះ)", 400], ["92 វះកាត់បែកឆ្អឹងប្រអប់ជើង (ឆ្អឹងTarses)", 350],
      ["93 វះកាត់ឆ្អឹងបន្លា(ជង្គង់ កែងជើង អង្គុញ)", 300], ["94 វះបន្ធូរការគៀបសរសៃពួរនៅកដៃដោយប្រើថ្នាំសន្លប់", 300], ["95 វះបន្ធូរការគៀបសរសៃពួរម្រាមដៃដោយថ្នាំសន្លប់", 300],
      ["96 វះបន្ធូរការគៀបសរសៃវិញ្ញាណកដៃដោយថ្នាំសន្លប់", 300], ["97 វះកាត់យកដុំគីសនៅ កដៃ កែងដៃ ជង្គង់ កជើង", 300], ["98 វះកាត់យកគីសសន្លាក់ (តូច និងល្មម)", 250],
      ["99 វះកាត់យកគីសសន្លាក់ (ធំ)", 300], ["100 វះប៉ះបិតស្បែក (តូចជាង ១០cm²)", 300], ["101 វះប៉ះបិតស្បែក (ធំជាង ១០cm²)", 350], ["102 កញ្ចប់វះកាត់ការបាក់ចំហអវៈយវៈខាងលើ", 500],
      ["103 កញ្ចប់វះកាត់ការបាក់ចំហអវៈយវៈខាងក្រោម", 500], ["104 ករណីប្រើប្រាស់ Locking Plate Titanium ត្រូវបង់បន្ថែម", 250]
    ];
    
    // Check if the service already has ALL of these exact numbered items
    const hasAllNumbered = newPrestationsData.every(d => targetService!.prestations.some(p => p.name === d[0]));
    
    if (!hasAllNumbered) {
      // Just overwrite with the new list, but try to preserve existing ones that might not be on this list
      const existingOthers = targetService.prestations.filter(p => !newPrestationsData.some(d => d[0] === p.name) && !p.name.match(/^(\d+|24A|24B)\s/));
      
      targetService.prestations = [
        ...existingOthers,
        ...newPrestationsData.map((p, i) => ({
          id: `vkt_num_${Date.now()}_${i}`,
          name: p[0] as string,
          priceUsd: p[1] as number
        }))
      ];
      modified = true;
    }
    
    if (modified) {
      setServices(newServices);
    }
  }, [hasLoaded]);

  return { users, setUsers, services, setServices, doctors, setDoctors, layout, setLayout, hiddenDoctors, setHiddenDoctors, paymentRestrictions, setPaymentRestrictions, paymentTypes, setPaymentTypes, googleScriptUrl, setGoogleScriptUrl, settlementScriptUrl, setSettlementScriptUrl, isSyncing, forceFetchSettings: async () => {} };
}

import type {
  AgentPresence,
  Attachment,
  CallLog,
  ComplianceSettings,
  Contact,
  DialList,
  Estimate,
  Job,
  Lead,
  ScrapedPermitRecord,
  SmsCampaign,
  SmsMessage,
  SmsTemplate,
  UserProfile,
  WorkspaceSetting,
} from '../types';

export const GUEST_MODE_STORAGE_KEY = 'renova_guest_mode_v1';
export const GUEST_STORE_STORAGE_KEY = 'renova_guest_store_v1';
export const GUEST_UID = 'guest_local';

export const GUEST_PROFILE: UserProfile = {
  uid: GUEST_UID,
  email: 'guest@renovaops.local',
  name: 'Guest User',
  role: 'admin',
  suspended: false,
  commissionRate: 10,
};

export interface GuestStore {
  lists: DialList[];
  contacts: Record<string, Contact[]>;
  calls: CallLog[];
  leads: Lead[];
  attachments: Attachment[];
  teamUsers: UserProfile[];
  settings: WorkspaceSetting;
  smsCampaigns: SmsCampaign[];
  smsMessages: Record<string, SmsMessage[]>;
  smsTemplates: SmsTemplate[];
  estimates: Estimate[];
  jobs: Job[];
  agentPresence: AgentPresence[];
  scrapedPermits: ScrapedPermitRecord[];
}

const DEFAULT_GUEST_COMPLIANCE: ComplianceSettings = {
  callingHoursStart: '08:00',
  callingHoursEnd: '20:30',
  enforceDnc: true,
  requireRecordingConsent: true,
  smsOptOutFooter: true,
};

let memoryGuestFlag = false;
let memoryStore: GuestStore | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function isGuestModeActive(): boolean {
  if (hasLocalStorage()) {
    try {
      return window.localStorage.getItem(GUEST_MODE_STORAGE_KEY) === '1';
    } catch {
      return memoryGuestFlag;
    }
  }
  return memoryGuestFlag;
}

export function setGuestModeActive(active: boolean): void {
  memoryGuestFlag = active;
  if (hasLocalStorage()) {
    try {
      if (active) {
        window.localStorage.setItem(GUEST_MODE_STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
      }
    } catch {
      // keep in-memory fallback
    }
  }
}

export function isGuestProfile(user?: { uid?: string } | null): boolean {
  return Boolean(user && user.uid === GUEST_UID);
}

export function createSeededGuestStore(): GuestStore {
  const nowIso = new Date().toISOString();
  const soonIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const cbIso = new Date(Date.now() + 18 * 60 * 60 * 1000).toISOString().slice(0, 16);

  const listId = 'guest_list_storm';
  const contacts: Contact[] = [
    {
      id: 'guest_cnt_1',
      listId,
      name: 'Robert & Linda Callahan',
      phone: '+1 (813) 555-0142',
      email: 'rcallahan@example.com',
      address: '4120 W Bay to Bay Blvd, Tampa, FL 33629',
      lat: 27.9125,
      lng: -82.5129,
      property: {
        county: 'Hillsborough County',
        subdivision: 'Palma Ceia / Bayshore',
        roofCondition: 'storm_damage',
        roofMaterial: 'Architectural Asphalt Shingle',
        roofAgeYears: 14,
        roofSqft: 3180,
        roofSquares: 32,
        estimatedReroofCost: 24800,
        insuranceCarrier: 'Tower Hill Insurance',
        marketValueNow: 785000,
      },
      status: 'pending',
      outcome: '',
      notes: 'Creased tabs on SW slope, lifted ridge caps after recent wind advisory.',
      callbackAt: '',
      appointmentAt: '',
      attempts: 0,
      claimedBy: '',
      createdBy: GUEST_UID,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'guest_cnt_2',
      listId,
      name: 'Carlos & Sofia Mendez',
      phone: '+1 (407) 555-0188',
      email: 'cmendez@example.com',
      address: '1422 Delaney Ave, Orlando, FL 32806',
      lat: 28.5238,
      lng: -81.3752,
      property: {
        county: 'Orange County',
        subdivision: 'Delaney Park',
        roofCondition: 'aging',
        roofMaterial: 'Concrete Tile',
        roofAgeYears: 16,
        roofSqft: 2850,
        roofSquares: 29,
        estimatedReroofCost: 31200,
        insuranceCarrier: 'Citizens Property Insurance',
        marketValueNow: 690000,
      },
      status: 'callback',
      outcome: 'callback',
      notes: 'Requested evening callback after reviewing insurance renewal notice.',
      callbackAt: cbIso,
      appointmentAt: '',
      attempts: 1,
      claimedBy: GUEST_UID,
      createdBy: GUEST_UID,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'guest_cnt_3',
      listId,
      name: 'Daniel & Priya Nair',
      phone: '+1 (305) 555-0163',
      email: 'pnair@example.com',
      address: '6840 SW 82nd St, Miami, FL 33143',
      lat: 25.6947,
      lng: -80.3041,
      property: {
        county: 'Miami-Dade County',
        subdivision: 'South Miami',
        roofCondition: 'needs_replacement',
        roofMaterial: 'Spanish Barrel Tile',
        roofAgeYears: 22,
        roofSqft: 3420,
        roofSquares: 34,
        estimatedReroofCost: 38900,
        insuranceCarrier: 'Universal Property',
        marketValueNow: 940000,
      },
      status: 'completed',
      outcome: 'appointment',
      notes: 'Booked full roof inspection and wind mitigation evaluation.',
      callbackAt: '',
      appointmentAt: soonIso,
      attempts: 1,
      claimedBy: GUEST_UID,
      createdBy: GUEST_UID,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const leads: Lead[] = [
    {
      id: 'guest_lead_1',
      contactId: 'guest_cnt_1',
      listId,
      listName: 'Florida Storm Corridor (Guest)',
      name: 'Robert & Linda Callahan',
      phone: '+1 (813) 555-0142',
      email: 'rcallahan@example.com',
      address: '4120 W Bay to Bay Blvd, Tampa, FL 33629',
      lat: 27.9125,
      lng: -82.5129,
      property: contacts[0].property,
      status: 'appointment',
      outcome: 'appointment',
      notes: 'Storm wind damage inspection scheduled with homeowner.',
      callbackAt: '',
      appointmentAt: soonIso,
      agentId: GUEST_UID,
      agentName: GUEST_PROFILE.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'guest_lead_2',
      contactId: 'guest_cnt_2',
      listId,
      listName: 'Florida Storm Corridor (Guest)',
      name: 'Carlos & Sofia Mendez',
      phone: '+1 (407) 555-0188',
      email: 'cmendez@example.com',
      address: '1422 Delaney Ave, Orlando, FL 32806',
      lat: 28.5238,
      lng: -81.3752,
      property: contacts[1].property,
      status: 'callback',
      outcome: 'callback',
      notes: 'Follow up with tile roof replacement estimate options.',
      callbackAt: cbIso,
      appointmentAt: '',
      agentId: GUEST_UID,
      agentName: GUEST_PROFILE.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'guest_lead_3',
      contactId: 'guest_cnt_3',
      listId,
      listName: 'Florida Storm Corridor (Guest)',
      name: 'Daniel & Priya Nair',
      phone: '+1 (305) 555-0163',
      email: 'pnair@example.com',
      address: '6840 SW 82nd St, Miami, FL 33143',
      lat: 25.6947,
      lng: -80.3041,
      property: contacts[2].property,
      status: 'won',
      outcome: 'appointment',
      notes: 'Approved full tile re-roof scope and deposit schedule.',
      callbackAt: '',
      appointmentAt: soonIso,
      agentId: GUEST_UID,
      agentName: GUEST_PROFILE.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const estimates: Estimate[] = [
    {
      id: 'guest_est_1',
      leadId: 'guest_lead_1',
      leadName: 'Robert & Linda Callahan',
      address: '4120 W Bay to Bay Blvd, Tampa, FL 33629',
      tradeId: 'roofing_solar',
      title: 'Architectural Shingle Re-Roof — 32 Squares',
      lineItems: [
        { description: 'Tear-off & disposal of existing shingles', qty: 32, unit: 'SQ', unitPrice: 120 },
        { description: 'Synthetic underlayment & peel-and-stick barrier', qty: 32, unit: 'SQ', unitPrice: 95 },
        { description: 'Architectural shingle installation (HVHZ rated)', qty: 32, unit: 'SQ', unitPrice: 460 },
      ],
      subtotal: 21600,
      taxRate: 7,
      total: 23112,
      depositAmount: 4500,
      depositPaid: false,
      status: 'sent',
      notes: 'Guest sample proposal stored locally in your browser.',
      signedBy: '',
      signedAt: '',
      createdBy: GUEST_UID,
      createdByName: GUEST_PROFILE.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const jobs: Job[] = [
    {
      id: 'guest_job_1',
      leadId: 'guest_lead_3',
      estimateId: 'guest_est_1',
      customerName: 'Daniel & Priya Nair',
      address: '6840 SW 82nd St, Miami, FL 33143',
      tradeId: 'roofing_solar',
      title: 'Spanish Barrel Tile Re-Roof',
      stage: 'in_progress',
      scheduledDate: soonIso.slice(0, 10),
      assignedToName: 'Crew Alpha',
      crewNotes: 'Material drop completed. Dry-in inspection passed.',
      jobValue: 38900,
      commissionRate: 10,
      commissionAmount: 3890,
      paymentStatus: 'deposit_paid',
      progressPct: 60,
      createdBy: GUEST_UID,
      createdByName: GUEST_PROFILE.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const calls: CallLog[] = [
    {
      id: 'guest_call_1',
      listId,
      listName: 'Florida Storm Corridor (Guest)',
      contactId: 'guest_cnt_3',
      contactName: 'Daniel & Priya Nair',
      to: '+1 (305) 555-0163',
      from: '+1 (813) 555-0194',
      agentId: GUEST_UID,
      agentName: GUEST_PROFILE.name,
      status: 'completed',
      duration: 245,
      outcome: 'appointment',
      notes: 'Confirmed roof inspection window and insurance carrier details.',
      callbackAt: '',
      appointmentAt: soonIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return {
    lists: [
      {
        id: listId,
        name: 'Florida Storm Corridor (Guest)',
        fileName: 'florida_storm_guest_demo.csv',
        createdBy: GUEST_UID,
        createdByName: GUEST_PROFILE.name,
        assignedTo: [GUEST_UID],
        totalCount: contacts.length,
        pendingCount: 1,
        inProgressCount: 0,
        callbackCount: 1,
        completedCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    contacts: { [listId]: contacts },
    calls,
    leads,
    attachments: [],
    teamUsers: [{ ...GUEST_PROFILE, createdAt: nowIso, updatedAt: nowIso }],
    settings: {
      aiProvider: 'gemini_conversational',
      defaultCallerId: '+1 (813) 555-0194',
      callerIds: ['+1 (813) 555-0194', '+1 (407) 555-0148'],
      tradeId: 'roofing_solar',
      companyName: 'Renova Restoration & Roofing',
      compliance: DEFAULT_GUEST_COMPLIANCE,
      updatedBy: GUEST_UID,
      updatedAt: nowIso,
    },
    smsCampaigns: [],
    smsMessages: {},
    smsTemplates: [
      {
        id: 'guest_tpl_1',
        name: 'Storm Inspection Follow-Up',
        category: 'storm_alert',
        body: 'Hi {{name}}, this is Renova Restoration & Roofing checking in after recent wind alerts in your neighborhood. Reply STOP to opt out.',
        createdBy: GUEST_UID,
        createdByName: GUEST_PROFILE.name,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    estimates,
    jobs,
    agentPresence: [
      {
        uid: GUEST_UID,
        name: GUEST_PROFILE.name,
        role: 'admin',
        status: 'available',
        activeCallId: '',
        activeContactName: '',
        activePhone: '',
        activeListName: '',
        activeLineCount: 0,
        dialMode: '',
        updatedAt: nowIso,
      },
    ],
    scrapedPermits: [],
  };
}

export function loadGuestStore(): GuestStore {
  if (memoryStore) return memoryStore;
  if (hasLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(GUEST_STORE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GuestStore>;
        if (parsed && Array.isArray(parsed.leads) && Array.isArray(parsed.lists)) {
          const seeded = createSeededGuestStore();
          memoryStore = {
            ...seeded,
            ...parsed,
            contacts: parsed.contacts && typeof parsed.contacts === 'object' ? parsed.contacts : seeded.contacts,
            smsMessages:
              parsed.smsMessages && typeof parsed.smsMessages === 'object'
                ? parsed.smsMessages
                : seeded.smsMessages,
            settings: parsed.settings ? { ...seeded.settings, ...parsed.settings } : seeded.settings,
          };
          return memoryStore;
        }
      }
    } catch {
      // fall through to seed
    }
  }
  memoryStore = createSeededGuestStore();
  saveGuestStore(memoryStore);
  return memoryStore;
}

export function saveGuestStore(store: GuestStore): void {
  memoryStore = store;
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(GUEST_STORE_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // keep in-memory copy
    }
  }
}

export function clearGuestSession(): void {
  setGuestModeActive(false);
  memoryStore = null;
}

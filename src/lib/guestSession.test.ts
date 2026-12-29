import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearGuestSession,
  createSeededGuestStore,
  GUEST_PROFILE,
  GUEST_UID,
  isGuestModeActive,
  isGuestProfile,
  loadGuestStore,
  saveGuestStore,
  setGuestModeActive,
} from './guestSession';

test('guest mode flag toggles cleanly and clears on sign out', () => {
  clearGuestSession();
  assert.equal(isGuestModeActive(), false);
  setGuestModeActive(true);
  assert.equal(isGuestModeActive(), true);
  clearGuestSession();
  assert.equal(isGuestModeActive(), false);
});

test('isGuestProfile matches only the dedicated guest uid', () => {
  assert.equal(isGuestProfile(GUEST_PROFILE), true);
  assert.equal(isGuestProfile({ uid: GUEST_UID }), true);
  assert.equal(isGuestProfile({ uid: 'real_firebase_uid' }), false);
  assert.equal(isGuestProfile(null), false);
});

test('seeded guest store includes consistent local workspace records', () => {
  const store = createSeededGuestStore();
  assert.equal(store.lists.length, 1);
  assert.ok(store.leads.length >= 3);
  assert.ok(store.estimates.length >= 1);
  assert.ok(store.jobs.length >= 1);
  assert.equal(store.contacts[store.lists[0].id]?.length, store.lists[0].totalCount);
  assert.equal(store.teamUsers[0].uid, GUEST_UID);
});

test('guest store mutations persist in memory across loads', () => {
  clearGuestSession();
  const store = loadGuestStore();
  const initialCount = store.leads.length;
  store.leads.unshift({
    id: 'guest_lead_custom',
    contactId: 'cnt_custom',
    listId: 'map_direct',
    listName: 'Manual Entry',
    name: 'Test Guest Lead',
    phone: '+1 (813) 555-0199',
    email: 'test@example.com',
    address: '100 Main St, Tampa, FL',
    status: 'new',
    outcome: 'interested',
    notes: 'Local note',
    callbackAt: '',
    appointmentAt: '',
    agentId: GUEST_UID,
    agentName: GUEST_PROFILE.name,
  });
  saveGuestStore(store);

  const reloaded = loadGuestStore();
  assert.equal(reloaded.leads.length, initialCount + 1);
  assert.equal(reloaded.leads[0].id, 'guest_lead_custom');
  clearGuestSession();
});

import test from 'node:test';
import assert from 'node:assert';
import { UserStore } from '../src/userStore.js';
import { isAdminEmail } from '../src/firebaseAuth.js';

test('isAdminEmail only grants admin to main user email', () => {
  assert.strictEqual(isAdminEmail('shantanu.gilbile2003@gmail.com'), true);
  assert.strictEqual(isAdminEmail('SHANTANU.GILBILE2003@GMAIL.COM'), true);
  assert.strictEqual(isAdminEmail('someoneelse@gmail.com'), false);
  assert.strictEqual(isAdminEmail(''), false);
});

test('UserStore initializes new users with 10,000 default coins and supports admin coin adjustments', async () => {
  const store = new UserStore();
  // Prevent reading/writing disk during test by pre-marking loaded and stubbing saveLocal
  store.loaded = true;
  store.saveLocal = () => {};

  const adminUser = await store.getOrCreateUser({
    uid: 'uid_admin_1',
    email: 'shantanu.gilbile2003@gmail.com',
    name: 'Shantanu'
  });
  assert.strictEqual(adminUser.chips, 10000);
  assert.strictEqual(adminUser.isAdmin, true);

  const player = await store.getOrCreateUser({
    uid: 'uid_player_1',
    email: 'friend@gmail.com',
    name: 'Friend'
  });
  assert.strictEqual(player.chips, 10000);
  assert.strictEqual(player.isAdmin, false);

  // Admin adds 5,000 coins
  const added = await store.adjustChips('uid_player_1', 5000, 'add');
  assert.strictEqual(added.chips, 15000);

  // Admin sets exact balance to 25,000
  const setRes = await store.adjustChips('uid_player_1', 25000, 'set');
  assert.strictEqual(setRes.chips, 25000);
});

test('UserStore transferChips deducts from lender and adds to requester atomically', async () => {
  const store = new UserStore();
  store.loaded = true;
  store.saveLocal = () => {};

  await store.getOrCreateUser({ uid: 'lender', email: 'lender@gmail.com', name: 'Lender' });
  await store.getOrCreateUser({ uid: 'borrower', email: 'borrower@gmail.com', name: 'Borrower' });

  // Valid transfer of 3,500
  const res = await store.transferChips('lender', 'borrower', 3500);
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.sender.chips, 6500);
  assert.strictEqual(res.receiver.chips, 13500);

  // Reject transfer exceeding lender balance
  const failRes = await store.transferChips('lender', 'borrower', 9000);
  assert.strictEqual(failRes.success, false);
  assert.strictEqual((await store.getUser('lender')).chips, 6500);
  assert.strictEqual((await store.getUser('borrower')).chips, 13500);

  // Reject self transfer
  const selfRes = await store.transferChips('lender', 'lender', 100);
  assert.strictEqual(selfRes.success, false);
});

test('UserStore updateProfile validates and stores customPhoto safely', async () => {
  const store = new UserStore();
  store.loaded = true;
  store.saveLocal = () => {};

  await store.getOrCreateUser({
    uid: 'u1',
    email: 'u1@gmail.com',
    name: 'User One',
    photoURL: 'https://lh3.googleusercontent.com/a/photo'
  });

  const validImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const res1 = await store.updateProfile('u1', { name: 'User One', avatar: '🦁', customPhoto: validImg });
  assert.strictEqual(res1.customPhoto, validImg);

  // Reject non-image payload
  const resBad = await store.updateProfile('u1', { name: 'User One', avatar: '🦁', customPhoto: 'javascript:alert(1)' });
  assert.strictEqual(resBad.customPhoto, validImg, 'Invalid customPhoto must be ignored');

  // Clear customPhoto when null passed
  const resClear = await store.updateProfile('u1', { name: 'User One', avatar: '🦁', customPhoto: null });
  assert.strictEqual(resClear.customPhoto, null);
});

test('UserStore toggleLoanBlock blocks and unblocks loan senders cleanly', async () => {
  const store = new UserStore();
  store.loaded = true;
  store.saveLocal = () => {};

  await store.getOrCreateUser({ uid: 'target', email: 't@gmail.com', name: 'Target' });
  await store.getOrCreateUser({ uid: 'spammer', email: 's@gmail.com', name: 'Spammer' });

  const blocked = await store.toggleLoanBlock('target', 'spammer', true);
  assert.deepStrictEqual(blocked.blockedLoanFrom, ['spammer']);

  // Deduplication check
  const blockedAgain = await store.toggleLoanBlock('target', 'spammer', true);
  assert.deepStrictEqual(blockedAgain.blockedLoanFrom, ['spammer']);

  const unblocked = await store.toggleLoanBlock('target', 'spammer', false);
  assert.deepStrictEqual(unblocked.blockedLoanFrom, []);
});

test('UserStore manages topup QR config cleanly with validation', async () => {
  const store = new UserStore();
  store.settingsLoaded = true;
  store.saveSettingsLocal = () => {};

  const initial = await store.getTopupConfig();
  assert.strictEqual(initial.qrImage, null);
  assert.strictEqual(initial.coinsPerRupee, 1000);
  assert.strictEqual(initial.payeeName, 'Shantanu');

  const invalidRes = await store.setTopupQr('javascript:alert(1)');
  assert.strictEqual(invalidRes.success, false);

  const validQr = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const okRes = await store.setTopupQr(validQr);
  assert.strictEqual(okRes.success, true);
  assert.strictEqual(okRes.config.qrImage, validQr);
  assert.strictEqual(okRes.config.coinsPerRupee, 1000);
  assert.strictEqual(okRes.config.payeeName, 'Shantanu');

  const clearRes = await store.setTopupQr(null);
  assert.strictEqual(clearRes.success, true);
  assert.strictEqual((await store.getTopupConfig()).qrImage, null);
});

test('UserStore setTopupBlocked toggles top-up request blocking cleanly', async () => {
  const store = new UserStore();
  store.loaded = true;
  store.saveLocal = () => {};

  const player = await store.getOrCreateUser({ uid: 'u_topup_1', email: 'p1@gmail.com', name: 'Player 1' });
  assert.strictEqual(player.topupBlocked, false);

  const blocked = await store.setTopupBlocked('u_topup_1', true);
  assert.strictEqual(blocked.topupBlocked, true);

  const unblocked = await store.setTopupBlocked('u_topup_1', false);
  assert.strictEqual(unblocked.topupBlocked, false);
});

test('UserStore exportSnapshot and importSnapshot preserve player balances and QR cleanly', async () => {
  const store1 = new UserStore();
  store1.loaded = true;
  store1.settingsLoaded = true;
  store1.saveLocal = () => {};
  store1.saveSettingsLocal = () => {};

  await store1.getOrCreateUser({ uid: 'u_keep', email: 'keep@gmail.com', name: 'Keeper' });
  await store1.adjustChips('u_keep', 42500, 'set');
  await store1.setTopupBlocked('u_keep', true);
  const sampleQr = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  await store1.setTopupQr(sampleQr);

  const snapshot = await store1.exportSnapshot();

  // Simulate fresh server container after deploy
  const store2 = new UserStore();
  store2.loaded = true;
  store2.settingsLoaded = true;
  store2.saveLocal = () => {};
  store2.saveSettingsLocal = () => {};

  const restoreRes = await store2.importSnapshot(snapshot);
  assert.strictEqual(restoreRes.success, true);
  assert.strictEqual(restoreRes.restoredUsers, 1);
  assert.strictEqual(restoreRes.restoredQr, true);

  const restoredUser = await store2.getUser('u_keep');
  assert.strictEqual(restoredUser.chips, 42500);
  assert.strictEqual(restoredUser.topupBlocked, true);
  assert.strictEqual((await store2.getTopupConfig()).qrImage, sampleQr);
});

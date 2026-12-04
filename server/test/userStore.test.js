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

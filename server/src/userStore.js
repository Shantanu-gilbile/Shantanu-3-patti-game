import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../../shared/bettingRules.js';
import { getFirestoreDb, hasFirestore, isAdminEmail } from './firebaseAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '../data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const AVATARS = ['🦁', '🐯', '🦊', '🐺', '🦅', '👑', '🃏', '🥷', '🚀', '💎'];
const DEFAULT_TOPUP_CONFIG = {
  qrImage: null,
  coinsPerRupee: 1000,
  payeeName: 'Shantanu',
  updatedAt: null
};

export class UserStore {
  constructor() {
    this.cache = new Map();
    this.loaded = false;
    this.topupConfig = null;
    this.settingsLoaded = false;
  }

  ensureLocalLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(USERS_FILE)) {
        const raw = fs.readFileSync(USERS_FILE, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        Object.entries(parsed).forEach(([uid, userData]) => {
          this.cache.set(uid, userData);
        });
      }
    } catch (err) {
      console.error('Failed to load local user store:', err.message);
    }
  }

  saveLocal() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const obj = Object.fromEntries(this.cache.entries());
      fs.writeFileSync(USERS_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save local user store:', err.message);
    }
  }

  async persistUser(user) {
    this.cache.set(user.uid, user);
    if (hasFirestore()) {
      const db = getFirestoreDb();
      await db.collection('users').doc(user.uid).set(user, { merge: true });
    } else {
      this.ensureLocalLoaded();
      this.saveLocal();
    }
    return user;
  }

  async getUser(uid) {
    if (!uid) return null;
    if (this.cache.has(uid)) {
      return this.cache.get(uid);
    }

    if (hasFirestore()) {
      const db = getFirestoreDb();
      const snap = await db.collection('users').doc(uid).get();
      if (snap.exists) {
        const data = snap.data();
        this.cache.set(uid, data);
        return data;
      }
      return null;
    }

    this.ensureLocalLoaded();
    return this.cache.get(uid) || null;
  }

  async getOrCreateUser({ uid, email, name, photoURL }) {
    const existing = await this.getUser(uid);
    const now = Date.now();

    if (existing) {
      const updated = {
        ...existing,
        email: email || existing.email,
        photoURL: photoURL || existing.photoURL || null,
        isAdmin: isAdminEmail(email || existing.email),
        lastSeenAt: now
      };
      return this.persistUser(updated);
    }

    const avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
    const newUser = {
      uid,
      email: email || '',
      name: (name || (email ? email.split('@')[0] : 'Player')).slice(0, 20),
      avatar,
      photoURL: photoURL || null,
      chips: DEFAULT_CONFIG.startingChips, // 10,000 coins default
      isAdmin: isAdminEmail(email),
      blockedLoanFrom: [],
      topupBlocked: false,
      lastTopupDate: null,
      createdAt: now,
      lastSeenAt: now
    };

    return this.persistUser(newUser);
  }

  async updateProfile(uid, { name, avatar, customPhoto }) {
    const user = await this.getUser(uid);
    if (!user) return null;

    const cleanName = typeof name === 'string' && name.trim().length >= 2
      ? name.trim().slice(0, 20)
      : user.name;

    let nextCustomPhoto = user.customPhoto || null;
    if (customPhoto === null) {
      nextCustomPhoto = null;
    } else if (typeof customPhoto === 'string') {
      const isValidDataImg =
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(customPhoto) &&
        customPhoto.length <= 150000;
      const isGooglePhoto = Boolean(user.photoURL && customPhoto === user.photoURL);
      if (isValidDataImg || isGooglePhoto) {
        nextCustomPhoto = customPhoto;
      }
    }

    const updated = {
      ...user,
      name: cleanName,
      avatar: avatar || user.avatar,
      customPhoto: nextCustomPhoto,
      updatedAt: Date.now()
    };

    return this.persistUser(updated);
  }

  async setChips(uid, newChips) {
    const user = await this.getUser(uid);
    if (!user) return null;

    const clamped = Math.max(0, Math.floor(Number(newChips) || 0));
    const updated = {
      ...user,
      chips: clamped,
      updatedAt: Date.now()
    };

    return this.persistUser(updated);
  }

  async adjustChips(uid, amount, mode = 'add') {
    const user = await this.getUser(uid);
    if (!user) return null;

    const numeric = Math.floor(Number(amount) || 0);
    const targetChips = mode === 'set'
      ? Math.max(0, numeric)
      : Math.max(0, (user.chips || 0) + numeric);

    return this.setChips(uid, targetChips);
  }

  async transferChips(fromUid, toUid, amount) {
    const num = Math.floor(Number(amount));
    if (!fromUid || !toUid || fromUid === toUid) {
      return { success: false, reason: 'Invalid transfer accounts.' };
    }
    if (!Number.isFinite(num) || num <= 0) {
      return { success: false, reason: 'Amount must be greater than 0.' };
    }

    const sender = await this.getUser(fromUid);
    const receiver = await this.getUser(toUid);
    if (!sender || !receiver) {
      return { success: false, reason: 'Player account not found.' };
    }
    if ((sender.chips || 0) < num) {
      return { success: false, reason: 'Insufficient coins to complete this transfer.' };
    }

    const updatedSender = await this.setChips(fromUid, sender.chips - num);
    const updatedReceiver = await this.setChips(toUid, (receiver.chips || 0) + num);
    return {
      success: true,
      amount: num,
      sender: updatedSender,
      receiver: updatedReceiver
    };
  }

  async toggleLoanBlock(uid, targetUid, blocked) {
    if (!uid || !targetUid || uid === targetUid) return null;
    const user = await this.getUser(uid);
    if (!user) return null;

    const current = new Set(Array.isArray(user.blockedLoanFrom) ? user.blockedLoanFrom : []);
    if (blocked) {
      current.add(targetUid);
    } else {
      current.delete(targetUid);
    }

    const updated = {
      ...user,
      blockedLoanFrom: Array.from(current),
      updatedAt: Date.now()
    };
    return this.persistUser(updated);
  }

  async setTopupBlocked(uid, blocked) {
    if (!uid) return null;
    const user = await this.getUser(uid);
    if (!user) return null;

    const updated = {
      ...user,
      topupBlocked: Boolean(blocked),
      updatedAt: Date.now()
    };
    return this.persistUser(updated);
  }

  async claimDailyTopup(uid) {
    const user = await this.getUser(uid);
    if (!user) return { success: false, reason: 'User not found' };

    const today = new Date().toDateString();
    if (user.lastTopupDate === today && user.chips >= 2000) {
      return { success: false, reason: 'Daily top-up already claimed today.' };
    }
    if (user.chips >= 2000) {
      return { success: false, reason: 'Top-up is available when chips are below 2,000.' };
    }

    const updated = {
      ...user,
      chips: user.chips + DEFAULT_CONFIG.dailyTopupChips,
      lastTopupDate: today,
      updatedAt: Date.now()
    };
    await this.persistUser(updated);
    return { success: true, user: updated };
  }

  async listAllUsers() {
    if (hasFirestore()) {
      const db = getFirestoreDb();
      const snap = await db.collection('users').get();
      const list = [];
      snap.forEach((doc) => {
        const data = doc.data();
        this.cache.set(data.uid, data);
        list.push(data);
      });
      return list.sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
    }

    this.ensureLocalLoaded();
    return Array.from(this.cache.values()).sort((a, b) => (b.lastSeenAt || 0) - (a.lastSeenAt || 0));
  }

  saveSettingsLocal(config) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      let existing = {};
      if (fs.existsSync(SETTINGS_FILE)) {
        existing = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8') || '{}');
      }
      existing.topup = config;
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(existing, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save local settings:', err.message);
    }
  }

  async getTopupConfig() {
    if (this.topupConfig) {
      return this.topupConfig;
    }

    if (hasFirestore()) {
      const db = getFirestoreDb();
      const snap = await db.collection('app_settings').doc('topup').get();
      if (snap.exists) {
        this.topupConfig = { ...DEFAULT_TOPUP_CONFIG, ...snap.data() };
        return this.topupConfig;
      }
      this.topupConfig = { ...DEFAULT_TOPUP_CONFIG };
      return this.topupConfig;
    }

    if (!this.settingsLoaded) {
      this.settingsLoaded = true;
      try {
        if (fs.existsSync(SETTINGS_FILE)) {
          const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8') || '{}');
          if (parsed.topup) {
            this.topupConfig = { ...DEFAULT_TOPUP_CONFIG, ...parsed.topup };
            return this.topupConfig;
          }
        }
      } catch (err) {
        console.error('Failed to load local settings:', err.message);
      }
    }

    this.topupConfig = { ...DEFAULT_TOPUP_CONFIG };
    return this.topupConfig;
  }

  async setTopupQr(qrImage) {
    let nextQr = null;
    if (qrImage !== null && qrImage !== '') {
      const isValidDataImg =
        typeof qrImage === 'string' &&
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(qrImage) &&
        qrImage.length <= 450000;
      if (!isValidDataImg) {
        return { success: false, reason: 'Invalid QR image format or file too large (max ~330KB).' };
      }
      nextQr = qrImage;
    }

    const updated = {
      qrImage: nextQr,
      coinsPerRupee: 1000,
      payeeName: 'Shantanu',
      updatedAt: Date.now()
    };
    this.topupConfig = updated;

    if (hasFirestore()) {
      const db = getFirestoreDb();
      await db.collection('app_settings').doc('topup').set(updated, { merge: true });
    } else {
      this.settingsLoaded = true;
      this.saveSettingsLocal(updated);
    }

    return { success: true, config: updated };
  }

  async exportSnapshot() {
    const users = await this.listAllUsers();
    const topup = await this.getTopupConfig();
    return {
      exportedAt: new Date().toISOString(),
      users,
      topup
    };
  }

  async importSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
      return { success: false, reason: 'Invalid backup file.' };
    }

    const rawUsers = Array.isArray(snapshot.users)
      ? snapshot.users
      : snapshot.users && typeof snapshot.users === 'object'
      ? Object.values(snapshot.users)
      : [];

    let restoredUsers = 0;
    for (const item of rawUsers) {
      if (!item || typeof item.uid !== 'string' || !item.uid.trim()) continue;
      const uid = item.uid.trim();
      const existing = await this.getUser(uid);
      const safeChips = Math.max(0, Math.floor(Number(item.chips) || 0));

      const merged = {
        ...(existing || {}),
        uid,
        email: typeof item.email === 'string' ? item.email : existing?.email || '',
        name: typeof item.name === 'string' ? item.name.slice(0, 20) : existing?.name || 'Player',
        avatar: item.avatar || existing?.avatar || '🦁',
        photoURL: item.photoURL ?? existing?.photoURL ?? null,
        customPhoto: item.customPhoto ?? existing?.customPhoto ?? null,
        chips: safeChips,
        isAdmin: isAdminEmail(item.email || existing?.email),
        blockedLoanFrom: Array.isArray(item.blockedLoanFrom)
          ? item.blockedLoanFrom
          : existing?.blockedLoanFrom || [],
        topupBlocked: Boolean(item.topupBlocked),
        lastTopupDate: item.lastTopupDate ?? existing?.lastTopupDate ?? null,
        createdAt: item.createdAt || existing?.createdAt || Date.now(),
        lastSeenAt: item.lastSeenAt || existing?.lastSeenAt || Date.now(),
        updatedAt: Date.now()
      };

      await this.persistUser(merged);
      restoredUsers += 1;
    }

    let restoredQr = false;
    if (snapshot.topup && snapshot.topup.qrImage) {
      const qrRes = await this.setTopupQr(snapshot.topup.qrImage);
      restoredQr = Boolean(qrRes.success);
    }

    return { success: true, restoredUsers, restoredQr };
  }
}

export const userStore = new UserStore();

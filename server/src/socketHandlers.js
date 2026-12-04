import crypto from 'node:crypto';
import { verifyFirebaseToken, isAdminEmail, getPersistenceStatus } from './firebaseAuth.js';
import { userStore } from './userStore.js';

/**
 * Rate Limiter for Socket events to prevent spam / DoS
 */
export class RateLimiter {
  constructor(maxPerWindow = 15, windowMs = 1000) {
    this.maxPerWindow = maxPerWindow;
    this.windowMs = windowMs;
    this.clients = new Map();
  }

  isAllowed(socketId) {
    const now = Date.now();
    const client = this.clients.get(socketId) || { count: 0, startTime: now };

    if (now - client.startTime > this.windowMs) {
      client.count = 1;
      client.startTime = now;
      this.clients.set(socketId, client);
      return true;
    }

    client.count += 1;
    this.clients.set(socketId, client);
    return client.count <= this.maxPerWindow;
  }

  remove(socketId) {
    this.clients.delete(socketId);
  }
}

export function registerSocketHandlers(io, roomManager) {
  const rateLimiter = new RateLimiter(20, 1000);
  const onlineUsers = new Map(); // uid -> count of active sockets
  const pendingLoanRequests = new Map(); // requestId -> { id, fromUid, ... }
  const pendingTopupClaims = new Map(); // requestId -> { id, uid, name, email, rupees, coins, note, createdAt }

  // Authenticate every socket connection via Firebase Google ID token
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const authUser = await verifyFirebaseToken(token);
      const profile = await userStore.getOrCreateUser(authUser);

      socket.authUser = authUser;
      socket.userId = authUser.uid;
      socket.userProfile = profile;
      next();
    } catch (err) {
      next(new Error(err.message || 'Authentication failed'));
    }
  });

  const buildAdminUserList = async () => {
    const allUsers = await userStore.listAllUsers();
    return allUsers.map((u) => ({
      uid: u.uid,
      email: u.email,
      name: u.name,
      avatar: u.avatar,
      photoURL: u.photoURL || null,
      customPhoto: u.customPhoto || null,
      chips: u.chips ?? 0,
      isAdmin: isAdminEmail(u.email),
      isTopupBlocked: Boolean(u.topupBlocked),
      isOnline: (onlineUsers.get(u.uid) || 0) > 0,
      inRoomId: roomManager.getUserRoomId(u.uid),
      lastSeenAt: u.lastSeenAt || 0
    }));
  };

  io.on('connection', async (socket) => {
    const uid = socket.userId;
    onlineUsers.set(uid, (onlineUsers.get(uid) || 0) + 1);
    socket.join(`user:${uid}`);

    // Send verified profile + server-authoritative chip balance + top-up QR config
    const latestProfile = await userStore.getUser(uid);
    socket.emit('auth:profile', latestProfile);
    socket.emit('topup:config', await userStore.getTopupConfig());

    if (isAdminEmail(socket.authUser?.email)) {
      socket.join('admins');
      socket.emit('admin:topup_requests', Array.from(pendingTopupClaims.values()));
      socket.emit('admin:persistence_status', getPersistenceStatus());
    }

    // Rate limiting middleware per socket event
    socket.use(([event, ...args], next) => {
      if (!rateLimiter.isAllowed(socket.id)) {
        return next(new Error('Rate limit exceeded. Please slow down.'));
      }
      next();
    });

    socket.on('error', (err) => {
      socket.emit('game:error', { message: err.message });
    });

    // 0. User Profile & Top-Up
    socket.on('user:get_profile', async () => {
      const profile = await userStore.getUser(uid);
      if (profile) socket.emit('auth:profile', profile);
    });

    socket.on('user:update_profile', async ({ name, avatar, customPhoto }) => {
      const updated = await userStore.updateProfile(uid, { name, avatar, customPhoto });
      if (!updated) return;
      io.to(`user:${uid}`).emit('auth:profile', updated);
      roomManager.syncUserProfileInRooms(uid, {
        name: updated.name,
        avatar: updated.avatar,
        customPhoto: updated.customPhoto || null
      });
    });

    socket.on('user:claim_topup', async () => {
      const res = await userStore.claimDailyTopup(uid);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      io.to(`user:${uid}`).emit('auth:profile', res.user);
      roomManager.syncUserChipsInRooms(uid, res.user.chips);
    });

    socket.on('topup:get_config', async () => {
      socket.emit('topup:config', await userStore.getTopupConfig());
    });

    socket.on('topup:submit_payment', async ({ rupees, note }) => {
      const numRupees = Math.floor(Number(rupees));
      if (!Number.isFinite(numRupees) || numRupees <= 0 || numRupees > 100000) {
        return socket.emit('game:error', { message: 'Please enter a valid rupee amount (₹1 - ₹1,00,000).' });
      }

      const profile = await userStore.getUser(uid);
      if (!profile) {
        return socket.emit('game:error', { message: 'User profile not found.' });
      }
      if (profile.topupBlocked) {
        return socket.emit('game:error', {
          message: 'Shantanu has blocked top-up requests from your account.'
        });
      }
      for (const existing of pendingTopupClaims.values()) {
        if (existing.uid === uid) {
          return socket.emit('game:error', {
            message: 'You already have a pending top-up request waiting for Shantanu.'
          });
        }
      }

      const config = await userStore.getTopupConfig();
      const coins = numRupees * (config.coinsPerRupee || 1000);
      const claim = {
        id: crypto.randomUUID(),
        uid,
        name: profile.name,
        email: profile.email,
        avatar: profile.avatar,
        customPhoto: profile.customPhoto || null,
        photoURL: profile.photoURL || null,
        rupees: numRupees,
        coins,
        note: typeof note === 'string' ? note.trim().slice(0, 60) : '',
        createdAt: Date.now()
      };

      pendingTopupClaims.set(claim.id, claim);
      io.to('admins').emit('admin:topup_requests', Array.from(pendingTopupClaims.values()));
      io.to('admins').emit('admin:new_topup_claim', claim);
      socket.emit('topup:request_sent', {
        message: `Notified Shantanu! Request for 🪙 ${coins.toLocaleString()} coins (₹${numRupees}) sent.`
      });
    });

    // 1. Lobby: List public rooms
    socket.on('lobby:get_rooms', () => {
      socket.emit('lobby:room_list', roomManager.getPublicRooms());
    });

    // 2. Lobby: Create Room (authoritative player profile & chips from server userStore)
    socket.on('room:create', async ({ name, isPrivate, config, botCount = 0, autoStart = false }) => {
      try {
        const profile = await userStore.getUser(uid);
        if (!profile) {
          return socket.emit('game:error', { message: 'User profile not found' });
        }

        const room = roomManager.createRoom(name, !!isPrivate, config);
        roomManager.joinRoom(room.id, {
          id: uid,
          name: profile.name,
          avatar: profile.avatar,
          photoURL: profile.photoURL,
          customPhoto: profile.customPhoto || null,
          chips: profile.chips,
          socketId: socket.id
        });

        const clampedBots = Math.min(Math.max(Math.floor(Number(botCount) || 0), 0), 5);
        for (let i = 0; i < clampedBots; i++) {
          room.addBot();
        }

        if (autoStart && clampedBots >= 1) {
          room.startRound();
        }

        socket.join(room.id);
        socket.emit('room:created', { roomId: room.id });
        roomManager.broadcastRoom(room.id, 'game:state');
        io.emit('lobby:room_list', roomManager.getPublicRooms());
      } catch (err) {
        socket.emit('game:error', { message: err.message });
      }
    });

    socket.on('room:add_bot', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;
      if (room.hostId !== uid) {
        return socket.emit('game:error', { message: 'Only the host can add bots.' });
      }
      const res = room.addBot();
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
      io.emit('lobby:room_list', roomManager.getPublicRooms());
    });

    socket.on('room:remove_bot', async ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;
      if (room.hostId !== uid) {
        return socket.emit('game:error', { message: 'Only the host can remove bots.' });
      }
      const res = room.removeBot();
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      // If all bots were removed, restore humans' real balances from userStore
      if (!room.isPracticeMode()) {
        for (const p of room.players) {
          if (!p.isBot) {
            const realUser = await userStore.getUser(p.id);
            if (realUser) {
              room.setPlayerChips(p.id, realUser.chips);
            }
          }
        }
      }
      roomManager.broadcastRoom(room.id, 'game:state');
      io.emit('lobby:room_list', roomManager.getPublicRooms());
    });

    // 3. Lobby: Join Room
    socket.on('room:join', async ({ roomId }) => {
      try {
        if (!roomId) {
          return socket.emit('game:error', { message: 'Room ID is required' });
        }

        const room = roomManager.getRoom(roomId);
        if (!room) {
          return socket.emit('game:error', { message: 'Room not found or expired' });
        }

        const profile = await userStore.getUser(uid);
        if (!profile) {
          return socket.emit('game:error', { message: 'User profile not found' });
        }

        const joinRes = roomManager.joinRoom(roomId, {
          id: uid,
          name: profile.name,
          avatar: profile.avatar,
          photoURL: profile.photoURL,
          customPhoto: profile.customPhoto || null,
          chips: profile.chips,
          socketId: socket.id
        });

        if (!joinRes.success) {
          return socket.emit('game:error', { message: joinRes.reason || 'Failed to join room' });
        }

        socket.join(room.id);
        socket.emit('room:joined', { roomId: room.id, isReconnect: joinRes.isReconnect });
        roomManager.broadcastRoom(room.id, 'game:state');
        io.emit('lobby:room_list', roomManager.getPublicRooms());
      } catch (err) {
        socket.emit('game:error', { message: err.message });
      }
    });

    // 4. Ready / Start / Restart / Kick
    socket.on('game:ready', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const ok = room.toggleReady(uid);
      if (ok) {
        roomManager.broadcastRoom(room.id, 'game:state');
      }
    });

    socket.on('game:start', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;
      if (room.hostId !== uid) {
        return socket.emit('game:error', { message: 'Only the host can start the game' });
      }

      const started = room.startRound();
      if (!started) {
        return socket.emit('game:error', { message: 'Cannot start game. Need at least 2 players with enough chips.' });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    socket.on('game:restart', ({ roomId, resetChips = false }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;
      if (room.hostId !== uid) {
        return socket.emit('game:error', { message: 'Only the host can restart the game' });
      }

      // Only allow resetting chips to 10k in practice mode; preserve real account chips otherwise
      const allowReset = Boolean(resetChips) && room.isPracticeMode();
      room.restartGame(allowReset);
      roomManager.broadcastRoom(room.id, 'game:state');
      io.emit('lobby:room_list', roomManager.getPublicRooms());
    });

    socket.on('room:kick', ({ roomId, targetPlayerId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room || room.hostId !== uid) return;

      const target = room.getPlayer(targetPlayerId);
      if (target && target.socketId) {
        io.to(target.socketId).emit('room:kicked', { message: 'You have been kicked by the host.' });
      }
      room.removePlayer(targetPlayerId);
      roomManager.playerToRoom.delete(targetPlayerId);
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    // 5. In-Game Player Actions (always bound to authenticated socket.userId)
    socket.on('action:see_cards', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const ok = room.playerSeeCards(uid);
      if (ok) {
        roomManager.broadcastRoom(room.id, 'game:state');
      }
    });

    socket.on('action:bet', ({ roomId, amount }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const res = room.playerBet(uid, Number(amount));
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    socket.on('action:pack', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const ok = room.playerPack(uid, false);
      if (ok) {
        roomManager.broadcastRoom(room.id, 'game:state');
      }
    });

    socket.on('action:show', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const res = room.playerShow(uid);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    socket.on('action:side_show_request', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const res = room.requestSideShow(uid);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    socket.on('action:side_show_response', ({ roomId, accepted }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const res = room.respondSideShow(uid, !!accepted);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      roomManager.broadcastRoom(room.id, 'game:state');
    });

    // 6. Chat and Quick Reactions
    socket.on('chat:send', async ({ roomId, message }) => {
      if (!roomId || !message || !message.trim()) return;
      const profile = await userStore.getUser(uid);
      const sanitized = message.trim().slice(0, 150);
      io.to(roomId).emit('chat:message', {
        id: Math.random().toString(36).substring(2, 9),
        sender: { id: uid, name: profile?.name || socket.authUser.name },
        message: sanitized,
        timestamp: Date.now()
      });
    });

    socket.on('chat:reaction', ({ roomId, emoji }) => {
      if (!roomId || !emoji) return;
      io.to(roomId).emit('chat:reaction', {
        playerId: uid,
        emoji,
        timestamp: Date.now()
      });
    });

    // 7. Admin-Only Coin Controls (shantanu.gilbile2003@gmail.com)
    socket.on('admin:get_users', async () => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }
      const list = await buildAdminUserList();
      socket.emit('admin:users_list', list);
      socket.emit('admin:persistence_status', getPersistenceStatus());
    });

    socket.on('admin:export_backup', async () => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }
      const snapshot = await userStore.exportSnapshot();
      socket.emit('admin:backup_data', snapshot);
    });

    socket.on('admin:import_backup', async ({ snapshot }) => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }
      const res = await userStore.importSnapshot(snapshot);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }

      // Sync restored balances and profiles to all connected players and rooms
      const allUsers = await userStore.listAllUsers();
      for (const u of allUsers) {
        roomManager.syncUserChipsInRooms(u.uid, u.chips);
        roomManager.syncUserProfileInRooms(u.uid, {
          name: u.name,
          avatar: u.avatar,
          customPhoto: u.customPhoto || null
        });
        io.to(`user:${u.uid}`).emit('auth:profile', u);
      }

      if (res.restoredQr) {
        io.emit('topup:config', await userStore.getTopupConfig());
      }

      const list = await buildAdminUserList();
      io.to('admins').emit('admin:users_list', list);
      socket.emit('admin:action_success', {
        message: `Restored ${res.restoredUsers} player account(s)${res.restoredQr ? ' + Top-Up QR' : ''}!`
      });
    });

    socket.on('admin:update_coins', async ({ targetUid, amount, mode = 'add' }) => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }

      const num = Math.floor(Number(amount));
      if (!targetUid || Number.isNaN(num) || num < 0) {
        return socket.emit('game:error', { message: 'Invalid coin amount.' });
      }

      const beforeUser = await userStore.getUser(targetUid);
      if (!beforeUser) {
        return socket.emit('game:error', { message: 'Target user not found.' });
      }

      const updated = await userStore.adjustChips(targetUid, num, mode === 'set' ? 'set' : 'add');
      if (!updated) return;

      // Sync live table state and all open tabs for target user
      roomManager.syncUserChipsInRooms(targetUid, updated.chips);
      io.to(`user:${targetUid}`).emit('auth:profile', updated);

      const delta = updated.chips - (beforeUser.chips || 0);
      if (delta !== 0) {
        io.to(`user:${targetUid}`).emit('admin:coins_received', {
          amount: delta,
          newBalance: updated.chips,
          message: delta > 0
            ? `Admin added 🪙 ${delta.toLocaleString()} coins to your account!`
            : `Admin updated your coin balance to 🪙 ${updated.chips.toLocaleString()}.`
        });
      }

      const list = await buildAdminUserList();
      socket.emit('admin:users_list', list);
      socket.emit('admin:action_success', {
        message: `Updated ${updated.name}'s balance to 🪙 ${updated.chips.toLocaleString()}`
      });
    });

    socket.on('admin:update_topup_qr', async ({ qrImage }) => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }

      const res = await userStore.setTopupQr(qrImage ?? null);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }

      io.emit('topup:config', res.config);
      socket.emit('admin:action_success', {
        message: res.config.qrImage ? 'Top-up payment QR updated!' : 'Top-up payment QR removed.'
      });
    });

    socket.on('admin:get_topup_requests', () => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }
      socket.emit('admin:topup_requests', Array.from(pendingTopupClaims.values()));
    });

    socket.on('admin:resolve_topup_request', async ({ requestId, approved, blockUser = false }) => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }

      const claim = pendingTopupClaims.get(requestId);
      if (!claim) {
        return socket.emit('game:error', { message: 'Top-up request already handled or expired.' });
      }

      pendingTopupClaims.delete(requestId);
      io.to('admins').emit('admin:topup_requests', Array.from(pendingTopupClaims.values()));

      if (!approved) {
        if (blockUser) {
          const updatedTarget = await userStore.setTopupBlocked(claim.uid, true);
          if (updatedTarget) {
            io.to(`user:${claim.uid}`).emit('auth:profile', updatedTarget);
            io.to('admins').emit('admin:users_list', await buildAdminUserList());
          }
        }
        io.to(`user:${claim.uid}`).emit('game:error', {
          message: blockUser
            ? 'Your top-up request was declined and top-up requests were blocked by Shantanu.'
            : `Top-up request for ₹${claim.rupees} was declined by Shantanu.`
        });
        socket.emit('admin:action_success', {
          message: blockUser
            ? `Dismissed claim and blocked top-up requests from ${claim.name}.`
            : `Dismissed top-up claim from ${claim.name}.`
        });
        return;
      }

      const updated = await userStore.adjustChips(claim.uid, claim.coins, 'add');
      if (!updated) {
        return socket.emit('game:error', { message: 'Player account not found.' });
      }

      roomManager.syncUserChipsInRooms(claim.uid, updated.chips);
      io.to(`user:${claim.uid}`).emit('auth:profile', updated);
      io.to(`user:${claim.uid}`).emit('admin:coins_received', {
        amount: claim.coins,
        newBalance: updated.chips,
        message: `Shantanu approved your ₹${claim.rupees} top-up (+🪙 ${claim.coins.toLocaleString()} coins)!`
      });

      const list = await buildAdminUserList();
      io.to('admins').emit('admin:users_list', list);
      socket.emit('admin:action_success', {
        message: `Added 🪙 ${claim.coins.toLocaleString()} coins to ${claim.name} (₹${claim.rupees}).`
      });
    });

    socket.on('admin:toggle_topup_block', async ({ targetUid, blocked }) => {
      if (!isAdminEmail(socket.authUser?.email)) {
        return socket.emit('game:error', { message: 'Unauthorized: Admin access only.' });
      }
      if (!targetUid || targetUid === uid) {
        return socket.emit('game:error', { message: 'Cannot change top-up block for this account.' });
      }

      const updated = await userStore.setTopupBlocked(targetUid, Boolean(blocked));
      if (!updated) {
        return socket.emit('game:error', { message: 'Target user not found.' });
      }

      if (blocked) {
        for (const [reqId, claim] of pendingTopupClaims.entries()) {
          if (claim.uid === targetUid) {
            pendingTopupClaims.delete(reqId);
          }
        }
        io.to('admins').emit('admin:topup_requests', Array.from(pendingTopupClaims.values()));
      }

      io.to(`user:${targetUid}`).emit('auth:profile', updated);
      io.to('admins').emit('admin:users_list', await buildAdminUserList());
      socket.emit('admin:action_success', {
        message: blocked
          ? `Blocked top-up requests from ${updated.name}.`
          : `Unblocked top-up requests from ${updated.name}.`
      });
    });

    // 7b. Player-to-Player Coin Share / Loan Request
    const buildLoanPlayerList = async (forUid) => {
      const allUsers = await userStore.listAllUsers();
      const me = await userStore.getUser(forUid);
      const myBlockedSet = new Set(me?.blockedLoanFrom || []);
      const myRoomId = roomManager.getUserRoomId(forUid);
      return allUsers
        .filter((u) => u.uid !== forUid)
        .map((u) => ({
          uid: u.uid,
          name: u.name,
          avatar: u.avatar,
          photoURL: u.photoURL || null,
          customPhoto: u.customPhoto || null,
          chips: u.chips ?? 0,
          isOnline: (onlineUsers.get(u.uid) || 0) > 0,
          inRoomId: roomManager.getUserRoomId(u.uid),
          inSameRoom: Boolean(myRoomId && roomManager.getUserRoomId(u.uid) === myRoomId),
          isBlockedByMe: myBlockedSet.has(u.uid),
          hasBlockedMe: Array.isArray(u.blockedLoanFrom) && u.blockedLoanFrom.includes(forUid)
        }))
        .sort((a, b) => Number(b.inSameRoom) - Number(a.inSameRoom) || Number(b.isOnline) - Number(a.isOnline));
    };

    socket.on('loan:get_players', async () => {
      const list = await buildLoanPlayerList(uid);
      socket.emit('loan:players_list', list);
    });

    socket.on('loan:toggle_block', async ({ targetUid, blocked }) => {
      if (!targetUid || targetUid === uid) return;
      const updated = await userStore.toggleLoanBlock(uid, targetUid, Boolean(blocked));
      if (!updated) return;

      // Close any pending incoming requests from blocked sender
      if (blocked) {
        for (const [reqId, reqObj] of pendingLoanRequests.entries()) {
          if (reqObj.toUid === uid && reqObj.fromUid === targetUid) {
            pendingLoanRequests.delete(reqId);
            io.to(`user:${uid}`).emit('loan:request_closed', { requestId: reqId });
          }
        }
      }

      io.to(`user:${uid}`).emit('auth:profile', updated);
      const list = await buildLoanPlayerList(uid);
      socket.emit('loan:players_list', list);

      const targetUser = await userStore.getUser(targetUid);
      socket.emit('loan:request_sent', {
        message: blocked
          ? `Blocked loan requests from ${targetUser?.name || 'player'}.`
          : `Unblocked loan requests from ${targetUser?.name || 'player'}.`
      });
    });

    socket.on('loan:request', async ({ targetUid, amount }) => {
      const num = Math.floor(Number(amount));
      if (!targetUid || targetUid === uid) {
        return socket.emit('game:error', { message: 'Please select another player to request coins from.' });
      }
      if (!Number.isFinite(num) || num <= 0) {
        return socket.emit('game:error', { message: 'Please enter a valid coin amount.' });
      }
      if ((onlineUsers.get(targetUid) || 0) <= 0) {
        return socket.emit('game:error', { message: 'That player is currently offline.' });
      }

      const requester = await userStore.getUser(uid);
      const target = await userStore.getUser(targetUid);
      if (!requester || !target) {
        return socket.emit('game:error', { message: 'Player account not found.' });
      }
      if (Array.isArray(target.blockedLoanFrom) && target.blockedLoanFrom.includes(uid)) {
        return socket.emit('game:error', {
          message: `${target.name} has blocked coin loan requests from you.`
        });
      }
      for (const existing of pendingLoanRequests.values()) {
        if (existing.fromUid === uid && existing.toUid === targetUid) {
          return socket.emit('game:error', {
            message: `You already have a pending coin request to ${target.name}.`
          });
        }
      }
      if ((target.chips || 0) < num) {
        return socket.emit('game:error', {
          message: `${target.name} only has 🪙 ${(target.chips || 0).toLocaleString()} coins available.`
        });
      }

      const reqObj = {
        id: crypto.randomUUID(),
        fromUid: uid,
        fromName: requester.name,
        fromAvatar: requester.avatar,
        fromPhotoURL: requester.customPhoto || requester.photoURL || null,
        toUid: targetUid,
        toName: target.name,
        amount: num,
        createdAt: Date.now()
      };

      pendingLoanRequests.set(reqObj.id, reqObj);
      setTimeout(() => {
        if (pendingLoanRequests.has(reqObj.id)) {
          pendingLoanRequests.delete(reqObj.id);
          io.to(`user:${targetUid}`).emit('loan:request_closed', { requestId: reqObj.id });
        }
      }, 120000);

      io.to(`user:${targetUid}`).emit('loan:incoming_request', reqObj);
      socket.emit('loan:request_sent', {
        requestId: reqObj.id,
        message: `Requested 🪙 ${num.toLocaleString()} coins from ${target.name}.`
      });
    });

    socket.on('loan:respond', async ({ requestId, accepted, blockSender = false }) => {
      const reqObj = pendingLoanRequests.get(requestId);
      if (!reqObj || reqObj.toUid !== uid) {
        return socket.emit('game:error', { message: 'Coin request has expired or was already handled.' });
      }

      // Remove immediately to prevent duplicate processing
      pendingLoanRequests.delete(requestId);
      io.to(`user:${uid}`).emit('loan:request_closed', { requestId });

      if (!accepted) {
        if (blockSender) {
          const updatedMe = await userStore.toggleLoanBlock(uid, reqObj.fromUid, true);
          if (updatedMe) {
            io.to(`user:${uid}`).emit('auth:profile', updatedMe);
            const list = await buildLoanPlayerList(uid);
            socket.emit('loan:players_list', list);
          }
        }
        io.to(`user:${reqObj.fromUid}`).emit('loan:resolved', {
          accepted: false,
          type: 'declined',
          requestId,
          message: `${reqObj.toName} declined your 🪙 ${reqObj.amount.toLocaleString()} coin request.`
        });
        return;
      }

      const res = await userStore.transferChips(uid, reqObj.fromUid, reqObj.amount);
      if (!res.success) {
        socket.emit('game:error', { message: res.reason });
        io.to(`user:${reqObj.fromUid}`).emit('loan:resolved', {
          accepted: false,
          type: 'failed',
          requestId,
          message: `${reqObj.toName} did not have enough coins to send 🪙 ${reqObj.amount.toLocaleString()}.`
        });
        return;
      }

      // Sync both users' chips across all rooms and open tabs
      roomManager.syncUserChipsInRooms(uid, res.sender.chips);
      roomManager.syncUserChipsInRooms(reqObj.fromUid, res.receiver.chips);
      io.to(`user:${uid}`).emit('auth:profile', res.sender);
      io.to(`user:${reqObj.fromUid}`).emit('auth:profile', res.receiver);

      io.to(`user:${reqObj.fromUid}`).emit('loan:resolved', {
        accepted: true,
        type: 'received',
        requestId,
        amount: reqObj.amount,
        message: `${res.sender.name} sent you 🪙 ${reqObj.amount.toLocaleString()} coins!`
      });
      io.to(`user:${uid}`).emit('loan:resolved', {
        accepted: true,
        type: 'sent',
        requestId,
        amount: reqObj.amount,
        message: `You sent 🪙 ${reqObj.amount.toLocaleString()} coins to ${res.receiver.name}.`
      });
    });

    // 8. Reconnect / Refresh state
    socket.on('room:get_state', ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (room) {
        socket.emit('game:state', room.getPublicState(uid));
      }
    });

    // 9. Leave room
    socket.on('room:leave', () => {
      const res = roomManager.leaveRoom(uid);
      if (res && res.room) {
        socket.leave(res.room.id);
        io.emit('lobby:room_list', roomManager.getPublicRooms());
      }
      socket.emit('room:left');
    });

    // Disconnect
    socket.on('disconnect', () => {
      rateLimiter.remove(socket.id);
      const count = (onlineUsers.get(uid) || 1) - 1;
      if (count <= 0) {
        onlineUsers.delete(uid);
      } else {
        onlineUsers.set(uid, count);
      }

      for (const room of roomManager.rooms.values()) {
        const player = room.players.find(p => p.socketId === socket.id);
        if (player) {
          room.handleDisconnect(player.id);
          roomManager.broadcastRoom(room.id, 'game:state');
          break;
        }
      }
    });
  });
}

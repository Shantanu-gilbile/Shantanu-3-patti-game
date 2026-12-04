import { verifyFirebaseToken, isAdminEmail } from './firebaseAuth.js';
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
      chips: u.chips ?? 0,
      isAdmin: isAdminEmail(u.email),
      isOnline: (onlineUsers.get(u.uid) || 0) > 0,
      inRoomId: roomManager.getUserRoomId(u.uid),
      lastSeenAt: u.lastSeenAt || 0
    }));
  };

  io.on('connection', async (socket) => {
    const uid = socket.userId;
    onlineUsers.set(uid, (onlineUsers.get(uid) || 0) + 1);
    socket.join(`user:${uid}`);

    // Send verified profile + server-authoritative chip balance
    const latestProfile = await userStore.getUser(uid);
    socket.emit('auth:profile', latestProfile);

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

    socket.on('user:update_profile', async ({ name, avatar }) => {
      const updated = await userStore.updateProfile(uid, { name, avatar });
      if (!updated) return;
      io.to(`user:${uid}`).emit('auth:profile', updated);
      roomManager.syncUserProfileInRooms(uid, { name: updated.name, avatar: updated.avatar });
    });

    socket.on('user:claim_topup', async () => {
      const res = await userStore.claimDailyTopup(uid);
      if (!res.success) {
        return socket.emit('game:error', { message: res.reason });
      }
      io.to(`user:${uid}`).emit('auth:profile', res.user);
      roomManager.syncUserChipsInRooms(uid, res.user.chips);
    });

    // 1. Lobby: List public rooms
    socket.on('lobby:get_rooms', () => {
      socket.emit('lobby:room_list', roomManager.getPublicRooms());
    });

    // 2. Lobby: Create Room (authoritative player profile & chips from server userStore)
    socket.on('room:create', async ({ name, isPrivate, config }) => {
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
          chips: profile.chips,
          socketId: socket.id
        });

        socket.join(room.id);
        socket.emit('room:created', { roomId: room.id });
        roomManager.broadcastRoom(room.id, 'game:state');
        io.emit('lobby:room_list', roomManager.getPublicRooms());
      } catch (err) {
        socket.emit('game:error', { message: err.message });
      }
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

      room.restartGame(!!resetChips);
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

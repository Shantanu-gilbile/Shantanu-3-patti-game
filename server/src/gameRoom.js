import crypto from 'node:crypto';
import { createDeck, evaluateHand, compareHands, determineWinners } from '../../shared/handEvaluator.js';
import { DEFAULT_CONFIG, getValidBetRange, calculateNewStake } from '../../shared/bettingRules.js';
import { createBotProfile, decideBotMove, decideBotSideShowAccept } from './botPlayer.js';

/**
 * Cryptographically secure Fisher-Yates deck shuffle using crypto.randomInt
 */
export function secureShuffleDeck() {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/**
 * Teen Patti Room Class
 */
export class GameRoom {
  constructor(id, name, isPrivate = false, config = {}) {
    this.id = id;
    this.name = name || `Table #${id}`;
    this.isPrivate = isPrivate;
    this.config = { ...DEFAULT_CONFIG, ...config };

    this.hostId = null;
    this.players = []; // Array of Player objects seated in order (seatIndex 0 to maxPlayers-1)
    
    // Game round states: 'WAITING', 'STARTING', 'PLAYING', 'SHOWDOWN'
    this.roundState = 'WAITING';
    this.dealerIndex = 0;
    this.currentTurnIndex = -1;
    this.currentStake = this.config.bootAmount;
    this.pot = 0;
    this.roundNumber = 0;
    this.lastAction = null;
    this.lastRoundSummary = null;
    this.sideShowRequest = null; // { fromId, toId, timeout }

    // Timers
    this.turnTimer = null;
    this.turnTimeRemaining = 0;
    this.turnInterval = null;
    this.nextRoundTimer = null;
    this.botActionTimer = null;
    this.botSeeTimer = null;
    this.disconnectTimers = new Map(); // playerId -> timer
    this.broadcastCallback = null;
    this.chipsChangeCallback = null;
  }

  setBroadcastCallback(fn) {
    this.broadcastCallback = fn;
  }

  setChipsChangeCallback(fn) {
    this.chipsChangeCallback = fn;
  }

  notifyChipsChanged(player) {
    if (this.isPracticeMode()) return;
    if (this.chipsChangeCallback && player && !player.isBot) {
      this.chipsChangeCallback(player.id, player.chips);
    }
  }

  isPracticeMode() {
    return this.players.some((p) => p.isBot);
  }

  setPlayerChips(playerId, newChips) {
    const player = this.getPlayer(playerId);
    if (!player) return false;
    player.chips = Math.max(0, Math.floor(Number(newChips) || 0));
    return true;
  }

  updatePlayerProfile(playerId, { name, avatar, customPhoto }) {
    const player = this.getPlayer(playerId);
    if (!player) return false;
    if (name) player.name = name;
    if (avatar) player.avatar = avatar;
    if (customPhoto !== undefined) player.customPhoto = customPhoto;
    return true;
  }

  emitState(eventName = 'game:state') {
    if (this.broadcastCallback) {
      this.broadcastCallback(this.id, eventName, this.getPublicState());
    }
  }

  addPlayer(player) {
    if (this.players.length >= this.config.maxPlayers) {
      return { success: false, reason: 'Room is full' };
    }

    // Determine seat index
    const occupiedSeats = new Set(this.players.map(p => p.seatIndex));
    let seatIndex = 0;
    while (occupiedSeats.has(seatIndex) && seatIndex < this.config.maxPlayers) {
      seatIndex++;
    }

    const isMidRound = this.roundState === 'PLAYING' || this.roundState === 'SHOWDOWN';
    const currentTurnPlayerId = this.players[this.currentTurnIndex]?.id || null;
    const dealerPlayerId = this.players[this.dealerIndex]?.id || null;

    const newPlayer = {
      id: player.id,
      name: player.name,
      avatar: player.avatar || '🃏',
      photoURL: player.photoURL || null,
      customPhoto: player.customPhoto || null,
      isBot: Boolean(player.isBot),
      chips: this.isPracticeMode()
        ? this.config.startingChips
        : (player.chips ?? this.config.startingChips),
      seatIndex,
      isReady: Boolean(player.isBot || player.isReady),
      isConnected: true,
      socketId: player.socketId || null,
      // Round-specific properties (if joining mid-round, sit out until next round)
      cards: [],
      isBlind: true,
      hasSeenCards: false,
      isPacked: isMidRound,
      isSpectating: isMidRound,
      blindTurnCount: 0,
      currentBet: 0,
      totalBetInRound: 0,
      isWinner: false,
      wonAmount: 0,
      netGain: 0
    };

    if (this.players.length === 0 && !newPlayer.isBot) {
      this.hostId = newPlayer.id;
    } else if (!this.hostId && !newPlayer.isBot) {
      this.hostId = newPlayer.id;
    }

    this.players.push(newPlayer);
    this.players.sort((a, b) => a.seatIndex - b.seatIndex);

    // Keep turn and dealer pointers synced after re-sorting seats
    if (currentTurnPlayerId) {
      this.currentTurnIndex = this.players.findIndex(p => p.id === currentTurnPlayerId);
    }
    if (dealerPlayerId) {
      const newDealerIdx = this.players.findIndex(p => p.id === dealerPlayerId);
      if (newDealerIdx !== -1) this.dealerIndex = newDealerIdx;
    }

    return { success: true, player: newPlayer };
  }

  removePlayer(playerId) {
    const idx = this.players.findIndex(p => p.id === playerId);
    if (idx === -1) return null;

    const removed = this.players.splice(idx, 1)[0];
    if (idx < this.currentTurnIndex) {
      this.currentTurnIndex -= 1;
    }

    // Clear any disconnect timer
    if (this.disconnectTimers.has(playerId)) {
      clearTimeout(this.disconnectTimers.get(playerId));
      this.disconnectTimers.delete(playerId);
    }

    const hasHuman = this.players.some((p) => !p.isBot);
    if (!hasHuman) {
      this.roundState = 'WAITING';
      this.clearTimers();
      return removed;
    }

    // If host leaves, assign to next human player if available
    if (this.hostId === playerId && this.players.length > 0) {
      const nextHuman = this.players.find((p) => !p.isBot);
      this.hostId = nextHuman ? nextHuman.id : this.players[0].id;
    }

    if (this.players.length > 0) {
      this.dealerIndex = this.dealerIndex % this.players.length;
    } else {
      this.dealerIndex = 0;
    }

    // If active player left during game
    if (this.roundState === 'PLAYING') {
      this.checkRoundEnd();
      if (this.roundState === 'PLAYING' && this.players[this.currentTurnIndex]?.id === playerId) {
        this.nextTurn();
      }
    } else if (this.players.length < this.config.minPlayers) {
      this.roundState = 'WAITING';
      this.clearTimers();
    }

    return removed;
  }

  addBot() {
    if (this.players.length >= this.config.maxPlayers) {
      return { success: false, reason: 'Table is already full' };
    }
    const wasPractice = this.isPracticeMode();
    const bot = createBotProfile(this.players);
    const res = this.addPlayer({
      ...bot,
      chips: this.config.startingChips,
      socketId: null
    });
    // When entering Practice Mode with bots, give seated players fresh practice chips without touching real balances
    if (res.success && !wasPractice) {
      this.players.forEach((p) => {
        p.chips = this.config.startingChips;
      });
    }
    return res;
  }

  removeBot() {
    const bots = this.players.filter((p) => p.isBot);
    if (bots.length === 0) {
      return { success: false, reason: 'No bots at the table' };
    }
    const lastBot = bots[bots.length - 1];
    this.removePlayer(lastBot.id);
    return { success: true, removedBot: lastBot };
  }

  restartGame(resetChips = false) {
    this.clearTimers();
    this.roundState = 'WAITING';
    this.roundNumber = 0;
    this.pot = 0;
    this.currentStake = this.config.bootAmount;
    this.dealerIndex = 0;
    this.currentTurnIndex = -1;
    this.turnTimeRemaining = 0;
    this.sideShowRequest = null;
    this.lastRoundSummary = null;

    this.players.forEach((p) => {
      p.cards = [];
      p.isReady = Boolean(p.isBot);
      p.isBlind = true;
      p.hasSeenCards = false;
      p.isPacked = false;
      p.isSpectating = false;
      p.blindTurnCount = 0;
      p.currentBet = 0;
      p.totalBetInRound = 0;
      p.isWinner = false;
      p.wonAmount = 0;
      p.netGain = 0;
      if (resetChips || p.chips < this.config.bootAmount) {
        p.chips = this.config.startingChips;
        this.notifyChipsChanged(p);
      }
    });

    this.lastAction = {
      type: 'RESTART',
      message: resetChips
        ? `Host restarted the table and reset chips to ${this.config.startingChips.toLocaleString()}.`
        : 'Host restarted the table.'
    };

    return true;
  }

  getPlayer(playerId) {
    return this.players.find(p => p.id === playerId) || null;
  }

  handleDisconnect(playerId) {
    const player = this.getPlayer(playerId);
    if (!player) return;

    player.isConnected = false;

    // In a round, hold seat for reconnectHoldSeconds
    if (this.disconnectTimers.has(playerId)) {
      clearTimeout(this.disconnectTimers.get(playerId));
    }

    const timer = setTimeout(() => {
      // If still disconnected after timeout, remove player
      const p = this.getPlayer(playerId);
      if (p && !p.isConnected) {
        this.removePlayer(playerId);
        this.emitState('room:player_left');
      }
    }, this.config.reconnectHoldSeconds * 1000);

    this.disconnectTimers.set(playerId, timer);
  }

  handleReconnect(playerId, newSocketId) {
    const player = this.getPlayer(playerId);
    if (!player) return false;

    player.isConnected = true;
    player.socketId = newSocketId;

    if (this.disconnectTimers.has(playerId)) {
      clearTimeout(this.disconnectTimers.get(playerId));
      this.disconnectTimers.delete(playerId);
    }
    return true;
  }

  toggleReady(playerId) {
    const player = this.getPlayer(playerId);
    if (!player || this.roundState === 'PLAYING') return false;

    player.isReady = !player.isReady;

    // Auto-start if all ready and at least min players
    const allReady = this.players.length >= this.config.minPlayers && this.players.every(p => p.isReady);
    if (allReady && this.roundState === 'WAITING') {
      this.startRound();
    }

    return true;
  }

  startRound() {
    if (this.players.length < this.config.minPlayers) return false;
    
    // Eligible players with enough chips for boot
    const eligiblePlayers = this.players.filter(p => p.chips >= this.config.bootAmount && p.isConnected);
    if (eligiblePlayers.length < this.config.minPlayers) {
      this.roundState = 'WAITING';
      return false;
    }

    this.clearTimers();
    this.roundState = 'PLAYING';
    this.roundNumber += 1;
    this.pot = 0;
    this.currentStake = this.config.bootAmount;
    this.sideShowRequest = null;

    // Rotate dealer
    this.dealerIndex = (this.dealerIndex + 1) % this.players.length;

    // Reset round state for players
    const deck = secureShuffleDeck();

    this.players.forEach(p => {
      p.isWinner = false;
      p.wonAmount = 0;
      p.netGain = 0;
      p.isSpectating = false;
      if ((p.isBot || this.isPracticeMode()) && p.chips < this.config.bootAmount) {
        p.chips = this.config.startingChips;
      }
      if (p.chips >= this.config.bootAmount && p.isConnected) {
        p.isPacked = false;
        p.hasSeenCards = false;
        p.isBlind = true;
        p.blindTurnCount = 0;
        p.chips -= this.config.bootAmount;
        p.currentBet = this.config.bootAmount;
        p.totalBetInRound = this.config.bootAmount;
        this.pot += this.config.bootAmount;
        this.notifyChipsChanged(p);
        // Deal 3 cards
        p.cards = [deck.pop(), deck.pop(), deck.pop()];
      } else {
        p.isPacked = true;
        p.cards = [];
      }
    });

    // Determine first turn: First active player next to dealer
    let firstTurn = (this.dealerIndex + 1) % this.players.length;
    while (this.players[firstTurn].isPacked) {
      firstTurn = (firstTurn + 1) % this.players.length;
    }
    this.currentTurnIndex = firstTurn;

    this.lastAction = {
      type: 'BOOT',
      amount: this.config.bootAmount,
      message: `Round ${this.roundNumber} started! Boot of ${this.config.bootAmount} collected.`
    };

    this.startTurnTimer();
    return true;
  }

  startTurnTimer() {
    this.clearTurnTimer();
    this.turnTimeRemaining = this.config.turnTimeoutSeconds;

    this.turnInterval = setInterval(() => {
      this.turnTimeRemaining -= 1;
      if (this.turnTimeRemaining <= 0) {
        this.handleAutoPack();
      }
    }, 1000);

    this.scheduleBotTurnIfNeeded();
  }

  clearBotTimers() {
    if (this.botActionTimer) {
      clearTimeout(this.botActionTimer);
      this.botActionTimer = null;
    }
    if (this.botSeeTimer) {
      clearTimeout(this.botSeeTimer);
      this.botSeeTimer = null;
    }
  }

  clearTurnTimer() {
    this.clearBotTimers();
    if (this.turnInterval) {
      clearInterval(this.turnInterval);
      this.turnInterval = null;
    }
  }

  scheduleBotTurnIfNeeded() {
    this.clearBotTimers();
    if (this.roundState !== 'PLAYING' || this.sideShowRequest) return;

    const curPlayer = this.players[this.currentTurnIndex];
    if (!curPlayer || !curPlayer.isBot || curPlayer.isPacked) return;

    const activePlayers = this.getActivePlayers();
    const isInitialRoundTurn = this.pot <= activePlayers.length * this.config.bootAmount;
    const baseDelay = isInitialRoundTurn ? 2200 : 1000;
    const jitter = Math.floor(Math.random() * 650);

    this.botActionTimer = setTimeout(() => {
      const bot = this.players[this.currentTurnIndex];
      if (!bot || !bot.isBot || bot.id !== curPlayer.id || this.roundState !== 'PLAYING') {
        return;
      }

      const executeMove = () => {
        const currentBot = this.players[this.currentTurnIndex];
        if (!currentBot || currentBot.id !== curPlayer.id || this.roundState !== 'PLAYING') {
          return;
        }
        const move = decideBotMove(currentBot, {
          currentStake: this.currentStake,
          pot: this.pot,
          config: this.config,
          activeCount: this.getActivePlayers().length
        });

        if (move.action === 'show') {
          const res = this.playerShow(currentBot.id);
          if (!res.success) {
            this.playerPack(currentBot.id, false);
          } else {
            this.emitState('game:state');
          }
          return;
        }

        if (move.action === 'bet') {
          const res = this.playerBet(currentBot.id, move.amount);
          if (res.success) {
            this.emitState('game:state');
            return;
          }
        }

        this.playerPack(currentBot.id, false);
        this.emitState('game:state');
      };

      // Decide if blind bot wants to see its cards first
      if (bot.isBlind && (bot.blindTurnCount >= 1 || Math.random() < 0.65)) {
        this.playerSeeCards(bot.id);
        this.emitState('game:state');
        this.botSeeTimer = setTimeout(executeMove, 750);
      } else {
        executeMove();
      }
    }, baseDelay + jitter);
  }

  clearTimers() {
    this.clearTurnTimer();
    if (this.nextRoundTimer) {
      clearTimeout(this.nextRoundTimer);
      this.nextRoundTimer = null;
    }
  }

  handleAutoPack() {
    const curPlayer = this.players[this.currentTurnIndex];
    if (curPlayer && !curPlayer.isPacked && this.roundState === 'PLAYING') {
      this.playerPack(curPlayer.id, true);
    }
  }

  // Action: See Cards
  playerSeeCards(playerId) {
    const player = this.getPlayer(playerId);
    if (!player || player.isPacked || player.hasSeenCards) return false;

    player.hasSeenCards = true;
    player.isBlind = false;
    this.lastAction = {
      playerId,
      type: 'SEE_CARDS',
      message: `${player.name} saw their cards.`
    };
    return true;
  }

  // Action: Chaal or Raise
  playerBet(playerId, amount) {
    if (this.roundState !== 'PLAYING') return { success: false, reason: 'Game not active' };
    const curPlayer = this.players[this.currentTurnIndex];
    if (!curPlayer || curPlayer.id !== playerId) return { success: false, reason: 'Not your turn' };

    const isBlind = curPlayer.isBlind;
    const { minBet, maxBet, canAffordMin } = getValidBetRange(
      isBlind,
      this.currentStake,
      this.config.potLimit,
      this.pot,
      curPlayer.chips
    );

    if (!canAffordMin) {
      return { success: false, reason: 'Insufficient chips' };
    }

    if (amount < minBet || amount > maxBet) {
      return { success: false, reason: `Bet must be between ${minBet} and ${maxBet}` };
    }

    // Check blind turns limit
    if (isBlind) {
      curPlayer.blindTurnCount += 1;
      if (curPlayer.blindTurnCount >= this.config.maxBlindCount) {
        // Player must see cards next round or auto-seen
        curPlayer.hasSeenCards = true;
        curPlayer.isBlind = false;
      }
    }

    // Deduct chips and add to pot
    curPlayer.chips -= amount;
    curPlayer.currentBet = amount;
    curPlayer.totalBetInRound += amount;
    this.pot += amount;
    this.notifyChipsChanged(curPlayer);

    // Update currentStake
    this.currentStake = calculateNewStake(amount, isBlind);

    const isRaise = amount > minBet;
    this.lastAction = {
      playerId,
      type: isRaise ? 'RAISE' : 'CHAAL',
      amount,
      message: `${curPlayer.name} ${isRaise ? 'raised' : 'chaaled'} ${amount} chips.`
    };

    // Check pot limit
    if (this.pot >= this.config.potLimit) {
      this.performShowdown();
      return { success: true };
    }

    this.nextTurn();
    return { success: true };
  }

  // Action: Pack (Fold)
  playerPack(playerId, isAuto = false) {
    if (this.roundState !== 'PLAYING') return false;
    const player = this.getPlayer(playerId);
    if (!player || player.isPacked) return false;

    player.isPacked = true;
    this.lastAction = {
      playerId,
      type: 'PACK',
      message: `${player.name} packed (folded)${isAuto ? ' [Timeout]' : ''}.`
    };

    if (this.checkRoundEnd()) {
      return true;
    }

    if (this.players[this.currentTurnIndex]?.id === playerId) {
      this.nextTurn();
    }
    return true;
  }

  // Action: Show
  playerShow(playerId) {
    if (this.roundState !== 'PLAYING') return { success: false, reason: 'Game not active' };
    const curPlayer = this.players[this.currentTurnIndex];
    if (!curPlayer || curPlayer.id !== playerId) return { success: false, reason: 'Not your turn' };

    const activePlayers = this.getActivePlayers();
    if (activePlayers.length !== 2) {
      return { success: false, reason: 'Show can only be called when exactly 2 players remain' };
    }

    // Required show bet:
    // If blind, pays stake; if seen, pays 2 * stake
    const requiredCost = curPlayer.isBlind ? this.currentStake : this.currentStake * 2;
    if (curPlayer.chips < requiredCost) {
      return { success: false, reason: 'Not enough chips to pay for Show' };
    }

    curPlayer.chips -= requiredCost;
    curPlayer.totalBetInRound += requiredCost;
    this.pot += requiredCost;
    this.notifyChipsChanged(curPlayer);

    this.lastAction = {
      playerId,
      type: 'SHOW',
      amount: requiredCost,
      message: `${curPlayer.name} called for SHOW!`
    };

    this.performShowdown();
    return { success: true };
  }

  // Side Show Request
  requestSideShow(playerId) {
    if (this.roundState !== 'PLAYING') return { success: false, reason: 'Game not active' };
    const curPlayer = this.players[this.currentTurnIndex];
    if (!curPlayer || curPlayer.id !== playerId) return { success: false, reason: 'Not your turn' };
    if (curPlayer.isBlind) return { success: false, reason: 'Blind players cannot request side show' };

    // Previous active player must also be SEEN
    const prevPlayer = this.getPreviousActivePlayer();
    if (!prevPlayer || prevPlayer.isBlind) {
      return { success: false, reason: 'Previous player is either blind or unavailable' };
    }

    // Side show requires betting current stake (seen chaal)
    const cost = this.currentStake * 2;
    if (curPlayer.chips < cost) {
      return { success: false, reason: 'Not enough chips for side show' };
    }

    curPlayer.chips -= cost;
    curPlayer.totalBetInRound += cost;
    this.pot += cost;
    this.notifyChipsChanged(curPlayer);

    this.sideShowRequest = {
      fromPlayerId: curPlayer.id,
      toPlayerId: prevPlayer.id
    };

    this.lastAction = {
      playerId,
      type: 'SIDESHOW_REQUEST',
      targetId: prevPlayer.id,
      message: `${curPlayer.name} requested a Side Show from ${prevPlayer.name}!`
    };

    if (prevPlayer.isBot) {
      this.clearBotTimers();
      this.botActionTimer = setTimeout(() => {
        if (this.sideShowRequest?.toPlayerId === prevPlayer.id && this.roundState === 'PLAYING') {
          const accept = decideBotSideShowAccept(prevPlayer);
          this.respondSideShow(prevPlayer.id, accept);
          this.emitState('game:state');
        }
      }, 1000);
    }

    return { success: true, toPlayerId: prevPlayer.id };
  }

  respondSideShow(targetPlayerId, accepted) {
    if (!this.sideShowRequest || this.sideShowRequest.toPlayerId !== targetPlayerId) {
      return { success: false, reason: 'No active side show request for you' };
    }

    const fromPlayer = this.getPlayer(this.sideShowRequest.fromPlayerId);
    const toPlayer = this.getPlayer(targetPlayerId);

    if (!fromPlayer || !toPlayer) return { success: false };

    if (!accepted) {
      this.lastAction = {
        type: 'SIDESHOW_DENIED',
        message: `${toPlayer.name} declined the Side Show.`
      };
      this.sideShowRequest = null;
      this.nextTurn();
      return { success: true, accepted: false };
    }

    // Accepted: Compare hands privately
    const cmp = compareHands(fromPlayer.cards, toPlayer.cards);
    let loser = null;
    let winner = null;
    if (cmp < 0) {
      loser = fromPlayer;
      winner = toPlayer;
    } else {
      // If fromPlayer wins or ties, the requester wins and target loses
      loser = toPlayer;
      winner = fromPlayer;
    }

    loser.isPacked = true;
    this.lastAction = {
      type: 'SIDESHOW_RESULT',
      message: `${toPlayer.name} accepted Side Show. ${loser.name}'s cards were weaker and they were packed!`
    };

    this.sideShowRequest = null;
    if (this.checkRoundEnd()) {
      return { success: true, accepted: true, loserId: loser.id };
    }

    this.nextTurn();
    return { success: true, accepted: true, loserId: loser.id };
  }

  getActivePlayers() {
    return this.players.filter(p => !p.isPacked && p.isConnected);
  }

  getPreviousActivePlayer() {
    let idx = (this.currentTurnIndex - 1 + this.players.length) % this.players.length;
    while (idx !== this.currentTurnIndex) {
      if (!this.players[idx].isPacked && this.players[idx].isConnected) {
        return this.players[idx];
      }
      idx = (idx - 1 + this.players.length) % this.players.length;
    }
    return null;
  }

  nextTurn() {
    this.clearTurnTimer();
    const active = this.getActivePlayers();
    if (active.length <= 1) {
      this.checkRoundEnd();
      return;
    }

    let nextIdx = (this.currentTurnIndex + 1) % this.players.length;
    while (this.players[nextIdx].isPacked || !this.players[nextIdx].isConnected) {
      nextIdx = (nextIdx + 1) % this.players.length;
    }

    this.currentTurnIndex = nextIdx;
    this.startTurnTimer();
    this.emitState('game:state');
  }

  checkRoundEnd() {
    const active = this.getActivePlayers();
    if (active.length === 1) {
      // Single survivor wins pot immediately without showing
      const winner = active[0];
      const wonAmount = this.pot;
      const netGain = wonAmount - winner.totalBetInRound;
      winner.chips += wonAmount;
      winner.isWinner = true;
      winner.wonAmount = wonAmount;
      winner.netGain = netGain;
      this.notifyChipsChanged(winner);
      this.roundState = 'SHOWDOWN';
      this.clearTurnTimer();

      this.lastRoundSummary = {
        roundNumber: this.roundNumber,
        pot: this.pot,
        type: 'FOLD_WIN',
        winners: [
          {
            id: winner.id,
            name: winner.name,
            avatar: winner.avatar,
            wonAmount,
            totalBet: winner.totalBetInRound,
            netGain,
            handName: null
          }
        ]
      };

      this.lastAction = {
        playerId: winner.id,
        type: 'WINNER',
        amount: wonAmount,
        message: `${winner.name} won ${wonAmount} chips (net +${netGain})!`
      };

      this.scheduleNextRound();
      this.emitState('game:round_ended');
      return true;
    }
    return false;
  }

  performShowdown() {
    this.clearTurnTimer();
    this.roundState = 'SHOWDOWN';

    const active = this.getActivePlayers();
    const candidates = active.map(p => ({ playerId: p.id, cards: p.cards }));
    const winners = determineWinners(candidates);

    const share = Math.floor(this.pot / winners.length);
    const remainder = this.pot - share * winners.length;
    const winnerSummaries = [];

    winners.forEach((wId, idx) => {
      const p = this.getPlayer(wId);
      if (p) {
        const wonAmount = share + (idx === 0 ? remainder : 0);
        const netGain = wonAmount - p.totalBetInRound;
        p.chips += wonAmount;
        p.isWinner = true;
        p.wonAmount = wonAmount;
        p.netGain = netGain;
        this.notifyChipsChanged(p);

        let handName = null;
        try {
          handName = evaluateHand(p.cards).typeName;
        } catch (e) {
          // ignore
        }

        winnerSummaries.push({
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          wonAmount,
          totalBet: p.totalBetInRound,
          netGain,
          handName
        });
      }
    });

    this.lastRoundSummary = {
      roundNumber: this.roundNumber,
      pot: this.pot,
      type: 'SHOWDOWN',
      winners: winnerSummaries
    };

    const winnerNames = winnerSummaries.map(w => `${w.name} (+${w.wonAmount})`).join(' & ');
    this.lastAction = {
      winners,
      type: 'SHOWDOWN_WINNER',
      amount: share,
      message: `${winnerNames} won at Showdown!`
    };

    this.scheduleNextRound();
    this.emitState('game:round_ended');
  }

  scheduleNextRound() {
    if (this.nextRoundTimer) clearTimeout(this.nextRoundTimer);
    this.nextRoundTimer = setTimeout(() => {
      // Auto-start next round if >= 2 players (at least 1 human) have sufficient chips
      this.players.forEach((p) => {
        if ((p.isBot || this.isPracticeMode()) && p.chips < this.config.bootAmount) {
          p.chips = this.config.startingChips;
        }
      });
      const eligible = this.players.filter(p => p.chips >= this.config.bootAmount && p.isConnected);
      const hasHuman = eligible.some(p => !p.isBot);
      if (eligible.length >= this.config.minPlayers && hasHuman) {
        this.startRound();
        this.emitState('game:round_started');
      } else {
        this.roundState = 'WAITING';
        this.pot = 0;
        this.currentStake = this.config.bootAmount;
        this.currentTurnIndex = -1;
        this.players.forEach((p) => {
          p.cards = [];
          p.isWinner = false;
          p.wonAmount = 0;
          p.netGain = 0;
          p.currentBet = 0;
          p.totalBetInRound = 0;
          p.isPacked = false;
          p.isSpectating = false;
          p.isBlind = true;
          p.hasSeenCards = false;
        });
        this.emitState('game:state');
      }
    }, this.config.showdownDelaySeconds * 1000);
  }

  /**
   * Sanitized public state sent to clients.
   * Server-authoritative anti-cheat:
   * Client cards of others are never revealed unless it is SHOWDOWN.
   */
  getPublicState(forPlayerId = null) {
    const activePlayers = this.getActivePlayers();
    const isTwoPlayersRemaining = activePlayers.length === 2;

    return {
      roomId: this.id,
      roomName: this.name,
      isPrivate: this.isPrivate,
      isPracticeMode: this.isPracticeMode(),
      roundState: this.roundState,
      roundNumber: this.roundNumber,
      pot: this.pot,
      currentStake: this.currentStake,
      dealerIndex: this.dealerIndex,
      currentTurnPlayerId: this.players[this.currentTurnIndex]?.id || null,
      currentTurnIndex: this.currentTurnIndex,
      turnTimeRemaining: this.turnTimeRemaining,
      hostId: this.hostId,
      lastAction: this.lastAction,
      lastRoundSummary: this.lastRoundSummary,
      sideShowRequest: this.sideShowRequest,
      canShow: isTwoPlayersRemaining && this.roundState === 'PLAYING',
      config: {
        bootAmount: this.config.bootAmount,
        potLimit: this.config.potLimit,
        maxBlindCount: this.config.maxBlindCount,
        turnTimeoutSeconds: this.config.turnTimeoutSeconds,
        showdownDelaySeconds: this.config.showdownDelaySeconds
      },
      players: this.players.map(p => {
        const isSelf = p.id === forPlayerId;
        // Reveal all dealt players' cards after round ends (SHOWDOWN) so everyone can see who held what
        const revealCards = (this.roundState === 'SHOWDOWN' && p.cards.length === 3) || (isSelf && p.hasSeenCards);

        let handEvaluation = null;
        if (revealCards && p.cards.length === 3) {
          try {
            handEvaluation = evaluateHand(p.cards);
          } catch (e) {
            // ignore
          }
        }

        return {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          photoURL: p.photoURL || null,
          customPhoto: p.customPhoto || null,
          isBot: Boolean(p.isBot),
          chips: p.chips,
          seatIndex: p.seatIndex,
          isReady: p.isReady,
          isConnected: p.isConnected,
          isHost: p.id === this.hostId,
          isBlind: p.isBlind,
          hasSeenCards: p.hasSeenCards,
          isPacked: p.isPacked,
          isSpectating: !!p.isSpectating,
          isWinner: p.isWinner,
          wonAmount: p.wonAmount || 0,
          netGain: p.netGain || 0,
          currentBet: p.currentBet,
          totalBetInRound: p.totalBetInRound,
          cardCount: p.cards.length,
          // Only send real cards if allowed, otherwise send masked placeholder
          cards: revealCards ? p.cards : (p.cards.length > 0 ? ['?', '?', '?'] : []),
          handEvaluation
        };
      })
    };
  }
}

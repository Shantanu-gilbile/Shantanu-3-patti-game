import test from 'node:test';
import assert from 'node:assert';
import { GameRoom } from '../src/gameRoom.js';
import { decideBotMove } from '../src/botPlayer.js';

test('GameRoom restartGame resets round state and optionally resets chips', () => {
  const room = new GameRoom('TEST01', 'Test Room', false, { bootAmount: 100, startingChips: 10000 });

  room.addPlayer({ id: 'p1', name: 'Alice', chips: 10000, socketId: 's1' });
  room.addPlayer({ id: 'p2', name: 'Bob', chips: 10000, socketId: 's2' });

  const started = room.startRound();
  assert.strictEqual(started, true);
  assert.strictEqual(room.roundState, 'PLAYING');
  assert.strictEqual(room.pot, 200);
  assert.strictEqual(room.roundNumber, 1);

  const curPlayerId = room.players[room.currentTurnIndex].id;
  const betRes = room.playerBet(curPlayerId, 100);
  assert.strictEqual(betRes.success, true);
  assert.strictEqual(room.pot, 300);

  // Restart keeping chips
  room.restartGame(false);
  assert.strictEqual(room.roundState, 'WAITING');
  assert.strictEqual(room.roundNumber, 0);
  assert.strictEqual(room.pot, 0);
  assert.strictEqual(room.currentStake, 100);
  assert.strictEqual(room.currentTurnIndex, -1);
  assert.strictEqual(room.players[0].cards.length, 0);
  assert.strictEqual(room.players[1].cards.length, 0);
  assert.ok(room.players.some(p => p.chips < 10000), 'Keep chips mode preserves chip changes');

  // Full restart resetting chips to 10000
  room.restartGame(true);
  assert.strictEqual(room.players[0].chips, 10000);
  assert.strictEqual(room.players[1].chips, 10000);
  assert.strictEqual(room.lastAction.type, 'RESTART');
  assert.strictEqual(room.lastRoundSummary, null);
});

test('GameRoom records wonAmount, netGain, and lastRoundSummary after round ends', () => {
  const room = new GameRoom('TEST02', 'Summary Room', false, { bootAmount: 100, startingChips: 10000 });

  room.addPlayer({ id: 'p1', name: 'Alice', chips: 10000, socketId: 's1' });
  room.addPlayer({ id: 'p2', name: 'Bob', chips: 10000, socketId: 's2' });

  room.startRound();
  const curId = room.players[room.currentTurnIndex].id;
  room.playerBet(curId, 100); // pot is now 300

  // Next player packs, so first player wins 300
  const nextId = room.players[room.currentTurnIndex].id;
  room.playerPack(nextId, false);

  assert.strictEqual(room.roundState, 'SHOWDOWN');
  assert.ok(room.lastRoundSummary);
  assert.strictEqual(room.lastRoundSummary.roundNumber, 1);
  assert.strictEqual(room.lastRoundSummary.pot, 300);
  assert.strictEqual(room.lastRoundSummary.winners.length, 1);
  assert.strictEqual(room.lastRoundSummary.winners[0].id, curId);
  assert.strictEqual(room.lastRoundSummary.winners[0].wonAmount, 300);
  assert.strictEqual(room.lastRoundSummary.winners[0].netGain, 100);

  const publicState = room.getPublicState(curId);
  const winnerPublic = publicState.players.find(p => p.id === curId);
  assert.strictEqual(winnerPublic.wonAmount, 300);
  assert.strictEqual(winnerPublic.netGain, 100);

  // At SHOWDOWN, packed player's dealt cards are also revealed so everyone sees who held what
  const loserPublic = publicState.players.find(p => p.id === nextId);
  assert.strictEqual(loserPublic.cards.length, 3);
  assert.ok(loserPublic.cards.every(c => c !== '?'), 'Packed player cards are revealed after round ends');

  room.clearTimers();
});

test('GameRoom excludes players joining mid-round until the next round starts', () => {
  const room = new GameRoom('TEST03', 'MidRound Room', false, { bootAmount: 100, startingChips: 10000 });
  room.addPlayer({ id: 'p1', name: 'Alice', chips: 10000, socketId: 's1' });
  room.addPlayer({ id: 'p2', name: 'Bob', chips: 10000, socketId: 's2' });

  room.startRound();
  assert.strictEqual(room.roundState, 'PLAYING');

  // Join p3 mid-round
  const joinRes = room.addPlayer({ id: 'p3', name: 'Charlie', chips: 10000, socketId: 's3' });
  assert.strictEqual(joinRes.success, true);
  assert.strictEqual(joinRes.player.isPacked, true);
  assert.strictEqual(joinRes.player.isSpectating, true);
  assert.strictEqual(joinRes.player.cards.length, 0);
  assert.strictEqual(room.getActivePlayers().length, 2, 'Mid-round joiner must not enter active round');

  // Next round includes p3
  room.startRound();
  assert.strictEqual(room.getActivePlayers().length, 3);
  assert.strictEqual(room.getPlayer('p3').isSpectating, false);
  assert.strictEqual(room.getPlayer('p3').cards.length, 3);

  room.clearTimers();
});

test('GameRoom supports adding/removing computer bots in practice mode without changing real chips', () => {
  const room = new GameRoom('BOT01', 'Solo Bot Room', true, { bootAmount: 100, startingChips: 10000 });
  let realBalanceWrites = 0;
  room.setChipsChangeCallback(() => {
    realBalanceWrites += 1;
  });

  room.addPlayer({ id: 'human_1', name: 'Shantanu', chips: 5000, socketId: 's1' });

  const botRes = room.addBot();
  assert.strictEqual(botRes.success, true);
  assert.strictEqual(botRes.player.isBot, true);
  assert.strictEqual(botRes.player.isReady, true);
  assert.strictEqual(room.isPracticeMode(), true);
  assert.strictEqual(room.hostId, 'human_1');
  // In practice mode, human plays with practice chips without touching real balance
  assert.strictEqual(room.getPlayer('human_1').chips, 10000);

  const started = room.startRound();
  assert.strictEqual(started, true);
  assert.strictEqual(room.roundState, 'PLAYING');
  assert.strictEqual(botRes.player.cards.length, 3);

  // Betting & packing in bot mode must never trigger real balance persistence
  const turnId = room.players[room.currentTurnIndex].id;
  room.playerBet(turnId, 100);
  assert.strictEqual(realBalanceWrites, 0, 'Real coin balance must not be updated in bot practice mode');

  // Bot cards remain hidden to human until showdown
  const humanView = room.getPublicState('human_1');
  assert.strictEqual(humanView.isPracticeMode, true);
  const botPublic = humanView.players.find(p => p.id === botRes.player.id);
  assert.deepStrictEqual(botPublic.cards, ['?', '?', '?']);

  // Bot decision returns valid action
  const move = decideBotMove(botRes.player, {
    currentStake: 100,
    pot: 200,
    config: room.config,
    activeCount: 2
  });
  assert.ok(['bet', 'pack', 'show'].includes(move.action));

  room.clearTimers();

  const remRes = room.removeBot();
  assert.strictEqual(remRes.success, true);
  assert.strictEqual(room.isPracticeMode(), false);
  assert.strictEqual(room.players.length, 1);
});

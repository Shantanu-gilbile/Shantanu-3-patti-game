import test from 'node:test';
import assert from 'node:assert';
import { GameRoom } from '../src/gameRoom.js';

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

  room.clearTimers();
});

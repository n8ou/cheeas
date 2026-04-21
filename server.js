const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const { ChessEngine } = require('./chess-engine.js');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);

// Serve static files from the current directory
app.use(express.static(__dirname));

// Store active rooms: { players: [...], engine: ChessEngine, createdAt, lastActivity }
const rooms = {};

// ── Constants ──────────────────────────────────────────────────────
const MAX_ROOMS_PER_IP   = 5;        // rate limit: max rooms per IP
const ROOM_IDLE_TIMEOUT  = 30 * 60 * 1000;  // 30 minutes idle → auto-cleanup
const CLEANUP_INTERVAL   = 5 * 60 * 1000;   // check every 5 minutes

// ── Rate-limit tracker ────────────────────────────────────────────
const ipRoomCount = {};  // ip -> number of active rooms

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

/**
 * Check if a move object is among the legal moves for the current position.
 * Compares fr, fc, tr, tc (and ep/cas flags where relevant).
 */
function isLegalMove(engine, mv) {
  const legal = engine.allLegalMoves(engine.turn);
  return legal.some(
    m => m.fr === mv.fr && m.fc === mv.fc &&
         m.tr === mv.tr && m.tc === mv.tc
  );
}

/**
 * Get IP from socket (works behind reverse proxies if configured).
 */
function getIP(socket) {
  return socket.handshake.headers['x-forwarded-for']
      || socket.handshake.address
      || 'unknown';
}

/**
 * Clean up a specific room and update rate-limit counters.
 */
function cleanupRoom(roomCode) {
  const room = rooms[roomCode];
  if (!room) return;

  // Decrement IP counter for the creator
  if (room.creatorIP && ipRoomCount[room.creatorIP]) {
    ipRoomCount[room.creatorIP]--;
    if (ipRoomCount[room.creatorIP] <= 0) delete ipRoomCount[room.creatorIP];
  }

  delete rooms[roomCode];
  console.log(`🧹 Room ${roomCode} cleaned up. Active rooms: ${Object.keys(rooms).length}`);
}

// ── Periodic cleanup of idle/finished rooms ───────────────────────
setInterval(() => {
  const now = Date.now();
  for (const [roomCode, room] of Object.entries(rooms)) {
    const idle = now - room.lastActivity;
    const gameEnded = room.engine.gameState !== 'playing';

    if (idle > ROOM_IDLE_TIMEOUT || gameEnded) {
      // Notify any remaining players
      io.to(roomCode).emit('roomError',
        idle > ROOM_IDLE_TIMEOUT
          ? 'تم إغلاق الغرفة بسبب عدم النشاط.'
          : 'تم تنظيف الغرفة بعد انتهاء اللعبة.'
      );
      cleanupRoom(roomCode);
    }
  }
}, CLEANUP_INTERVAL);

io.on('connection', (socket) => {
  const ip = getIP(socket);
  console.log('User connected:', socket.id, 'IP:', ip);

  // ── Create Room ──────────────────────────────────────────────
  socket.on('createRoom', () => {
    // Rate limiting: check how many rooms this IP has
    const currentCount = ipRoomCount[ip] || 0;
    if (currentCount >= MAX_ROOMS_PER_IP) {
      socket.emit('roomError', 'لقد وصلت للحد الأقصى من الغرف المفتوحة. أغلق غرفة قبل إنشاء جديدة.');
      return;
    }

    const roomCode = generateRoomCode();
    rooms[roomCode] = {
      players:      [{ id: socket.id, color: 'w' }],
      engine:       new ChessEngine(),
      createdAt:    Date.now(),
      lastActivity: Date.now(),
      creatorIP:    ip
    };

    // Update rate-limit counter
    ipRoomCount[ip] = currentCount + 1;

    socket.join(roomCode);
    socket.emit('roomCreated', { roomCode, color: 'w' });
    console.log(`Room ${roomCode} created by ${socket.id}. Active rooms: ${Object.keys(rooms).length}`);
  });

  // ── Join Room ─────────────────────────────────────────────────
  socket.on('joinRoom', (roomCode) => {
    roomCode = roomCode.toUpperCase();
    const room = rooms[roomCode];

    if (room && room.players.length === 1) {
      room.players.push({ id: socket.id, color: 'b' });
      room.lastActivity = Date.now();
      socket.join(roomCode);
      socket.emit('roomJoined', { roomCode, color: 'b' });
      console.log(`User ${socket.id} joined room ${roomCode}`);
      io.to(roomCode).emit('gameStarted');
    } else {
      socket.emit('roomError',
        room ? 'الغرفة ممتلئة.' : 'الغرفة غير موجودة.'
      );
    }
  });

  // ── Move ──────────────────────────────────────────────────────
  socket.on('move', (data) => {
    const { roomCode, move: mv, promo = 'Q' } = data;
    const room = rooms[roomCode];
    if (!room) return;

    // Find the player and verify it is their turn
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    if (room.engine.turn !== player.color) {
      socket.emit('roomError', 'ليس دورك!');
      return;
    }

    // Validate the move against the server-side engine
    if (!isLegalMove(room.engine, mv)) {
      socket.emit('roomError', 'حركة غير قانونية.');
      return;
    }

    // Apply the move on the server engine
    room.engine.makeMove(mv, promo);
    room.engine.updateGameState();
    room.lastActivity = Date.now();

    // Forward to the opponent only
    socket.to(roomCode).emit('opponentMoved', { move: mv, promo });

    // Notify both players if the game ended
    if (room.engine.gameState !== 'playing') {
      io.to(roomCode).emit('gameOver', {
        state:  room.engine.gameState,
        winner: room.engine.winner
      });
      // Auto-cleanup finished game after a short delay (let clients receive the event)
      setTimeout(() => cleanupRoom(roomCode), 10000);
    }
  });

  // ── Disconnect ────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    for (const [roomCode, room] of Object.entries(rooms)) {
      const idx = room.players.findIndex(p => p.id === socket.id);
      if (idx !== -1) {
        socket.to(roomCode).emit('opponentDisconnected');
        cleanupRoom(roomCode);
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Royal Chess server running on http://localhost:${PORT}`);
});

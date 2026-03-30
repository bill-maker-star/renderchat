// server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname)));

const peers = new Map(); // socketId -> peerId

function broadcastPeerList() {
  const list = Array.from(peers.entries()).map(([socketId, peerId]) => ({ socketId, peerId }));
  io.emit('peer-list', list);
}

io.on('connection', (socket) => {
  peers.set(socket.id, socket.id);
  broadcastPeerList();

  socket.on('set-peer-id', (peerId) => {
    peers.set(socket.id, peerId || socket.id);
    broadcastPeerList();
  });

  socket.on('signal', ({ to, data }) => {
    let targetSocketId = null;
    for (const [sid, pid] of peers.entries()) {
      if (pid === to || sid === to) { targetSocketId = sid; break; }
    }
    if (targetSocketId) {
      io.to(targetSocketId).emit('signal', { from: peers.get(socket.id), data });
    }
  });
  // CHAT SYSTEM
socket.on('chat-message', ({ message, to }) => {
  let targetSocketId = null;

  for (const [sid, pid] of peers.entries()) {
    if (pid === to) {
      targetSocketId = sid;
      break;
    }
  }

  if (targetSocketId) {
    io.to(targetSocketId).emit('chat-message', {
      from: peers.get(socket.id),
      message
    });
  }
});

  socket.on('disconnect', () => {
    peers.delete(socket.id);
    broadcastPeerList();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));

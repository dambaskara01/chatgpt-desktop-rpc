import net from 'node:net';
import { randomUUID } from 'node:crypto';

export function frame(op, body) {
  const data = Buffer.from(JSON.stringify(body));
  const header = Buffer.alloc(8);
  header.writeUInt32LE(op);
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

export function openDiscord(path, clientId) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(path);
    const pending = new Map();
    let buffer = Buffer.alloc(0);
    let ready = false;
    const handshake = setTimeout(() => socket.destroy(new Error('Discord tidak merespons handshake.')), 5000);
    const client = {
      get closed() { return socket.destroyed; },
      close() { socket.destroy(); },
      setActivity(activity) {
        if (socket.destroyed) return Promise.reject(new Error('Discord terputus.'));
        return new Promise((ok, fail) => {
          const nonce = randomUUID();
          const timeout = setTimeout(() => {
            pending.delete(nonce);
            fail(new Error('Discord belum mengonfirmasi SET_ACTIVITY.'));
            socket.destroy();
          }, 6000);
          pending.set(nonce, { ok, fail, timeout });
          socket.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce }));
        });
      }
    };
    function end(error) {
      clearTimeout(handshake);
      reject(error);
      for (const request of pending.values()) {
        clearTimeout(request.timeout);
        request.fail(error);
      }
      pending.clear();
    }
    socket.on('error', end);
    socket.on('close', () => end(new Error('Koneksi Discord ditutup.')));
    socket.on('connect', () => socket.write(frame(0, { v: 1, client_id: clientId })));
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      try {
        while (buffer.length >= 8) {
          const op = buffer.readUInt32LE();
          const size = buffer.readUInt32LE(4);
          if (size > 1024 * 1024) throw new Error('Frame Discord terlalu besar.');
          if (buffer.length < 8 + size) break;
          const raw = buffer.subarray(8, 8 + size);
          buffer = buffer.subarray(8 + size);
          const msg = JSON.parse(raw.toString());
          if (op === 2) throw new Error(msg.message || 'Discord menutup koneksi.');
          if (op === 3) { socket.write(frame(4, msg)); continue; }
          if (op !== 1) continue;
          if (!ready && msg.evt === 'ERROR') throw new Error(msg.data?.message || 'Handshake ditolak.');
          if (!ready && msg.evt === 'READY') {
            ready = true;
            clearTimeout(handshake);
            resolve(client);
          }
          const request = pending.get(msg.nonce);
          if (!request || msg.cmd !== 'SET_ACTIVITY') continue;
          pending.delete(msg.nonce);
          clearTimeout(request.timeout);
          if (msg.evt === 'ERROR') request.fail(new Error(msg.data?.message || 'Aktivitas ditolak Discord.'));
          else request.ok(msg.data);
        }
      } catch (error) { socket.destroy(error); }
    });
  });
}

export async function connectDiscord(id) {
  for (let i = 0; i < 10; i++) {
    try { return await openDiscord('\\\\.\\pipe\\discord-ipc-' + i, id); }
    catch (error) { if (!['ENOENT', 'ECONNREFUSED', 'EBUSY'].includes(error.code)) throw error; }
  }
  throw new Error('Menunggu Discord Desktop.');
}

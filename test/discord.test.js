import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { frame, openDiscord } from '../src/discord.js';
import { makeActivity } from '../src/service.js';

async function fixture(t, respond) {
  const name = 'chatgpt-rpc-test-' + randomUUID();
  const path = process.platform === 'win32' ? '\\\\.\\pipe\\' + name : join(tmpdir(), name);
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    let bytes = Buffer.alloc(0);
    socket.on('data', chunk => {
      bytes = Buffer.concat([bytes, chunk]);
      while (bytes.length >= 8 && bytes.length >= 8 + bytes.readUInt32LE(4)) {
        const size = bytes.readUInt32LE(4);
        const opcode = bytes.readUInt32LE();
        const payload = JSON.parse(bytes.subarray(8, 8 + size));
        bytes = bytes.subarray(8 + size);
        respond(socket, opcode, payload);
      }
    });
  });
  server.listen(path);
  await once(server, 'listening');
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  });
  return path;
}

test('publishes a session and clears it using nonce-matched acknowledgements', async t => {
  const activities = [];
  const path = await fixture(t, (socket, op, msg) => {
    if (op === 0) {
      assert.deepEqual(msg, { v: 1, client_id: '123' });
      const packet = frame(1, { evt: 'READY' });
      socket.write(packet.subarray(0, 5));
      setImmediate(() => socket.write(packet.subarray(5)));
    } else {
      assert.equal(msg.cmd, 'SET_ACTIVITY');
      assert.equal(msg.args.pid, process.pid);
      activities.push(msg.args.activity);
      socket.write(frame(1, { cmd: msg.cmd, nonce: msg.nonce, data: msg.args.activity }));
    }
  });
  const client = await openDiscord(path, '123');
  const activity = makeActivity(1790000000123);
  assert.equal(activity.timestamps.start, 1790000000123);
  assert.deepEqual(await client.setActivity(activity), activity);
  await client.setActivity(null);
  assert.deepEqual(activities, [activity, null]);
  client.close();
});

test('reports rejection and drops pending updates when Discord disconnects', async t => {
  let attempts = 0;
  const path = await fixture(t, (socket, op, msg) => {
    if (op === 0) socket.write(frame(1, { evt: 'READY' }));
    else if (++attempts === 1) socket.write(frame(1, { cmd: msg.cmd, evt: 'ERROR',
      nonce: msg.nonce, data: { message: 'Rejected activity' } }));
    else socket.end();
  });
  const client = await openDiscord(path, '123');
  await assert.rejects(client.setActivity(makeActivity(Date.now())), /Rejected activity/);
  await assert.rejects(client.setActivity(null), /ditutup/);
});

test('formats presence labels in Indonesian and English', () => {
  const data = { mode: 'Codex', project: 'ChatGPT RPC', model: 'GPT-6.2 Astra',
    effort: 'high', speed: '1.5', fiveHour: 80, weekly: 45 };
  const indonesian = makeActivity(1790000000123, data, 'id');
  const english = makeActivity(1790000000123, data, 'en');

  assert.equal(indonesian.details, 'Menggunakan Codex · ChatGPT RPC');
  assert.equal(indonesian.state, 'GPT-6.2 Astra high (1.5×) · Sisa 5 jam 80% · Mingguan 45%');
  assert.equal(english.details, 'Using Codex · ChatGPT RPC');
  assert.equal(english.state, 'GPT-6.2 Astra high (1.5×) · Remaining 5 hours 80% · Weekly 45%');
});

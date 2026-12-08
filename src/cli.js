import net from 'node:net';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { serve } from './service.js';

const pipe = '\\\\.\\pipe\\chatgpt-desktop-rpc-' +
  createHash('sha256').update(os.homedir().toLowerCase()).digest('hex').slice(0, 20);
function request(command) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipe);
    let text = '';
    socket.setTimeout(3000, () => socket.destroy(new Error('Layanan belum merespons.')));
    socket.on('connect', () => socket.write(command + '\n'));
    socket.on('data', data => { text += data; });
    socket.on('error', error => {
      if (['ENOENT', 'ECONNREFUSED'].includes(error.code)) resolve(null);
      else reject(error);
    });
    socket.on('end', () => {
      try { resolve(JSON.parse(text)); } catch (error) { reject(error); }
    });
  });
}
async function main(command) {
  if (process.platform !== 'win32') throw new Error('Versi ini untuk ChatGPT Desktop di Windows.');
  if (command === 'serve') return serve(pipe);
  if (!['start', 'status', 'stop'].includes(command)) throw new Error('Gunakan start, status, atau stop.');
  let status = await request(command === 'stop' ? 'stop' : 'status');
  if (command === 'stop' && status) {
    for (let i = 0; status && i < 80; i++) { await delay(200); status = await request('status'); }
    if (status) throw new Error('Penghentian layanan belum terkonfirmasi.');
  }
  if (command === 'start' && !status) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve'],
      { detached: true, windowsHide: true, stdio: 'ignore' });
    child.unref();
    for (let i = 0; !status && i < 30; i++) { await delay(200); status = await request('status'); }
    if (!status) throw new Error('Layanan gagal berjalan.');
  }
  console.log(JSON.stringify(status ?? { state: 'stopped' }, null, 2));
}
main(process.argv[2] || 'status').catch(error => { console.error(error.message); process.exitCode = 1; });

import net from 'node:net';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { connectDiscord } from './discord.js';
import { desktopMetadata } from './metadata.js';

const config = JSON.parse(readFileSync(new URL('../config.json', import.meta.url)));
const watcherPath = fileURLToPath(new URL('../scripts/watch-chatgpt.ps1', import.meta.url));

function fitLine(value) {
  const chars = Array.from(value);
  return chars.length > 128 ? chars.slice(0, 127).join('') + '…' : value;
}
const copy = {
  id: { using: 'Menggunakan', fallback: 'ChatGPT Desktop', fiveHour: '5 jam', weekly: 'Mingguan', remaining: 'Sisa' },
  en: { using: 'Using', fallback: 'ChatGPT Desktop', fiveHour: '5 hours', weekly: 'Weekly', remaining: 'Remaining' }
};

export function makeActivity(start, data = {}, language = config.language) {
  const labels = copy[language] || copy.id;
  const name = data.mode ? labels.using + ' ' + data.mode : labels.fallback;
  const project = data.project?.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  const activity = { type: 0, details: fitLine([name, project].filter(Boolean).join(' · ')) };
  const model = [data.model, data.effort, data.speed && '(' + data.speed + '×)'].filter(Boolean).join(' ');
  const quota = [data.fiveHour != null && labels.fiveHour + ' ' + data.fiveHour + '%',
    data.weekly != null && labels.weekly + ' ' + data.weekly + '%'].filter(Boolean).join(' · ');
  const state = [model, quota && labels.remaining + ' ' + quota].filter(Boolean).join(' · ');
  if (state) activity.state = fitLine(state);
  if (config.showElapsed) activity.timestamps = { start };
  return activity;
}

export async function serve(pipe) {
  let status = { state: 'starting' };
  let client, confirmedCard, watcher;
  let stopping = false;

  function stop() {
    stopping = true;
    watcher?.kill();
  }
  const server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.setTimeout(2500, () => socket.destroy());
    socket.once('data', data => {
      if (data.toString().trim() === 'stop') {
        stop();
        socket.end('{"state":"stopping"}\n');
      } else socket.end(JSON.stringify({ ...status, pid: process.pid }) + '\n');
    });
  });
  try {
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(pipe, ok); });
  } catch (error) {
    if (error.code === 'EADDRINUSE') return;
    throw error;
  }
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  async function release() {
    if (client && !client.closed) {
      try { await client.setActivity(null); } finally { client.close(); }
    }
    client = undefined;
    confirmedCard = undefined;
  }
  async function update(observation) {
    const { start } = observation;
    if (start === 0) {
      await release();
      status = { state: 'waiting-for-chatgpt' };
      return;
    }
    if (!client || client.closed) {
      confirmedCard = undefined;
      client = await connectDiscord(config.clientId);
    }
    const card = makeActivity(start, desktopMetadata(observation));
    const key = JSON.stringify(card);
    if (confirmedCard === key) return;
    const result = await client.setActivity(card);
    confirmedCard = key;
    status = { state: 'discord-acknowledged', details: result?.details ?? card.details,
      activityState: result?.state ?? card.state,
      sessionStarted: new Date(start).toISOString(), acknowledgedAt: new Date().toISOString() };
  }
  try {
    while (!stopping) {
      watcher = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy',
        'Bypass', '-File', watcherPath], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      watcher.on('error', error => { status = { state: 'watcher-error', error: error.message }; });
      for await (const line of createInterface({ input: watcher.stdout, crlfDelay: Infinity })) {
        if (stopping) break;
        let observation;
        try { observation = JSON.parse(line); } catch { continue; }
        if (!Number.isSafeInteger(observation?.start) || observation.start < 0) continue;
        try { await update(observation); }
        catch (error) {
          client?.close();
          client = undefined;
          status = { state: 'waiting-for-discord', error: error.message };
        }
      }
      if (!stopping) {
        status = { state: 'watcher-restarting' };
        await release().catch(() => {});
        await delay(3000);
      }
    }
  } finally {
    watcher?.kill();
    await release().catch(() => {});
    server.close();
  }
}

import { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync, readSync, readFileSync, fstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
function database(file, fn) {
  let db;
  try { db = new DatabaseSync(join(home, file), { readOnly: true }); return fn(db); }
  catch { return undefined; } finally { db?.close(); }
}
function setting(db, scope, key) {
  const row = db.prepare('SELECT value FROM settings WHERE scope=? AND key=?').get(scope, key);
  return row ? JSON.parse(row.value) : undefined;
}
export function parseRoute(route) {
  if (!route || route === '/') return {};
  if (!route.startsWith('/') || route.startsWith('//')) return {};
  const url = new URL(route, 'https://local.invalid');
  if (url.searchParams.has('temporary-chat')) return { mode: 'ChatGPT' };
  const path = url.pathname;
  const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
  const local = path.match(new RegExp('^/local/(' + uuid + ')$', 'i'));
  if (local) return { mode: 'Codex', thread: !url.searchParams.has('hostId') ||
    url.searchParams.get('hostId') === 'local' ? local[1] : undefined };
  const chat = path.match(new RegExp('^/c/(' + uuid + ')$', 'i'));
  if (chat) return { mode: 'ChatGPT', thread: chat[1] };
  const project = path.match(new RegExp('^/g/(g-p-[a-f0-9]{32})(?:-[^/]+)?/(?:project|c/(' + uuid + '))$', 'i'));
  return project ? { mode: 'ChatGPT', projectId: project[1], thread: project[2] } : {};
}

export function remaining(limits, mode, now = Date.now()) {
  if (limits?.limit_id !== ({ Codex: 'codex', ChatGPT: 'chatgpt' })[mode] || !mode) return {};
  const result = {};
  for (const window of [limits?.primary, limits?.secondary]) {
    if (!window || !(window.resets_at * 1000 > now) || !Number.isFinite(window.used_percent) ||
        window.used_percent < 0 || window.used_percent > 100) continue;
    const key = { 300: 'fiveHour', 10080: 'weekly' }[window.window_minutes];
    if (key) result[key] = Math.round(100 - window.used_percent);
  }
  return result;
}

function titleMatches(titles, ...values) {
  return values.some(v => typeof v === 'string' && v.trim() &&
    titles.includes(createHash('sha256').update(v.trim()).digest('hex')));
}

function quotaFromRollout(path, start, end, mode) {
  if (!path || !resolve(path).toLowerCase().startsWith((resolve(home, 'sessions') + sep).toLowerCase())) return {};
  let fd;
  try {
    fd = openSync(path, 'r');
    const size = Math.min(fstatSync(fd).size, end ?? Infinity);
    const offset = Math.max(0, start ?? 0, size - 512 * 1024);
    const bytes = Buffer.alloc(Math.max(0, size - offset));
    const n = readSync(fd, bytes, 0, bytes.length, offset);
    const lines = bytes.subarray(0, n).toString().split('\n');
    for (const line of lines.reverse()) {
      if (!line.startsWith('{"timestamp":') || !line.includes('"type":"token_count"')) continue;
      let record;
      try { record = JSON.parse(line); } catch { continue; }
      if (record.type === 'event_msg' && record.payload?.type === 'token_count' &&
          record.payload.rate_limits?.limit_id === (mode === 'Codex' ? 'codex' : 'chatgpt'))
        return remaining(record.payload.rate_limits, mode);
    }
  } catch { /* Active files can rotate during an app update. */ }
  finally { if (fd !== undefined) closeSync(fd); }
  return {};
}

function processedModel(id, turn) {
  if (!turn || !/^[\da-f-]{36}$/i.test(turn)) return {};
  const tag = database('logs_2.sqlite', db => db.prepare(
    "SELECT feedback_log_body AS body FROM logs WHERE thread_id=? AND target='feedback_tags' " +
    "AND module_path='codex_core::session::turn' AND instr(feedback_log_body,?)>0 " +
    "AND instr(feedback_log_body,' tags_json=')>0 ORDER BY id DESC LIMIT 1"
  ).get(id, 'run_sampling_request{turn_id=' + turn + ' '));
  if (!tag) return {};
  const pos = tag.body.lastIndexOf(' tags_json=');
  const header = tag.body.slice(0, pos);
  const slug = header.match(/: model="([a-zA-Z0-9._-]+)"/)?.[1];
  if (!slug) return {};
  const effort = header.match(/\beffort=Some\((Minimal|Low|Medium|High|XHigh|Max|Ultra)\)/i)?.[1]?.toLowerCase();
  const model = slug.replace(/^gpt-/i, 'GPT-').replace(/-(astra|sol|terra|luna)\b/gi,
    (_, family) => ' ' + family[0].toUpperCase() + family.slice(1).toLowerCase());
  let speed;
  try {
    const tier = JSON.parse(tag.body.slice(pos + ' tags_json='.length)).service_tier;
    const catalog = JSON.parse(readFileSync(join(home, 'models_cache.codex_work_desktop.json'), 'utf8'));
    const entry = catalog.models?.find(m => m.slug === slug)?.service_tiers?.find(t => t.id === tier);
    speed = entry?.description?.match(/\b(\d+(?:\.\d+)?)\s*[x×]\s+speed\b/i)?.[1];
  } catch { /* Only a tier confirmed for this model can supply a multiplier. */ }
  return { model, effort, speed };
}

function localThread(id, titles, mode) {
  const row = database('state_5.sqlite', db => db.prepare(
    'SELECT t.name,t.title,t.cwd,t.rollout_path,coalesce(p.name,' +
    '(SELECT pr.name FROM project_roots r JOIN projects pr ON pr.id=r.project_id ' +
    'WHERE r.path=t.cwd COLLATE NOCASE OR (char(92,92,63,92)||r.path)=t.cwd COLLATE NOCASE LIMIT 1)) AS project FROM threads t ' +
    'LEFT JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.archived=0').get(id));
  if (!row || !titleMatches(titles, row.name, row.title)) return undefined;
  const snapshot = { mode, project: row.project || (mode === 'Codex' ? basename(row.cwd || '') : undefined) };
  const turns = database('thread_history_1.sqlite', db => db.prepare(
    'SELECT turn_id,rollout_byte_offset,rollout_end_byte_offset FROM thread_turns ' +
    'WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 2').all(id)) || [];
  for (const turn of turns) {
    const model = processedModel(id, turn.turn_id);
    if (model.model) return { ...snapshot, ...model,
      ...quotaFromRollout(row.rollout_path, turn.rollout_byte_offset, turn.rollout_end_byte_offset, mode) };
  }
  return snapshot;
}

export function desktopMetadata(hint) {
  const titles = Array.isArray(hint.titles) ? hint.titles : [];
  let mode = hint.mode;
  const detected = database('.codex-global-state.sqlite', db => {
    const owner = setting(db, 'global', 'electron-renderer-content-owner');
    if (typeof owner !== 'string' || !/^[\da-f]{64}$/i.test(owner)) return { mode };
    const scope = 'electron-owner-atoms:' + owner;
    const route = parseRoute(setting(db, scope, 'desktop-last-route-v1'));
    if (route.mode === 'Codex' && route.thread) {
    const threadMode = mode || route.mode;
    const snapshot = localThread(route.thread, titles, threadMode);
    if (!snapshot) return { mode };
    if (mode === 'ChatGPT') {
      delete snapshot.fiveHour;
      delete snapshot.weekly;
    }
    return snapshot;
    }
    if (route.mode !== 'ChatGPT' || mode === 'Codex') return { mode };
    const index = route.thread && database('sqlite/codex.db', d => d.prepare(
      "SELECT display_title,project_id,host_id FROM local_thread_catalog WHERE thread_id=? AND source_kind='chatgpt'"
    ).all(route.thread));
    const sidebar = setting(db, scope, 'chatgpt-sidebar-state-v2') || {};
    const match = index && index.find(r => titleMatches(titles, r.display_title));
    if (route.thread && !match) return { mode };
    const projectId = route.projectId || match?.project_id;
    const account = match?.host_id?.split(':')[1];
    const projects = account ? sidebar[account]?.projects || [] : Object.values(sidebar).flatMap(v => v.projects || []);
    const project = projectId && projects.find(p => p.id === projectId)?.name;
    if (!route.thread && route.projectId && !titleMatches(titles, project)) return { mode };
    return { mode: 'ChatGPT', project: project || undefined };
  });
  return detected || { mode };
}

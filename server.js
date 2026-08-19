import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const PORT = process.env.PORT || 3000;
const publicDir = join(process.cwd(), 'public');
const rooms = new Map(), clients = new Map();
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const cleanName = (x) => String(x || '').trim().slice(0, 20);
function roomCode() { const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code; do code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); while (rooms.has(code)); return code; }
function currentRoom(id) { return rooms.get(clients.get(id)?.roomCode); }
function view(room) { return { code: room.code, ownerId: room.ownerId, phase: room.phase, countdown: room.countdown, draw: !!room.draw, winners: room.winners || [], players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, ready: p.ready, locked: !!p.choice, choice: room.phase === 'results' ? p.choice : null })) }; }
function emit(id, event, data) { clients.get(id)?.res?.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
function publish(room) { const data = view(room); room.players.forEach((p) => emit(p.id, 'room:update', data)); }
function leave(id) { const client = clients.get(id), room = currentRoom(id); if (!client || !room) return; room.players.delete(id); client.roomCode = null; if (room.ownerId === id) room.ownerId = room.players.keys().next().value || null; if (!room.players.size) { if (room.timer) clearTimeout(room.timer); rooms.delete(room.code); } else { publish(room); maybeCountdown(room); } }
function setResults(room) { const players = [...room.players.values()], used = [...new Set(players.map((p) => p.choice))]; room.draw = used.length !== 2; room.winners = room.draw ? [] : players.filter((p) => ({ rock: 'scissors', scissors: 'paper', paper: 'rock' })[p.choice] === used.find((other) => other !== p.choice)).map((p) => p.id); }
function maybeCountdown(room) { if (room.phase !== 'choosing' || room.timer || !room.players.size || ![...room.players.values()].every((p) => p.choice)) return; room.phase = 'countdown'; room.countdown = 3; publish(room); const tick = () => { room.countdown--; if (room.countdown) { publish(room); room.timer = setTimeout(tick, 1000); } else { room.timer = null; room.phase = 'results'; setResults(room); publish(room); } }; room.timer = setTimeout(tick, 1000); }
function respond(res, body, status = 200) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); }
async function act(id, body) {
  const client = clients.get(id); if (!client) return { error: 'Connection expired. Please refresh.' };
  if (body.type === 'create') { const playerName = cleanName(body.name); if (!playerName) return { error: 'Please enter your name.' }; leave(id); const room = { code: roomCode(), ownerId: id, phase: 'lobby', players: new Map(), countdown: null, timer: null, winners: [], draw: false }; room.players.set(id, { id, name: playerName, ready: false, choice: null }); rooms.set(room.code, room); client.roomCode = room.code; publish(room); return { ok: true, room: view(room) }; }
  if (body.type === 'join') { const room = rooms.get(String(body.code || '').trim().toUpperCase()), playerName = cleanName(body.name); if (!playerName) return { error: 'Please enter your name.' }; if (!room) return { error: 'Room not found.' }; if (room.phase !== 'lobby') return { error: 'This game has already started.' }; if (room.players.size >= 8) return { error: 'This room is full (maximum 8 players).' }; leave(id); room.players.set(id, { id, name: playerName, ready: false, choice: null }); client.roomCode = room.code; publish(room); return { ok: true, room: view(room) }; }
  const room = currentRoom(id), player = room?.players.get(id); if (!room || !player) return { error: 'You are not in a room.' };
  if (body.type === 'ready' && room.phase === 'lobby') player.ready = !player.ready;
  if (body.type === 'start' && room.phase === 'lobby' && room.ownerId === id && room.players.size >= 2) { room.phase = 'choosing'; room.players.forEach((p) => p.choice = null); }
  if (body.type === 'choose' && room.phase === 'choosing' && !player.choice && ['rock', 'scissors', 'paper'].includes(body.choice)) { player.choice = body.choice; publish(room); maybeCountdown(room); return { ok: true }; }
  if (body.type === 'again' && room.phase === 'results') { room.phase = 'choosing'; room.draw = false; room.winners = []; room.players.forEach((p) => p.choice = null); }
  if (body.type === 'leave') { leave(id); return { ok: true }; }
  publish(room); return { ok: true };
}
createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/events') { const id = randomUUID(); clients.set(id, { res, roomCode: null }); res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' }); emit(id, 'connected', { clientId: id }); req.on('close', () => { leave(id); clients.delete(id); }); return; }
  if (url.pathname === '/action' && req.method === 'POST') { let raw = ''; req.on('data', (chunk) => raw += chunk); req.on('end', async () => { try { respond(res, await act(req.headers['x-client-id'], JSON.parse(raw || '{}'))); } catch { respond(res, { error: 'Invalid request.' }, 400); } }); return; }
  const pathname = url.pathname === '/' ? '/index.html' : url.pathname; if (pathname.includes('..')) return res.writeHead(400).end('Bad request');
  try { const file = await readFile(join(publicDir, pathname)); res.writeHead(200, { 'Content-Type': mime[extname(pathname)] || 'application/octet-stream' }); res.end(file); } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, '0.0.0.0', () => console.log(`Rock Paper Scissors is running at http://localhost:${PORT}`));

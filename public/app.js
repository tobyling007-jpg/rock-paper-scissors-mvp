let clientId = null;
let room = null;
let screen = 'home';
const app = document.querySelector('#app');
const labels = { rock: ['✊', 'Rock'], scissors: ['✌️', 'Scissors'], paper: ['✋', 'Paper'] };

const events = new EventSource('/events');
events.addEventListener('connected', (event) => { clientId = JSON.parse(event.data).clientId; });
events.addEventListener('room:update', (event) => { room = JSON.parse(event.data); screen = room.phase; render(); });
events.onerror = () => flash('Could not reach the game server.');
async function send(type, extra = {}) { const response = await fetch('/action', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientId }, body: JSON.stringify({ type, ...extra }) }); return response.json(); }

function escapeHtml(text) { const d = document.createElement('div'); d.textContent = text; return d.innerHTML; }
function flash(message) { document.querySelector('#message')?.replaceChildren(message); }
function button(text, action, className = '') { return `<button class="${className}" data-action="${action}">${text}</button>`; }
function players(list, reveal = false) {
  return `<ul class="players">${list.map((p) => `<li><span>${escapeHtml(p.name)}${p.id === room.ownerId ? ' <small>Host</small>' : ''}</span><strong>${reveal ? `${labels[p.choice]?.[0] || '—'} ${labels[p.choice]?.[1] || ''}` : p.locked ? 'Locked ✓' : p.ready ? 'Ready ✓' : 'Waiting'}</strong></li>`).join('')}</ul>`;
}
function render() {
  if (screen === 'home') app.innerHTML = `<section class="card hero"><p class="eyebrow">MULTIPLAYER PARTY GAME</p><h1>Rock<br>Paper<br>Scissors</h1><p>2–8 players · one room · one winner</p>${button('Create Room', 'show-create', 'primary')}${button('Join Room', 'show-join')}</section>`;
  if (screen === 'create') form('Create a room', 'Your name', 'create');
  if (screen === 'join') form('Join a room', 'Your name', 'join', true);
  if (screen === 'lobby') {
    const me = room.players.find((p) => p.id === clientId);
    app.innerHTML = `<section class="card"><p class="eyebrow">ROOM CODE</p><h1 class="code">${room.code}</h1><p>Share this code with your friends.</p><h2>Players (${room.players.length}/8)</h2>${players(room.players)}${button(me?.ready ? 'Ready ✓' : 'Tap when ready', 'ready', me?.ready ? 'selected' : '')}${clientId === room.ownerId ? button(room.players.length < 2 ? 'Need 2 players to start' : 'Start Game', 'start', 'primary') : '<p class="hint">The host will start the game.</p>'}${button('Leave room', 'leave', 'link')}</section>`;
  }
  if (screen === 'choosing') {
    const me = room.players.find((p) => p.id === clientId);
    app.innerHTML = `<section class="card"><p class="eyebrow">ROOM ${room.code}</p><h1>Make your choice</h1>${me?.locked ? `<div class="locked">✓ Choice locked<br><small>Waiting for the others…</small></div>` : `<div class="choices">${Object.entries(labels).map(([key, [emoji, name]]) => `<button class="choice" data-choice="${key}"><span>${emoji}</span>${name}</button>`).join('')}</div>`}<h2>Players</h2>${players(room.players)}</section>`;
  }
  if (screen === 'countdown') app.innerHTML = `<section class="card center"><p class="eyebrow">EVERYONE IS LOCKED</p><h1>Reveal in</h1><div class="count">${room.countdown}</div><p>Get ready!</p></section>`;
  if (screen === 'results') {
    const winnerNames = room.players.filter((p) => room.winners.includes(p.id)).map((p) => escapeHtml(p.name)).join(', ');
    app.innerHTML = `<section class="card"><p class="eyebrow">ROUND RESULT</p><h1>${room.draw ? 'Draw' : 'Winner'}</h1>${room.draw ? '<p>Everyone chose the same gesture, or all three gestures appeared.</p>' : `<p class="winner">🏆 ${winnerNames}</p>`}<h2>Choices</h2>${players(room.players, true)}${button('Play Again', 'again', 'primary')}${button('Leave room', 'leave', 'link')}</section>`;
  }
  bind();
}
function form(title, label, action, needsCode = false) {
  app.innerHTML = `<section class="card"><p class="eyebrow">ROCK PAPER SCISSORS</p><h1>${title}</h1><form id="room-form">${needsCode ? '<label>Room code<input id="code" maxlength="5" autocomplete="off" autocapitalize="characters" required></label>' : ''}<label>${label}<input id="name" maxlength="20" autocomplete="name" required autofocus></label><p id="message" class="error"></p><button class="primary" type="submit">${title}</button></form>${button('Back', 'home', 'link')}</section>`;
  document.querySelector('#room-form').addEventListener('submit', async (event) => { event.preventDefault(); const reply = await send(action, { name: document.querySelector('#name').value, code: document.querySelector('#code')?.value }); if (reply.error) return flash(reply.error); room = reply.room; screen = 'lobby'; render(); });
}
function bind() {
  app.querySelectorAll('[data-action]').forEach((el) => el.addEventListener('click', () => {
    const action = el.dataset.action;
    if (action === 'show-create') { screen = 'create'; render(); }
    else if (action === 'show-join') { screen = 'join'; render(); }
    else if (action === 'home') { screen = 'home'; render(); }
    else if (action === 'ready') send('ready');
    else if (action === 'start') send('start');
    else if (action === 'again') send('again');
    else if (action === 'leave') { send('leave'); room = null; screen = 'home'; render(); }
  }));
  app.querySelectorAll('[data-choice]').forEach((el) => el.addEventListener('click', () => send('choose', { choice: el.dataset.choice })));
}
render();

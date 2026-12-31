// Liaison directe entre deux navigateurs. Le service public PeerJS sert à les mettre en relation grâce au code.
import { Peer } from 'peerjs';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans I, L, O, 0 ni 1, faciles à confondre
const PREFIX = 'kaolin-duel-v1-';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

const MESSAGES = {
  'peer-unavailable': 'Aucune partie avec ce code. Vérifie le code avec ton ami.',
  'browser-incompatible': 'Ce navigateur ne permet pas de jouer en ligne.',
};
const messageFor = (err) => MESSAGES[err?.type] ?? 'Connexion impossible. Vérifie ta connexion, puis réessaie.';

// on : { code, open, data, fail, lost }. Renvoie { send, close }.
export function openRoom(code, on) {
  const host = !code;
  let peer, conn, timer, last = 0, over = false;

  const close = () => { over = true; clearInterval(timer); clearTimeout(wait); try { conn?.send({ t: 'bye' }); } catch { /* déjà fermé */ } setTimeout(() => peer?.destroy(), 100); };
  const stop = (kind, text) => { if (over) return; close(); on[kind](text); };
  const wait = host ? 0 : setTimeout(() => stop('fail', 'Ton ami ne répond pas. Un réseau strict (école, entreprise) peut bloquer la connexion.'), 15000);

  const adopt = (c) => {
    conn = c;
    c.on('open', () => {
      clearTimeout(wait);
      last = Date.now();
      timer = setInterval(() => {
        c.send({ t: 'ping' });
        if (Date.now() - last > 8000) stop('lost');
      }, 1000);
      if (host) on.open(); // l'invité attend « welcome » : la partie est peut-être pleine
      if (host) c.send({ t: 'welcome' });
    });
    c.on('data', (m) => {
      last = Date.now();
      if (over || !m || typeof m !== 'object') return;
      if (m.t === 'ping') return;
      if (m.t === 'bye') return stop('lost');
      if (m.t === 'full') return stop('fail', 'Cette partie est déjà pleine.');
      if (m.t === 'welcome') { if (!host) on.open(); return; }
      on.data(m);
    });
    c.on('close', () => stop('lost'));
  };

  const start = () => {
    const mine = host ? newCode() : undefined;
    peer = host ? new Peer(PREFIX + mine) : new Peer();
    peer.on('open', () => {
      if (over) return;
      if (host) { if (!conn) on.code(mine); } else if (!conn) adopt(peer.connect(PREFIX + code, { reliable: true, serialization: 'json' }));
    });
    peer.on('connection', (c) => {
      if (host && !conn) return adopt(c);
      c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); });
    });
    peer.on('disconnected', () => { if (!over && !peer.destroyed) peer.reconnect(); });
    peer.on('error', (err) => {
      if (host && !conn && err.type === 'unavailable-id') { peer.destroy(); return start(); }
      if (!conn?.open) stop('fail', messageFor(err)); // en pleine partie, la liaison directe suffit
    });
  };
  start();
  return { send: (m) => { if (conn?.open) conn.send(m); }, close };
}

// Hainnemi : serveur des parties en ligne (une "room" = un Durable Object par code de partie)
const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};

export class Room {
  constructor(ctx, env) { this.ctx = ctx; this.conns = new Map(); }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    let me = null;
    server.addEventListener('message', e => {
      if (typeof e.data !== 'string' || e.data.length > 16000) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'hello' && !me) {
        if (this.conns.size >= 30) { server.close(1008, 'Partie pleine'); return; }
        me = { peer: String(m.peer || '').slice(0, 40), by: String(m.by || '').slice(0, 40), presence: obj(m.presence), updatedAt: Date.now() };
        this.conns.set(server, me);
        server.send(JSON.stringify({ t: 'all', peers: [...this.conns.values()] }));
        this.broadcast({ t: 'u', p: me }, server);
      } else if (m.t === 'p' && me) {
        me.presence = obj(m.presence); me.updatedAt = Date.now();
        this.broadcast({ t: 'u', p: me }, server);
      } else if (m.t === 'ping') {
        try { server.send('{"t":"pong"}'); } catch {}
      }
    });
    const bye = () => {
      const x = this.conns.get(server);
      if (!x) return;
      this.conns.delete(server);
      this.broadcast({ t: 'l', peer: x.peer });
    };
    server.addEventListener('close', bye);
    server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    for (const ws of this.conns.keys()) if (ws !== except) { try { ws.send(data); } catch {} }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/ws\/([a-z0-9._-]{1,60})$/);
    if (m) return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    return new Response('Serveur de jeu Hainnemi', { status: 200 });
  }
};

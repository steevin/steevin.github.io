// WebRTC Peer-to-Peer Room Manager using PeerJS (works on static GitHub Pages)

const PEER_PREFIX = 'steefc-room-';

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export class MultiplayerClient {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.role = 'solo'; // 'solo' | 'host' | 'guest'
    this.roomCode = '';
    this.connected = false;
    this.handlers = {
      onStatus: () => {},
      onConnected: () => {},
      onDisconnected: () => {},
      onMessage: () => {},
    };
  }

  setHandlers(handlers) {
    this.handlers = { ...this.handlers, ...handlers };
  }

  disconnect() {
    this.connected = false;
    this.role = 'solo';
    this.roomCode = '';
    try { this.conn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.conn = null;
    this.peer = null;
  }

  createRoom() {
    this.disconnect();
    if (typeof window.Peer === 'undefined') {
      this.handlers.onStatus('Error: no se pudo cargar PeerJS. Revisa tu conexión.', 'error');
      return;
    }

    const code = generateRoomCode();
    this.roomCode = code;
    this.role = 'host';
    this.handlers.onStatus('Creando sala...', 'info');

    const peer = new window.Peer(PEER_PREFIX + code, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      this.handlers.onStatus(`Sala ${code} lista. Esperando al rival...`, 'ready', code);
    });

    peer.on('connection', (conn) => {
      if (this.conn && this.connected) {
        conn.close();
        return;
      }
      this.conn = conn;
      this.wireConnection(conn);
    });

    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // Rare collision: retry with a fresh code
        this.createRoom();
        return;
      }
      this.handlers.onStatus(`Error de conexión (${err.type || 'red'}). Intenta de nuevo.`, 'error');
    });
  }

  joinRoom(rawCode) {
    this.disconnect();
    if (typeof window.Peer === 'undefined') {
      this.handlers.onStatus('Error: no se pudo cargar PeerJS. Revisa tu conexión.', 'error');
      return;
    }

    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length < 4) {
      this.handlers.onStatus('Escribe el código de 4 caracteres de la sala.', 'error');
      return;
    }

    this.roomCode = code;
    this.role = 'guest';
    this.handlers.onStatus(`Conectando a la sala ${code}...`, 'info');

    const peer = new window.Peer(undefined, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + code, { reliable: false });
      this.conn = conn;
      this.wireConnection(conn);
    });

    peer.on('error', (err) => {
      const msg =
        err.type === 'peer-unavailable'
          ? `No se encontró la sala ${code}. Verifica el código.`
          : `Error al conectar (${err.type || 'red'}).`;
      this.handlers.onStatus(msg, 'error');
    });
  }

  wireConnection(conn) {
    conn.on('open', () => {
      this.connected = true;
      this.handlers.onStatus('¡Rival conectado! Iniciando partido...', 'connected', this.roomCode);
      this.handlers.onConnected(this.role, this.roomCode);
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object') {
        this.handlers.onMessage(data);
      }
    });

    conn.on('close', () => {
      const wasConnected = this.connected;
      this.connected = false;
      if (wasConnected) {
        this.handlers.onDisconnected();
      }
    });

    conn.on('error', () => {
      this.handlers.onStatus('Se perdió la conexión con el rival.', 'error');
    });
  }

  send(payload) {
    if (this.conn && this.connected) {
      try {
        this.conn.send(payload);
      } catch {}
    }
  }
}

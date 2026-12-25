export type MpConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting';

export interface RemotePlayerState {
  id: string;
  name: string;
  accent: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  inVehicle: boolean;
  vehicleType: string | null;
  vehicleColor: string;
  district: string;
  pose: string;
  wantedStars: number;
}

export interface MpChatMessage {
  id: string;
  playerId: string;
  name: string;
  accent: string;
  text: string;
  ts: number;
}

export interface MpClientSnapshot {
  status: MpConnectionStatus;
  room: string;
  selfId: string | null;
  playerName: string;
  players: RemotePlayerState[];
  chat: MpChatMessage[];
  error: string | null;
}

type SnapshotListener = (snap: MpClientSnapshot) => void;
type HornListener = (evt: { id: string; x: number; z: number; vehicleType: string | null }) => void;

const NAME_STORAGE_KEY = 'karachi_mp_name_v1';
const ROOM_STORAGE_KEY = 'karachi_mp_room_v1';

export class KarachiMultiplayerClient {
  private ws: WebSocket | null = null;
  private status: MpConnectionStatus = 'offline';
  private room = 'KARACHI';
  private playerName = '';
  private selfId: string | null = null;
  private players = new Map<string, RemotePlayerState>();
  private chat: MpChatMessage[] = [];
  private error: string | null = null;
  private reconnectTimer: number | null = null;
  private reconnectDelay = 1200;
  private manualDisconnect = true;
  private lastSendAt = 0;
  private lastSentSignature = '';
  private lastJoinPayload: Record<string, unknown> | null = null;

  private listeners = new Set<SnapshotListener>();
  private hornListeners = new Set<HornListener>();

  constructor() {
    try {
      this.playerName = localStorage.getItem(NAME_STORAGE_KEY) || '';
      const savedRoom = localStorage.getItem(ROOM_STORAGE_KEY);
      if (savedRoom) this.room = savedRoom;
    } catch {
      // ignore storage errors
    }
    if (!this.playerName) {
      this.playerName = `Driver-${Math.floor(1000 + Math.random() * 8999)}`;
    }
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  public onRemoteHorn(listener: HornListener): () => void {
    this.hornListeners.add(listener);
    return () => this.hornListeners.delete(listener);
  }

  public getSnapshot(): MpClientSnapshot {
    return {
      status: this.status,
      room: this.room,
      selfId: this.selfId,
      playerName: this.playerName,
      players: Array.from(this.players.values()),
      chat: this.chat,
      error: this.error,
    };
  }

  public getRemotePlayers(): RemotePlayerState[] {
    const out: RemotePlayerState[] = [];
    for (const p of this.players.values()) {
      if (p.id !== this.selfId) out.push(p);
    }
    return out;
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN;
  }

  public connect(name: string, room: string, initialPose: Record<string, unknown> = {}): void {
    const cleanName = name.trim().slice(0, 18) || this.playerName;
    const cleanRoom =
      room
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 12) || 'KARACHI';

    this.playerName = cleanName;
    this.room = cleanRoom;
    this.error = null;
    this.manualDisconnect = false;
    this.lastJoinPayload = { ...initialPose, name: cleanName, room: cleanRoom };

    try {
      localStorage.setItem(NAME_STORAGE_KEY, cleanName);
      localStorage.setItem(ROOM_STORAGE_KEY, cleanRoom);
    } catch {
      // ignore
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'join', ...this.lastJoinPayload });
      this.emit();
      return;
    }

    this.clearReconnect();
    this.openSocket();
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    this.clearReconnect();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.status = 'offline';
    this.selfId = null;
    this.players.clear();
    this.chat = [];
    this.emit();
  }

  public sendMove(state: {
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    inVehicle: boolean;
    vehicleType: string | null;
    vehicleColor: string;
    district: string;
    pose: string;
    wantedStars: number;
  }): void {
    if (!this.isConnected()) return;
    const now = performance.now();
    const sig = `${state.x.toFixed(1)},${state.y.toFixed(1)},${state.z.toFixed(1)},${state.heading.toFixed(2)},${state.inVehicle},${state.vehicleType ?? ''},${state.pose}`;
    const minInterval = sig === this.lastSentSignature ? 1100 : 80; // ~12.5Hz moving, ~1Hz idle
    if (now - this.lastSendAt < minInterval) return;
    this.lastSendAt = now;
    this.lastSentSignature = sig;
    this.lastJoinPayload = { name: this.playerName, room: this.room, ...state };
    this.send({ type: 'move', ...state });
  }

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 180);
    if (!clean || !this.isConnected()) return;
    this.send({ type: 'chat', text: clean });
  }

  public sendHorn(): void {
    if (!this.isConnected()) return;
    this.send({ type: 'horn' });
  }

  private openSocket(): void {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    this.status = this.status === 'offline' ? 'connecting' : 'reconnecting';
    this.emit();

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'WebSocket unavailable.';
      this.scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectDelay = 1200;
      this.status = 'connected';
      this.error = null;
      this.send({
        type: 'join',
        ...(this.lastJoinPayload ?? { name: this.playerName, room: this.room }),
      });
      this.emit();
    };

    ws.onmessage = (evt) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'init') {
        this.selfId = String(msg.id || '');
        this.room = String(msg.room || this.room);
        this.players.clear();
        const arr = Array.isArray(msg.players) ? (msg.players as RemotePlayerState[]) : [];
        for (const p of arr) {
          if (p && p.id) this.players.set(p.id, p);
        }
        const chatArr = Array.isArray(msg.chat) ? (msg.chat as MpChatMessage[]) : [];
        this.chat = chatArr.slice(-30);
        this.emit();
        return;
      }

      if (type === 'player:joined' || type === 'player:updated') {
        const p = msg.player as RemotePlayerState | undefined;
        if (p && p.id) {
          this.players.set(p.id, p);
          this.emit();
        }
        return;
      }

      if (type === 'player:left') {
        const id = String(msg.id || '');
        if (id && this.players.delete(id)) {
          this.emit();
        }
        return;
      }

      if (type === 'chat:message') {
        const entry = msg.message as MpChatMessage | undefined;
        if (entry && entry.id && !this.chat.some((c) => c.id === entry.id)) {
          this.chat = [...this.chat.slice(-29), entry];
          this.emit();
        }
        return;
      }

      if (type === 'player:horn') {
        const evtData = {
          id: String(msg.id || ''),
          x: Number(msg.x) || 0,
          z: Number(msg.z) || 0,
          vehicleType: typeof msg.vehicleType === 'string' ? msg.vehicleType : null,
        };
        for (const listener of this.hornListeners) listener(evtData);
        return;
      }

      if (type === 'error') {
        this.error = String(msg.message || 'Multiplayer error');
        this.emit();
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.manualDisconnect) {
        this.status = 'offline';
        this.emit();
        return;
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.error = 'Connection interrupted — retrying...';
      this.emit();
    };
  }

  private scheduleReconnect(): void {
    this.status = 'reconnecting';
    this.emit();
    this.clearReconnect();
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualDisconnect) this.openSocket();
    }, this.reconnectDelay);
    this.reconnectDelay = Math.min(8000, Math.round(this.reconnectDelay * 1.6));
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private send(payload: object): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public dispose(): void {
    this.disconnect();
    this.listeners.clear();
    this.hornListeners.clear();
  }
}

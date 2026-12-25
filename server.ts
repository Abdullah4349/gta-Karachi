import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT) || 3000;
const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html')));

// Dedicated v1beta clients per gemini-api skill guidelines
const mediaBetaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

type StationId = 'synthwave' | 'qawwali' | 'retro_fm' | 'lofi';

const STATION_PROMPTS: Record<StationId, string> = {
  synthwave:
    'A 75-second instrumental coastal synthwave driving track inspired by sunset along Clifton Sea View in Karachi. Warm analog bassline, glowing retro arpeggios, crisp gated drums, subtle breezy guitar lead, nostalgic open-road energy.',
  qawwali:
    'A 75-second upbeat instrumental fusion track inspired by Karachi bazaar nights and modern Pakistani qawwali pulse. Energetic tabla and dholak groove, harmonium motifs, electric bass, rhythmic handclaps, festive driving energy.',
  retro_fm:
    'A 75-second instrumental 1980s Pakistani pop-funk FM radio driving groove inspired by cruising Shahrah-e-Faisal at night. Punchy slap bass, bright brassy synths, funky guitar chops, tight upbeat drums.',
  lofi:
    'A 75-second instrumental chill late-night lo-fi track inspired by Burns Road tea stalls in Karachi. Warm Rhodes electric piano chords, soft vinyl texture, gentle plucked sitar/guitar accents, mellow boom-bap drums.',
};

interface CachedMusicTrack {
  station: StationId;
  prompt: string;
  interactionId: string;
  mimeType: 'audio/mpeg' | 'audio/wav';
  buffer: Buffer;
  lyrics: string;
  createdAt: number;
}

const musicCache = new Map<string, CachedMusicTrack>();
const ttsCache = new Map<string, Buffer>();
const MAX_TTS_CACHE = 80;

const VALID_STATIONS = new Set<StationId>(['synthwave', 'qawwali', 'retro_fm', 'lofi']);

const VOICE_MAP: Record<string, { voice: string; style: string; language: string }> = {
  calm: {
    voice: 'Puck',
    style: 'Warm, relaxed Karachi street resident speaking casually and naturally',
    language: 'en-US',
  },
  vendor: {
    voice: 'Fenrir',
    style: 'Lively, welcoming street chai and food vendor calling out cheerfully over bazaar ambience',
    language: 'en-US',
  },
  police: {
    voice: 'Charon',
    style: 'Firm, authoritative traffic police officer speaking clearly and calmly',
    language: 'en-US',
  },
  dispatch: {
    voice: 'Charon',
    style: 'Urgent, crisp police radio dispatcher reporting live pursuit status concisely',
    language: 'en-US',
  },
  tough: {
    voice: 'Fenrir',
    style: 'Low, gritty, street-smart tone, unimpressed and direct',
    language: 'en-US',
  },
  scared: {
    voice: 'Zephyr',
    style: 'Breathless, panicked, hurried bystander warning others to stay away',
    language: 'en-US',
  },
  angry: {
    voice: 'Fenrir',
    style: 'Sharp, annoyed, raised voice telling someone to back off immediately',
    language: 'en-US',
  },
  ambient: {
    voice: 'Kore',
    style: 'Natural everyday conversational bystander remark in passing',
    language: 'en-US',
  },
};

// ===== FREE WEBSOCKET MULTIPLAYER SERVER (Zero External Cost) =====

const ALLOWED_VEHICLES = new Set([
  'mehran',
  'alto',
  'corolla',
  'civic',
  'qingqi',
  'cd70',
  'yamaha',
  'bus',
  'boat',
]);

const PLAYER_COLORS = ['#22d3ee', '#38bdf8', '#a78bfa', '#34d399', '#fb7185', '#fbbf24', '#f472b6', '#2dd4bf'];
const WORLD_BOUND = 4200;
const MAX_ROOM_PLAYERS = 24;
const MAX_CHAT_HISTORY = 35;

interface ServerPlayer {
  id: string;
  name: string;
  accent: string;
  room: string;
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
  lastMoveAt: number;
  lastChatAt: number;
  lastHornAt: number;
  alive: boolean;
  ws: WebSocket;
}

interface RoomChatMessage {
  id: string;
  playerId: string;
  name: string;
  accent: string;
  text: string;
  ts: number;
}

interface MpRoom {
  id: string;
  players: Map<string, ServerPlayer>;
  chat: RoomChatMessage[];
}

const mpRooms = new Map<string, MpRoom>();

function sanitizeRoomCode(raw: unknown): string {
  const cleaned = String(raw || 'KARACHI')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
  return cleaned.length >= 2 ? cleaned : 'KARACHI';
}

function sanitizeName(raw: unknown, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 18);
  return cleaned || fallback;
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  const str = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(str) ? str : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function serializePlayer(p: ServerPlayer) {
  return {
    id: p.id,
    name: p.name,
    accent: p.accent,
    x: p.x,
    y: p.y,
    z: p.z,
    heading: p.heading,
    speed: p.speed,
    inVehicle: p.inVehicle,
    vehicleType: p.vehicleType,
    vehicleColor: p.vehicleColor,
    district: p.district,
    pose: p.pose,
    wantedStars: p.wantedStars,
  };
}

function getOrCreateRoom(roomId: string): MpRoom {
  let room = mpRooms.get(roomId);
  if (!room) {
    room = { id: roomId, players: new Map(), chat: [] };
    mpRooms.set(roomId, room);
  }
  return room;
}

function broadcastRoom(room: MpRoom, payload: object, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  for (const [id, p] of room.players.entries()) {
    if (excludeId && id === excludeId) continue;
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  }
}

function detachPlayer(player: ServerPlayer | null): void {
  if (!player) return;
  const room = mpRooms.get(player.room);
  if (!room) return;
  if (room.players.delete(player.id)) {
    broadcastRoom(room, { type: 'player:left', id: player.id });
    if (room.players.size === 0 && room.id !== 'KARACHI') {
      mpRooms.delete(room.id);
    }
  }
}

function sendUpstreamError(res: Response, err: unknown, context: string) {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (typeof err === 'object' && err !== null && 'status' in err && Number((err as { status?: unknown }).status)) ||
    (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')
      ? 429
      : raw.includes('403') || raw.includes('PERMISSION_DENIED')
        ? 403
        : raw.includes('401') || raw.includes('API_KEY_INVALID')
          ? 401
          : raw.includes('404') || raw.includes('NOT_FOUND')
            ? 404
            : 500);

  let userMessage = `${context} failed.`;
  if (!process.env.GEMINI_API_KEY) {
    userMessage = 'API key is not configured in Settings > Secrets.';
  } else if (statusMatch === 429) {
    userMessage = 'Quota exceeded or paid API key required in Settings > Secrets.';
  } else if (statusMatch === 403 || statusMatch === 401) {
    userMessage = 'Please check or select a valid API key in Settings > Secrets.';
  } else if (raw) {
    userMessage = raw.slice(0, 220);
  }

  console.error(`[API ${context}]`, raw);
  res.status(statusMatch >= 400 && statusMatch < 600 ? statusMatch : 500).json({ error: userMessage });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Live free multiplayer rooms directory
  app.get('/api/mp/rooms', (_req: Request, res: Response) => {
    const list = Array.from(mpRooms.values()).map((r) => ({
      id: r.id,
      players: r.players.size,
      maxPlayers: MAX_ROOM_PLAYERS,
    }));
    if (!list.some((r) => r.id === 'KARACHI')) {
      list.unshift({ id: 'KARACHI', players: 0, maxPlayers: MAX_ROOM_PLAYERS });
    }
    res.json({ rooms: list });
  });

  // Health + cached track metadata (no keys exposed)
  app.get('/api/audio/status', (_req: Request, res: Response) => {
    const stations: Record<string, { interactionId: string; mimeType: string; prompt: string; createdAt: number }> = {};
    for (const [key, track] of musicCache.entries()) {
      stations[key] = {
        interactionId: track.interactionId,
        mimeType: track.mimeType,
        prompt: track.prompt,
        createdAt: track.createdAt,
      };
    }
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY),
      cachedStations: stations,
      ttsCacheSize: ttsCache.size,
    });
  });

  // Serve cached generated Lyria 4 audio bytes for a station
  app.get('/api/audio/music/cache/:station', (req: Request, res: Response) => {
    const station = String(req.params.station || '');
    const track = musicCache.get(station);
    if (!track) {
      res.status(404).json({ error: 'No generated track cached for this station.' });
      return;
    }
    res.setHeader('Content-Type', track.mimeType);
    res.setHeader('X-Interaction-Id', track.interactionId);
    res.setHeader('X-Track-Lyrics', encodeURIComponent(track.lyrics.slice(0, 600)));
    res.setHeader('Cache-Control', 'no-store');
    res.send(track.buffer);
  });

  // Generate full-length song or multi-turn edit using Lyria 4 (v1beta)
  app.post('/api/audio/music', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'API key is not configured in Settings > Secrets.' });
      return;
    }

    try {
      const body = req.body ?? {};
      const stationRaw = typeof body.station === 'string' ? body.station : 'synthwave';
      const station: StationId = VALID_STATIONS.has(stationRaw as StationId)
        ? (stationRaw as StationId)
        : 'synthwave';
      const customPrompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 600) : '';
      const previousInteractionId =
        typeof body.previousInteractionId === 'string' && body.previousInteractionId.trim().length > 0
          ? body.previousInteractionId.trim()
          : undefined;
      const format = body.format === 'wav' ? 'audio/wav' : 'audio/mpeg';

      const prompt = customPrompt || STATION_PROMPTS[station];

      const interaction = await mediaBetaAi.interactions.create({
        model: 'lyria-4',
        input: prompt,
        stream: false,
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
        ...(format === 'audio/wav' ? { response_format: { type: 'audio', mime_type: 'audio/wav' } } : {}),
      });

      const generatedAudio = interaction.output_audio;
      if (!generatedAudio?.data) {
        res.status(502).json({
          error: `No audio returned from Lyria 4 (status: ${interaction.status ?? 'unknown'})`,
        });
        return;
      }

      const mimeType: 'audio/mpeg' | 'audio/wav' =
        generatedAudio.mime_type === 'audio/wav' ? 'audio/wav' : 'audio/mpeg';
      const audioBuffer = Buffer.from(generatedAudio.data, 'base64');
      const lyrics = typeof interaction.output_text === 'string' ? interaction.output_text : '';

      if (audioBuffer.length <= 65 * 1024 * 1024) {
        musicCache.set(station, {
          station,
          prompt,
          interactionId: interaction.id ?? '',
          mimeType,
          buffer: audioBuffer,
          lyrics,
          createdAt: Date.now(),
        });
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Interaction-Id', interaction.id ?? '');
      res.setHeader('X-Track-Lyrics', encodeURIComponent(lyrics.slice(0, 600)));
      res.setHeader('Cache-Control', 'no-store');
      res.send(audioBuffer);
    } catch (err) {
      sendUpstreamError(res, err, 'Lyria 4 music generation');
    }
  });

  // Generate spoken NPC dialogue & police 15 dispatch radio voices using gemini-3.8-flash-lite-tts
  app.post('/api/audio/tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'API key is not configured in Settings > Secrets.' });
      return;
    }

    try {
      const body = req.body ?? {};
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 260) : '';
      const roleKey = typeof body.role === 'string' && body.role in VOICE_MAP ? body.role : 'calm';
      if (!text) {
        res.status(400).json({ error: 'Text is required for NPC speech.' });
        return;
      }

      const voicePreset = VOICE_MAP[roleKey];
      const cacheKey = `${roleKey}:${text}`;
      const cached = ttsCache.get(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.send(cached);
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: voicePreset.style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: voicePreset.language,
              voice: voicePreset.voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: `No voice audio returned (status: ${interaction.status ?? 'unknown'})` });
        return;
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');
      if (ttsCache.size >= MAX_TTS_CACHE) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, wavBuffer);

      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wavBuffer);
    } catch (err) {
      sendUpstreamError(res, err, 'NPC voice synthesis');
    }
  });

  if (!isProd) {
    // Cache static public assets & favicon on reloads to prevent proxy request bursts
    const publicDir = path.resolve(__dirname, 'public');
    app.use('/assets', express.static(path.join(publicDir, 'assets'), { maxAge: '10m' }));
    app.get('/favicon.ico', (_req: Request, res: Response) => {
      const iconPath = path.join(publicDir, 'favicon.ico');
      if (fs.existsSync(iconPath)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(iconPath);
      } else {
        res.status(204).end();
      }
    });

    // HMR is disabled in this environment; serve a WebSocket-free @vite/client shim
    // so CSS/React dev modules work without failed HMR WebSocket Unhandled Rejections.
    const noHmrViteClient = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(noHmrViteClient);
    });

    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        appType: 'spa',
      })
    );
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '10m',
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}index-`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  // Attach HTTP + WebSocket server on the SAME port (3000)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

  // Heartbeat keeps active connections clean and reaps ghosts
  const heartbeat = setInterval(() => {
    for (const room of mpRooms.values()) {
      for (const p of room.players.values()) {
        if (!p.alive) {
          p.ws.terminate();
          detachPlayer(p);
          continue;
        }
        p.alive = false;
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.ping();
        }
      }
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws: WebSocket) => {
    let currentPlayer: ServerPlayer | null = null;

    ws.on('pong', () => {
      if (currentPlayer) currentPlayer.alive = true;
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      const now = Date.now();

      if (type === 'ping') {
        if (currentPlayer) currentPlayer.alive = true;
        ws.send(JSON.stringify({ type: 'pong', ts: now }));
        return;
      }

      if (type === 'join') {
        const roomId = sanitizeRoomCode(msg.room);
        const room = getOrCreateRoom(roomId);
        if (room.players.size >= MAX_ROOM_PLAYERS && (!currentPlayer || currentPlayer.room !== roomId)) {
          ws.send(JSON.stringify({ type: 'error', message: `Room ${roomId} is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS}).` }));
          return;
        }

        // Leave previous room if switching
        if (currentPlayer && currentPlayer.room !== roomId) {
          detachPlayer(currentPlayer);
          currentPlayer = null;
        }

        const id = currentPlayer?.id ?? crypto.randomBytes(6).toString('hex');
        const accent = currentPlayer?.accent ?? PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
        const name = sanitizeName(msg.name, `Driver-${id.slice(0, 4).toUpperCase()}`);

        const player: ServerPlayer = {
          id,
          name,
          accent,
          room: roomId,
          x: clampNum(msg.x, -WORLD_BOUND, WORLD_BOUND, 0),
          y: clampNum(msg.y, -2, 60, 0),
          z: clampNum(msg.z, -WORLD_BOUND, WORLD_BOUND, 10),
          heading: clampNum(msg.heading, -Math.PI * 4, Math.PI * 4, 0),
          speed: clampNum(msg.speed, -60, 90, 0),
          inVehicle: Boolean(msg.inVehicle),
          vehicleType:
            typeof msg.vehicleType === 'string' && ALLOWED_VEHICLES.has(msg.vehicleType)
              ? msg.vehicleType
              : null,
          vehicleColor: sanitizeHexColor(msg.vehicleColor, '#f5a623'),
          district: sanitizeName(msg.district, 'Saddar'),
          pose: typeof msg.pose === 'string' ? msg.pose.slice(0, 12) : 'idle',
          wantedStars: Math.round(clampNum(msg.wantedStars, 0, 5, 0)),
          lastMoveAt: now,
          lastChatAt: 0,
          lastHornAt: 0,
          alive: true,
          ws,
        };

        const alreadyIn = room.players.has(id);
        room.players.set(id, player);
        currentPlayer = player;

        // Send full snapshot to joining client
        ws.send(
          JSON.stringify({
            type: 'init',
            id: player.id,
            room: roomId,
            accent: player.accent,
            players: Array.from(room.players.values()).map(serializePlayer),
            chat: room.chat.slice(-20),
          })
        );

        if (!alreadyIn) {
          broadcastRoom(room, { type: 'player:joined', player: serializePlayer(player) }, player.id);
        } else {
          broadcastRoom(room, { type: 'player:updated', player: serializePlayer(player) }, player.id);
        }
        return;
      }

      if (!currentPlayer) return;
      currentPlayer.alive = true;
      const room = mpRooms.get(currentPlayer.room);
      if (!room) return;

      if (type === 'move') {
        if (now - currentPlayer.lastMoveAt < 35) return; // Cap ~28Hz max
        currentPlayer.lastMoveAt = now;
        currentPlayer.x = clampNum(msg.x, -WORLD_BOUND, WORLD_BOUND, currentPlayer.x);
        currentPlayer.y = clampNum(msg.y, -2, 60, currentPlayer.y);
        currentPlayer.z = clampNum(msg.z, -WORLD_BOUND, WORLD_BOUND, currentPlayer.z);
        currentPlayer.heading = clampNum(msg.heading, -Math.PI * 4, Math.PI * 4, currentPlayer.heading);
        currentPlayer.speed = clampNum(msg.speed, -60, 90, 0);
        currentPlayer.inVehicle = Boolean(msg.inVehicle);
        currentPlayer.vehicleType =
          typeof msg.vehicleType === 'string' && ALLOWED_VEHICLES.has(msg.vehicleType)
            ? msg.vehicleType
            : null;
        currentPlayer.vehicleColor = sanitizeHexColor(msg.vehicleColor, currentPlayer.vehicleColor);
        currentPlayer.district = sanitizeName(msg.district, currentPlayer.district);
        currentPlayer.pose = typeof msg.pose === 'string' ? msg.pose.slice(0, 12) : 'idle';
        currentPlayer.wantedStars = Math.round(clampNum(msg.wantedStars, 0, 5, 0));

        broadcastRoom(room, { type: 'player:updated', player: serializePlayer(currentPlayer) }, currentPlayer.id);
        return;
      }

      if (type === 'chat') {
        if (now - currentPlayer.lastChatAt < 450) return; // Rate-limit spam
        const text = String(msg.text || '')
          .replace(/[<>]/g, '')
          .trim()
          .slice(0, 180);
        if (!text) return;
        currentPlayer.lastChatAt = now;
        const entry: RoomChatMessage = {
          id: crypto.randomBytes(4).toString('hex'),
          playerId: currentPlayer.id,
          name: currentPlayer.name,
          accent: currentPlayer.accent,
          text,
          ts: now,
        };
        room.chat.push(entry);
        if (room.chat.length > MAX_CHAT_HISTORY) {
          room.chat.shift();
        }
        broadcastRoom(room, { type: 'chat:message', message: entry });
        return;
      }

      if (type === 'horn') {
        if (now - currentPlayer.lastHornAt < 650) return;
        currentPlayer.lastHornAt = now;
        broadcastRoom(
          room,
          {
            type: 'player:horn',
            id: currentPlayer.id,
            x: currentPlayer.x,
            z: currentPlayer.z,
            vehicleType: currentPlayer.vehicleType,
          },
          currentPlayer.id
        );
      }
    });

    ws.on('close', () => {
      detachPlayer(currentPlayer);
      currentPlayer = null;
    });

    ws.on('error', () => {
      detachPlayer(currentPlayer);
      currentPlayer = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Karachi Streets] Server + Free Multiplayer WS running on http://localhost:${PORT} (${isProd ? 'prod' : 'dev'})`);
  });
}

void createServer();

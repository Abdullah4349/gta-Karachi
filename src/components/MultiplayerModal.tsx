import { FormEvent, useEffect, useRef, useState } from 'react';
import { Globe, LogOut, RefreshCw, Send, Users, X } from 'lucide-react';
import { MpClientSnapshot } from '../game/multiplayer';

const MODAL_BG = { backgroundColor: 'rgba(13, 18, 24, 0.96)' };

interface RoomListing {
  id: string;
  players: number;
  maxPlayers: number;
}

interface MultiplayerModalProps {
  snapshot: MpClientSnapshot;
  onConnect: (name: string, room: string) => void;
  onDisconnect: () => void;
  onSendChat: (text: string) => void;
  onClose: () => void;
}

export function MultiplayerModal({
  snapshot,
  onConnect,
  onDisconnect,
  onSendChat,
  onClose,
}: MultiplayerModalProps) {
  const [name, setName] = useState(snapshot.playerName);
  const [room, setRoom] = useState(snapshot.room || 'KARACHI');
  const [chatText, setChatText] = useState('');
  const [rooms, setRooms] = useState<RoomListing[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/mp/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms?: RoomListing[] };
        if (Array.isArray(data.rooms)) setRooms(data.rooms);
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    void loadRooms();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [snapshot.chat.length]);

  const handleJoin = (e?: FormEvent) => {
    e?.preventDefault();
    onConnect(name, room);
  };

  const handleSend = (e: FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText);
    setChatText('');
  };

  const isOnline = snapshot.status === 'connected';
  const statusColor =
    snapshot.status === 'connected'
      ? 'text-[#22c55e]'
      : snapshot.status === 'connecting' || snapshot.status === 'reconnecting'
        ? 'text-[#f5b31a]'
        : 'text-[#afa38d]';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#22d3ee]" />
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">
                Free Online Multiplayer
              </h2>
              <p className="text-xs text-[#cbbda4]">
                Drive Greater Karachi together for free · Status:{' '}
                <span className={`font-semibold capitalize ${statusColor}`}>{snapshot.status}</span>
                {isOnline ? ` · Room ${snapshot.room}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Multiplayer"
            className="p-2 text-[#cbbda4] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 overflow-y-auto gk-scroll">
          {/* Left column: join/room controls & roster */}
          <div className="md:col-span-5 space-y-4">
            <form onSubmit={handleJoin} className="space-y-2.5 rounded-md border border-white/10 bg-white/[0.025] p-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#cbbda4] mb-1">Display Name</label>
                <input
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded bg-black/40 border border-white/15 px-2.5 py-1.5 text-xs text-[#f7f2e8] focus:outline-none focus:border-[#22d3ee]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#cbbda4] mb-1">Room Code</label>
                <input
                  type="text"
                  maxLength={12}
                  value={room}
                  onChange={(e) => setRoom(e.target.value.toUpperCase())}
                  placeholder="KARACHI"
                  className="w-full rounded bg-black/40 border border-white/15 px-2.5 py-1.5 text-xs font-mono uppercase text-[#f7f2e8] focus:outline-none focus:border-[#22d3ee]"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 py-2 rounded bg-[#22d3ee] hover:bg-[#38e1fa] text-[#09121a] text-xs font-bold cursor-pointer"
                >
                  {isOnline && snapshot.room === room.trim().toUpperCase()
                    ? 'Update Name'
                    : isOnline
                      ? 'Switch Room'
                      : 'Join Free Lobby'}
                </button>
                {isOnline && (
                  <button
                    type="button"
                    onClick={onDisconnect}
                    title="Disconnect"
                    className="px-2.5 py-2 rounded border border-[#ef4444]/50 text-[#fca5a5] hover:bg-[#ef4444]/15 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {snapshot.error && <p className="text-[11px] text-[#fca5a5]">{snapshot.error}</p>}
            </form>

            {/* Active rooms */}
            <div className="rounded-md border border-white/10 bg-white/[0.025] p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-[#cbbda4]">Active Rooms</span>
                <button
                  type="button"
                  onClick={() => void loadRooms()}
                  className="text-[#afa38d] hover:text-white cursor-pointer"
                  title="Refresh Rooms"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto gk-scroll">
                {rooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRoom(r.id);
                      onConnect(name, r.id);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded text-xs bg-white/[0.03] hover:bg-white/[0.09] text-[#f7f2e8] cursor-pointer"
                  >
                    <span className="font-mono font-semibold">{r.id}</span>
                    <span className="text-[11px] font-mono text-[#22d3ee]">
                      {r.players}/{r.maxPlayers}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Online players in current room */}
            <div className="rounded-md border border-white/10 bg-white/[0.025] p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbbda4] mb-2">
                <Users className="w-3.5 h-3.5 text-[#22d3ee]" />
                Players in Room ({snapshot.players.length})
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto gk-scroll">
                {snapshot.players.length === 0 ? (
                  <p className="text-[11px] text-[#847c6e]">Join a room to see other drivers in real time.</p>
                ) : (
                  snapshot.players.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: p.accent }}
                        />
                        <span className="text-[#f7f2e8] truncate">
                          {p.name}
                          {p.id === snapshot.selfId ? ' (You)' : ''}
                        </span>
                      </span>
                      <span className="text-[10px] text-[#afa38d] whitespace-nowrap">
                        {p.inVehicle && p.vehicleType ? p.vehicleType.toUpperCase() : 'FOOT'} · {p.district}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right column: live room chat */}
          <div className="md:col-span-7 flex flex-col rounded-md border border-white/10 bg-white/[0.025] p-3 min-h-[280px]">
            <div className="text-[11px] font-semibold text-[#cbbda4] pb-2 border-b border-white/10">
              Room Chat {isOnline ? `· #${snapshot.room}` : '(Connect to chat)'}
            </div>
            <div className="flex-1 overflow-y-auto gk-scroll py-2.5 space-y-2 max-h-[280px]">
              {snapshot.chat.length === 0 ? (
                <p className="text-xs text-[#847c6e]">
                  Share this app URL with friends and enter the same room code (like <span className="font-mono text-[#22d3ee]">KARACHI</span>) to roam together free.
                </p>
              ) : (
                snapshot.chat.map((m) => (
                  <div key={m.id} className="text-xs leading-relaxed">
                    <span className="font-semibold" style={{ color: m.accent }}>
                      {m.name}:
                    </span>{' '}
                    <span className="text-[#ece4d4]">{m.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSend} className="pt-2 border-t border-white/10 flex gap-2">
              <input
                type="text"
                disabled={!isOnline}
                maxLength={180}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={isOnline ? 'Say hello to Karachi drivers...' : 'Join a room to chat'}
                className="flex-1 rounded bg-black/40 border border-white/15 px-3 py-2 text-xs text-[#f7f2e8] placeholder-[#847c6e] disabled:opacity-50 focus:outline-none focus:border-[#22d3ee]"
              />
              <button
                type="submit"
                disabled={!isOnline || !chatText.trim()}
                className="px-3 py-2 rounded bg-[#22d3ee] hover:bg-[#38e1fa] disabled:bg-white/15 disabled:text-white/40 text-[#09121a] cursor-pointer"
                aria-label="Send Chat Message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

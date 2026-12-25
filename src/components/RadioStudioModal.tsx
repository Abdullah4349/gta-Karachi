import { useState } from 'react';
import { Loader2, Music, Radio, Sparkles, Volume2, X } from 'lucide-react';
import { LyriaTrackMeta, RADIO_STATION_LABELS } from '../game/audio';
import { RadioStationId } from '../game/types';

const MODAL_BG = { backgroundColor: 'rgba(13, 18, 24, 0.96)' };

const STATIONS: Array<Exclude<RadioStationId, 'off'>> = ['synthwave', 'qawwali', 'retro_fm', 'lofi'];

const STATION_DESCRIPTIONS: Record<Exclude<RadioStationId, 'off'>, string> = {
  synthwave: 'Sunset coastal synthwave for Clifton Sea View',
  qawwali: 'Tabla, harmonium & electric bazaar fusion',
  retro_fm: '1980s Shahrah-e-Faisal funk & brass groove',
  lofi: 'Chill late-night Burns Road Rhodes & vinyl beats',
};

interface RadioStudioModalProps {
  activeStation: RadioStationId;
  getTrack: (station: RadioStationId) => LyriaTrackMeta | null;
  volumes: { music: number; sfx: number; voice: number };
  onSelectStation: (station: RadioStationId) => void;
  onRegisterTrack: (meta: LyriaTrackMeta, autoPlay: boolean) => void;
  onChangeVolumes: (music: number, sfx: number, voice: number) => void;
  onPreviewVoice: (text: string, role: 'calm' | 'vendor' | 'police' | 'dispatch') => void;
  onClose: () => void;
}

export function RadioStudioModal({
  activeStation,
  getTrack,
  volumes,
  onSelectStation,
  onRegisterTrack,
  onChangeVolumes,
  onPreviewVoice,
  onClose,
}: RadioStudioModalProps) {
  const [selected, setSelected] = useState<Exclude<RadioStationId, 'off'>>(
    activeStation === 'off' ? 'synthwave' : activeStation
  );
  const [prompt, setPrompt] = useState('');
  const [editPrompt, setEditPrompt] = useState('');
  const [format, setFormat] = useState<'mp3' | 'wav'>('mp3');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [localVol, setLocalVol] = useState(volumes);

  const existing = getTrack(selected);

  const handleGenerate = async (isEdit = false) => {
    setError(null);
    setStatusMsg(isEdit ? 'Editing track with Lyria 4...' : 'Composing full track with Lyria 4 (~20–45s)...');
    setGenerating(true);

    try {
      const payload: Record<string, unknown> = {
        station: selected,
        format,
      };
      if (isEdit && existing?.interactionId && editPrompt.trim()) {
        payload.previousInteractionId = existing.interactionId;
        payload.prompt = editPrompt.trim();
      } else if (prompt.trim()) {
        payload.prompt = prompt.trim();
      }

      const res = await fetch('/api/audio/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        let errText = `HTTP ${res.status}`;
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) errText = j.error;
        } catch {
          // ignore
        }
        setError(errText);
        setStatusMsg(null);
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const interactionId = res.headers.get('X-Interaction-Id') || '';
      const rawLyrics = res.headers.get('X-Track-Lyrics') || '';
      const lyrics = rawLyrics ? decodeURIComponent(rawLyrics) : '';
      const mimeType = blob.type || (format === 'wav' ? 'audio/wav' : 'audio/mpeg');

      onRegisterTrack(
        {
          station: selected,
          url,
          mimeType,
          interactionId,
          prompt: (isEdit ? editPrompt : prompt).trim() || STATION_DESCRIPTIONS[selected],
          lyrics,
        },
        true
      );
      setStatusMsg(`Ready & playing on ${RADIO_STATION_LABELS[selected]}!`);
      if (isEdit) setEditPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to music server.');
      setStatusMsg(null);
    } finally {
      setGenerating(false);
    }
  };

  const updateVol = (key: 'music' | 'sfx' | 'voice', value: number) => {
    const next = { ...localVol, [key]: value };
    setLocalVol(next);
    onChangeVolumes(next.music, next.sfx, next.voice);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-lg border border-white/15 overflow-hidden shadow-2xl"
        style={MODAL_BG}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Radio className="w-5 h-5 text-[#f5a623]" />
            <div>
              <h2 className="font-display text-2xl font-bold tracking-wide text-[#f7f2e8]">
                Karachi FM &amp; Sound Studio
              </h2>
              <p className="text-xs text-[#cbbda4]">
                Generate real full-length radio songs (Lyria 4) &amp; tune engine, city, and NPC voice levels
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Radio Studio"
            className="p-2 text-[#cbbda4] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto gk-scroll">
          {/* Station selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#cbbda4]">Select Radio Station</span>
              <button
                onClick={() => onSelectStation('off')}
                className={`text-xs px-2 py-0.5 rounded border cursor-pointer ${
                  activeStation === 'off'
                    ? 'border-[#ef4444] text-[#fca5a5] bg-[#ef4444]/15'
                    : 'border-white/15 text-[#afa38d] hover:text-white'
                }`}
              >
                Radio Off
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {STATIONS.map((id) => {
                const track = getTrack(id);
                const isSel = selected === id;
                const isPlaying = activeStation === id;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setSelected(id);
                      onSelectStation(id);
                    }}
                    className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                      isSel
                        ? 'border-[#f5a623] bg-[#f5a623]/12'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#f7f2e8]">{RADIO_STATION_LABELS[id]}</span>
                      <span className="text-[10px] font-mono uppercase text-[#f5b31a]">
                        {track ? 'Lyria 4' : isPlaying ? 'Live Synth' : ''}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#afa38d] mt-0.5">{STATION_DESCRIPTIONS[id]}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lyria 4 Generator */}
          <div className="rounded-md border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#f5a623]" />
                <span className="text-sm font-semibold text-[#f7f2e8]">
                  Compose Track for {RADIO_STATION_LABELS[selected]}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px]">
                {(['mp3', 'wav'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    className={`px-2 py-0.5 rounded uppercase font-mono border cursor-pointer ${
                      format === f
                        ? 'bg-[#f5a623] text-[#11151b] border-[#f5a623] font-bold'
                        : 'border-white/15 text-[#cbbda4]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Optional custom style (leave blank for default ${RADIO_STATION_LABELS[selected]} vibe)`}
              className="w-full rounded-md bg-black/40 border border-white/15 px-3 py-2 text-xs text-[#f7f2e8] placeholder-[#847c6e] focus:outline-none focus:border-[#f5a623]"
            />

            <div className="flex items-center gap-2">
              <button
                onClick={() => void handleGenerate(false)}
                disabled={generating}
                className="flex-1 py-2.5 rounded-md bg-[#f5a623] hover:bg-[#ffba42] disabled:bg-white/15 disabled:text-white/50 text-[#11151b] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-wait"
              >
                {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
                {generating ? 'Generating with Lyria 4...' : 'Generate Full Track (Lyria 4)'}
              </button>
            </div>

            {existing?.interactionId && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="text-[11px] text-[#cbbda4]">Edit current song (e.g. &quot;add electric guitar solo at 0:30&quot;)</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editPrompt}
                    onChange={(e) => setEditPrompt(e.target.value)}
                    placeholder="Describe change to apply to the current track..."
                    className="flex-1 rounded-md bg-black/40 border border-white/15 px-3 py-1.5 text-xs text-[#f7f2e8] placeholder-[#847c6e] focus:outline-none focus:border-[#f5a623]"
                  />
                  <button
                    onClick={() => void handleGenerate(true)}
                    disabled={generating || !editPrompt.trim()}
                    className="px-3.5 py-1.5 rounded-md border border-[#f5a623]/60 text-[#fde68a] hover:bg-[#f5a623]/15 disabled:opacity-40 text-xs font-semibold cursor-pointer"
                  >
                    Remix
                  </button>
                </div>
              </div>
            )}

            {statusMsg && <p className="text-xs text-[#22c55e]">{statusMsg}</p>}
            {error && (
              <p className="text-xs text-[#fca5a5] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded px-3 py-2">
                {error}
              </p>
            )}
          </div>

          {/* Audio Mixer */}
          <div className="rounded-md border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f7f2e8]">
              <Volume2 className="w-4 h-4 text-[#f5a623]" />
              Audio Mix
            </div>
            {(
              [
                { key: 'music', label: 'Radio & Music' },
                { key: 'sfx', label: 'Engines, Traffic & Ambience' },
                { key: 'voice', label: 'NPC Talks & Police Radio' },
              ] as const
            ).map((row) => (
              <div key={row.key}>
                <div className="flex justify-between text-xs text-[#cbbda4] mb-1">
                  <span>{row.label}</span>
                  <span className="font-mono tabular-nums text-[#f7f2e8]">{Math.round(localVol[row.key] * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={localVol[row.key]}
                  onChange={(e) => updateVol(row.key, parseFloat(e.target.value))}
                  className="w-full accent-[#f5a623] cursor-pointer"
                />
              </div>
            ))}
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                onClick={() => onPreviewVoice('Hot doodh patti chai and bun kabab right here! Beat the Karachi traffic.', 'vendor')}
                className="px-3 py-1.5 rounded border border-white/15 bg-white/[0.04] hover:bg-white/10 text-xs text-[#f7f2e8] cursor-pointer"
              >
                Test Vendor Voice
              </button>
              <button
                onClick={() => onPreviewVoice('Control 15: Suspect spotted near Saddar! All patrol units respond.', 'dispatch')}
                className="px-3 py-1.5 rounded border border-white/15 bg-white/[0.04] hover:bg-white/10 text-xs text-[#f7f2e8] cursor-pointer"
              >
                Test Police Radio
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

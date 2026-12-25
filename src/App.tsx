/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GameHud } from './components/GameHud';
import { TitleScreen } from './components/TitleScreen';
import { GtaKarachiEngine } from './game/engine';
import { MpClientSnapshot } from './game/multiplayer';
import { HudSnapshot } from './game/types';

const DevTelemetryPanel = lazy(() =>
  import('./components/DevTelemetryPanel').then((m) => ({ default: m.DevTelemetryPanel }))
);
const MobileControls = lazy(() =>
  import('./components/MobileControls').then((m) => ({ default: m.MobileControls }))
);
const AssetsManifestModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.AssetsManifestModal }))
);
const GarageModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.GarageModal }))
);
const MissionsModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.MissionsModal }))
);
const PauseModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.PauseModal }))
);
const WorldModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.WorldModal }))
);
const MultiplayerModal = lazy(() =>
  import('./components/MultiplayerModal').then((m) => ({ default: m.MultiplayerModal }))
);
const RadioStudioModal = lazy(() =>
  import('./components/RadioStudioModal').then((m) => ({ default: m.RadioStudioModal }))
);
const WorldMapModal = lazy(() =>
  import('./components/WorldMapModal').then((m) => ({ default: m.WorldMapModal }))
);

type ActiveModal = 'none' | 'map' | 'garage' | 'missions' | 'world' | 'assets' | 'radio' | 'mp';

function KarachiStreetsApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GtaKarachiEngine | null>(null);
  const modeRef = useRef<HudSnapshot['mode']>('title');
  const modalRef = useRef<ActiveModal>('none');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [forceMobileControls, setForceMobileControls] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [mpSnap, setMpSnap] = useState<MpClientSnapshot | null>(null);

  useEffect(() => {
    modalRef.current = modal;
  }, [modal]);

  useEffect(() => {
    setIsTouchDevice(
      window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0
    );
    const onTouchPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        setIsTouchDevice(true);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'Escape' && modalRef.current !== 'none') {
        e.preventDefault();
        e.stopPropagation();
        modalRef.current = 'none';
        setModal('none');
        engineRef.current?.setPaused(false);
        return;
      }
      if (modeRef.current === 'title') return;
      if (e.code === 'KeyP') setShowTelemetry((prev) => !prev);
      if (e.code === 'KeyM' && engineRef.current) {
        e.preventDefault();
        setModal((prev) => {
          const next = prev === 'map' ? 'none' : 'map';
          modalRef.current = next;
          engineRef.current?.setPaused(next !== 'none');
          return next;
        });
      }
    };
    window.addEventListener('pointerdown', onTouchPointer, { passive: true });
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', onTouchPointer);
      window.removeEventListener('keydown', onKey, { capture: true });
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    setInitError(null);
    let engine: GtaKarachiEngine | null = null;
    let unsubMp: (() => void) | null = null;
    try {
      engine = new GtaKarachiEngine(container, (snap) => {
        modeRef.current = snap.mode;
        setHud(snap);
      });
      engineRef.current = engine;
      unsubMp = engine.subscribeMp((snap) => setMpSnap(snap));
    } catch (err) {
      console.error('[Karachi Streets] Engine initialization failed:', err);
      setInitError(err instanceof Error ? err.message : 'WebGL or physics initialization failed.');
    }
    return () => {
      unsubMp?.();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [retryToken]);

  const openModal = (next: ActiveModal) => {
    modalRef.current = next;
    setModal(next);
    engineRef.current?.setPaused(next !== 'none');
  };

  const closeModal = () => {
    modalRef.current = 'none';
    setModal('none');
    engineRef.current?.setPaused(false);
  };

  const handleVirtualInput = useCallback((patch: Parameters<GtaKarachiEngine['setVirtualInput']>[0]) => {
    engineRef.current?.setVirtualInput(patch);
  }, []);

  const handleRotateCamera = useCallback((dx: number, dy: number) => {
    engineRef.current?.rotateCameraBy(dx, dy);
  }, []);

  const engine = engineRef.current;
  const save = engine?.getSaveData();
  const showTouch = forceMobileControls || isTouchDevice;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0f14]">
      {/* Isolated WebGL canvas mount — sibling UI never re-renders the 3D scene */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Engine Init Error Recovery Screen */}
      {initError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b0f14]/95 p-6 text-[#e6dfd0]">
          <div className="w-full max-w-md border border-[#e04646]/50 bg-[#14181f] p-6 shadow-2xl">
            <h1 className="text-lg font-bold uppercase tracking-wide text-[#f87171]">
              Unable to Start 3D Engine
            </h1>
            <p className="mt-2 text-sm text-[#c8c0b4] leading-relaxed">
              Your browser could not initialize WebGL for Karachi Streets. Try closing other graphics-heavy tabs or reloading.
            </p>
            <p className="mt-3 border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-[#fca5a5] break-words">
              {initError}
            </p>
            <div className="mt-5 flex gap-3">
              <button
                onClick={() => setRetryToken((t) => t + 1)}
                className="flex-1 border border-[#e0aa28]/60 bg-[#e0aa28]/15 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#f7e3a8] hover:bg-[#e0aa28]/25 cursor-pointer"
              >
                Retry
              </button>
              <button
                onClick={() => window.location.reload()}
                className="flex-1 border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#e6dfd0] hover:bg-white/20 cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Recovery Overlay */}
      {hud?.contextLost && !initError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0b0f14]/90 p-6 text-[#e6dfd0]">
          <div className="w-full max-w-md border border-[#e0aa28]/50 bg-[#14181f] p-6 text-center shadow-2xl">
            <h2 className="text-base font-bold uppercase tracking-wide text-[#e0aa28]">
              Graphics Context Paused
            </h2>
            <p className="mt-2 text-sm text-[#c8c0b4]">
              Your device temporarily reclaimed the GPU context. Simulation is paused and will resume automatically when restored.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#e6dfd0] hover:bg-white/20 cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* Loading Indicator Before First HUD Snapshot */}
      {!hud && !initError && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0b0f14] text-[#e6dfd0]">
          <div className="text-center">
            <div className="text-xl font-bold uppercase tracking-[0.2em] text-[#e0aa28]">
              Karachi Streets
            </div>
            <div className="mt-2 text-xs uppercase tracking-widest text-[#9e9482]">
              Loading Saddar &amp; Greater Karachi...
            </div>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {hud && hud.mode === 'title' && (
        <TitleScreen
          onStart={() => engine?.startGame()}
          hasProgress={(hud.completedCount ?? 0) > 0 || (hud.money ?? 3500) !== 3500}
          money={hud.money}
          completedMissions={hud.completedCount}
          totalMissions={hud.totalMissions}
        />
      )}

      {/* Playing HUD */}
      {hud && hud.mode === 'playing' && (
        <>
          <GameHud
            hud={hud}
            isTouchControls={showTouch}
            onOpenMap={() => openModal('map')}
            onOpenGarage={() => openModal('garage')}
            onOpenMissions={() => openModal('missions')}
            onOpenWorld={() => openModal('world')}
            onCycleCamera={() => engine?.cycleCameraPreset()}
            onToggleMouseLock={() => engine?.togglePointerLock()}
            onToggleTelemetry={() => setShowTelemetry((prev) => !prev)}
            onPause={() => engine?.setPaused(true)}
            onToggleMute={() => engine?.toggleMute()}
            onInteract={() => engine?.triggerInteract()}
            onCancelMission={() => engine?.cancelMission()}
            onAcceptDialogueMission={(missionId) => engine?.startMission(missionId)}
            onDismissDialogue={() => engine?.dismissDialogue()}
            onCycleRadio={() => engine?.cycleRadioStation()}
            onOpenRadioStudio={() => openModal('radio')}
            onOpenMultiplayer={() => openModal('mp')}
            onToggleFare={() => engine?.toggleFareMode()}
            onSelectWeapon={(w) => engine?.selectWeapon(w)}
            onReload={() => engine?.startReload()}
          />

          <Suspense fallback={null}>
            {showTelemetry && (
              <DevTelemetryPanel
                hud={hud}
                onImportGeoJson={(file) => void engine?.importGeoJsonFile(file)}
                onFetchLiveOsm={() => void engine?.refreshLiveOsmHere()}
                onClearOsmCache={() => void engine?.clearOsmCache()}
                onClose={() => setShowTelemetry(false)}
              />
            )}

            {showTouch && (
              <MobileControls
                inVehicle={hud.inVehicle}
                steerMode={hud.mobileSteerMode}
                canEnter={hud.contextAction === 'enter'}
                canInteract={hud.contextAction !== null}
                weaponId={hud.weaponId}
                ammoInMag={hud.ammoInMag}
                reserveAmmo={hud.reserveAmmo}
                isReloading={hud.isReloading}
                speedKmh={hud.speedKmh}
                gearLabel={hud.vehicleTelemetry?.gearLabel ?? '1'}
                radioStationLabel={hud.radioStationLabel}
                onInput={handleVirtualInput}
                onInteract={() => engine?.triggerInteract()}
                onRotateCamera={handleRotateCamera}
                onCycleCamera={() => engine?.cycleCameraPreset()}
                onRecenterCamera={() => engine?.recenterCamera()}
                onToggleSteerMode={() =>
                  engine?.setMobileSteerMode(hud.mobileSteerMode === 'joystick' ? 'buttons' : 'joystick')
                }
                onCycleRadio={() => engine?.cycleRadioStation()}
                onToggleWeapon={() => engine?.toggleWeapon()}
                onReload={() => engine?.startReload()}
              />
            )}
          </Suspense>
        </>
      )}

      {/* Modals */}
      <Suspense fallback={null}>
        {hud && modal === 'map' && engine && (
          <WorldMapModal
            hud={hud}
            roads={engine.getFullMapRoads()}
            onTeleportDistrict={(d) => engine.teleportToDistrict(d)}
            onTeleportCoords={(x, z) => engine.teleportToCoords(x, z)}
            onClose={closeModal}
          />
        )}

        {hud && modal === 'garage' && save && (
          <GarageModal
            save={save}
            onSelectOrBuy={(id, color) => engine?.selectOrBuyVehicle(id, color) ?? false}
            onPaint={(id, color) => engine?.paintVehicle(id, color)}
            onClose={closeModal}
          />
        )}

        {hud && modal === 'missions' && save && (
          <MissionsModal
            save={save}
            activeMissionId={hud.activeMission?.id ?? null}
            onStartMission={(id) => engine?.startMission(id)}
            onCancelMission={() => engine?.cancelMission()}
            onClose={closeModal}
          />
        )}

        {hud && modal === 'world' && (
          <WorldModal
            timePreset={hud.timePreset}
            autoCycle={hud.autoCycle}
            weather={hud.weather}
            graphicsQuality={hud.graphicsQuality}
            graphicsSettings={hud.graphicsSettings}
            onSetTime={(p) => engine?.setTimePreset(p)}
            onToggleAutoCycle={(enabled) => engine?.setAutoCycle(enabled)}
            onSetWeather={(w) => engine?.setWeather(w)}
            onSetGraphicsQuality={(q) => engine?.setGraphicsQuality(q)}
            onSetGraphicsSetting={(k, v) => engine?.setGraphicsSetting(k, v)}
            onTeleport={(d) => engine?.teleportToDistrict(d)}
            onClose={closeModal}
          />
        )}

        {hud && modal === 'assets' && engine && (
          <AssetsManifestModal status={engine.getAssetStatus()} onClose={closeModal} />
        )}

        {hud && modal === 'radio' && engine && (
          <RadioStudioModal
            activeStation={hud.radioStation}
            getTrack={(station) => engine.getLyriaTrack(station)}
            volumes={engine.getAudioVolumes()}
            onSelectStation={(station) => engine.setRadioStation(station)}
            onRegisterTrack={(meta, autoPlay) => engine.registerLyriaTrack(meta, autoPlay)}
            onChangeVolumes={(music, sfx, voice) => engine.setAudioVolumes(music, sfx, voice)}
            onPreviewVoice={(text, role) => engine.previewNpcVoice(text, role)}
            onClose={closeModal}
          />
        )}

        {hud && modal === 'mp' && engine && mpSnap && (
          <MultiplayerModal
            snapshot={mpSnap}
            onConnect={(name, room) => engine.connectMp(name, room)}
            onDisconnect={() => engine.disconnectMp()}
            onSendChat={(text) => engine.sendMpChat(text)}
            onClose={closeModal}
          />
        )}

        {hud && hud.mode === 'paused' && modal === 'none' && (
          <PauseModal
            showMobileControls={forceMobileControls}
            onToggleMobileControls={() => setForceMobileControls((prev) => !prev)}
            graphicsQuality={hud.graphicsQuality}
            graphicsSettings={hud.graphicsSettings}
            onSetGraphicsQuality={(q) => engine?.setGraphicsQuality(q)}
            onSetGraphicsSetting={(k, v) => engine?.setGraphicsSetting(k, v)}
            mobileSteerMode={hud.mobileSteerMode}
            onToggleSteerMode={() =>
              engine?.setMobileSteerMode(hud.mobileSteerMode === 'joystick' ? 'buttons' : 'joystick')
            }
            mouseSensitivity={hud.mouseSensitivity}
            onSetMouseSensitivity={(v) => engine?.setMouseSensitivity(v)}
            invertMouseY={hud.invertMouseY}
            onToggleInvertMouseY={() => engine?.setInvertMouseY(!hud.invertMouseY)}
            assetsLoaded={hud.assetsLoaded}
            assetsTotal={hud.assetsTotal}
            onOpenAssets={() => openModal('assets')}
            onOpenRadioStudio={() => openModal('radio')}
            onOpenMultiplayer={() => openModal('mp')}
            onResume={() => engine?.setPaused(false)}
            onSave={() => engine?.saveNow()}
            onReset={() => engine?.resetProgress()}
            onReturnTitle={() => engine?.returnToTitle()}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KarachiStreetsApp />
    </ErrorBoundary>
  );
}

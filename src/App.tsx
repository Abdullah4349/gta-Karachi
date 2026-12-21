/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { DevTelemetryPanel } from './components/DevTelemetryPanel';
import { GameHud } from './components/GameHud';
import { MobileControls } from './components/MobileControls';
import { AssetsManifestModal, GarageModal, MissionsModal, PauseModal, WorldModal } from './components/Modals';
import { TitleScreen } from './components/TitleScreen';
import { WorldMapModal } from './components/WorldMapModal';
import { GtaKarachiEngine } from './game/engine';
import { HudSnapshot } from './game/types';

type ActiveModal = 'none' | 'map' | 'garage' | 'missions' | 'world' | 'assets';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GtaKarachiEngine | null>(null);
  const modeRef = useRef<HudSnapshot['mode']>('title');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [forceMobileControls, setForceMobileControls] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);

  useEffect(() => {
    setIsTouchDevice(
      window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0
    );
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (modeRef.current === 'title') return;
      if (e.code === 'KeyP') setShowTelemetry((prev) => !prev);
      if (e.code === 'KeyM' && engineRef.current) {
        setModal((prev) => {
          const next = prev === 'map' ? 'none' : 'map';
          engineRef.current?.setPaused(next !== 'none');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new GtaKarachiEngine(container, (snap) => {
      modeRef.current = snap.mode;
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const openModal = (next: ActiveModal) => {
    setModal(next);
    engineRef.current?.setPaused(next !== 'none');
  };

  const closeModal = () => {
    setModal('none');
    engineRef.current?.setPaused(false);
  };

  const engine = engineRef.current;
  const save = engine?.getSaveData();
  const showTouch = forceMobileControls || isTouchDevice;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0f14]">
      {/* Isolated WebGL canvas mount — sibling UI never re-renders the 3D scene */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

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
            onToggleFare={() => engine?.toggleFareMode()}
            onSelectWeapon={(w) => engine?.selectWeapon(w)}
            onReload={() => engine?.startReload()}
          />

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
              isReloading={hud.isReloading}
              onInput={(patch) => engine?.setVirtualInput(patch)}
              onInteract={() => engine?.triggerInteract()}
              onRotateCamera={(dx, dy) => engine?.rotateCameraBy(dx, dy)}
              onCycleCamera={() => engine?.cycleCameraPreset()}
              onToggleWeapon={() => engine?.toggleWeapon()}
              onReload={() => engine?.startReload()}
            />
          )}
        </>
      )}

      {/* Modals */}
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
          onSetTime={(p) => engine?.setTimePreset(p)}
          onToggleAutoCycle={(enabled) => engine?.setAutoCycle(enabled)}
          onSetWeather={(w) => engine?.setWeather(w)}
          onSetGraphicsQuality={(q) => engine?.setGraphicsQuality(q)}
          onTeleport={(d) => engine?.teleportToDistrict(d)}
          onClose={closeModal}
        />
      )}

      {hud && modal === 'assets' && engine && (
        <AssetsManifestModal status={engine.getAssetStatus()} onClose={closeModal} />
      )}

      {hud && hud.mode === 'paused' && modal === 'none' && (
        <PauseModal
          showMobileControls={forceMobileControls}
          onToggleMobileControls={() => setForceMobileControls((prev) => !prev)}
          graphicsQuality={hud.graphicsQuality}
          onSetGraphicsQuality={(q) => engine?.setGraphicsQuality(q)}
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
          onResume={() => engine?.setPaused(false)}
          onSave={() => engine?.saveNow()}
          onReset={() => engine?.resetProgress()}
          onReturnTitle={() => engine?.returnToTitle()}
        />
      )}
    </div>
  );
}

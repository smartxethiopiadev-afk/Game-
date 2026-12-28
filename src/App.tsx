/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleModal } from './components/BattleModal';
import { HudOverlay } from './components/HudOverlay';
import { TitleScreen } from './components/TitleScreen';
import { AdwaGameEngine } from './game/engine';
import { Difficulty, Faction, HudSnapshot, SavedStats, TechUpgradeId, WarEra } from './game/types';

const STATS_KEY = 'adwa_1896_stats_v1';

const DEFAULT_STATS: SavedStats = {
  ethiopiaWins: 0,
  italyWins: 0,
  fastestWinSec: null,
  totalBattles: 0,
};

function loadStats(): SavedStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<SavedStats>;
    return {
      ethiopiaWins: Number(parsed.ethiopiaWins) || 0,
      italyWins: Number(parsed.italyWins) || 0,
      fastestWinSec: typeof parsed.fastestWinSec === 'number' ? parsed.fastestWinSec : null,
      totalBattles: Number(parsed.totalBattles) || 0,
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveStats(stats: SavedStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore quota/storage errors
  }
}

const INITIAL_HUD: HudSnapshot = {
  screen: 'TITLE_MENU',
  playerFaction: 'ethiopia',
  era: 'adwa_1896',
  elapsedSec: 0,
  ethiopiaStrengthPct: 100,
  italyStrengthPct: 100,
  ethiopiaScore: 0,
  italyScore: 0,
  ethiopiaUnitsAlive: 6,
  italyUnitsAlive: 6,
  passes: [],
  playerUnits: [],
  selectedCount: 0,
  chargeCooldownPct: 0,
  chargeReady: true,
  chargeTimeLeft: 0,
  airstrikeReady: true,
  airstrikeTimeLeft: 0,
  airstrikeTargeting: false,
  ewReady: true,
  ewTimeLeft: 0,
  reinforceReady: false,
  reinforceDeployed: false,
  reinforceCountdown: 45,
  techCredits: 40,
  techUpgrades: { armorLevel: 0, munitionsLevel: 0, logisticsLevel: 0 },
  flanksExecuted: 0,
  playerCasualties: 0,
  enemyCasualties: 0,
  passesCapturedCount: 0,
  outcomeReason: '',
  muted: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AdwaGameEngine | null>(null);

  const [selectedFaction, setSelectedFaction] = useState<Faction>('ethiopia');
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty>('historical');
  const [selectedEra, setSelectedEra] = useState<WarEra>('modern');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [savedStats, setSavedStats] = useState<SavedStats>(() => loadStats());

  const handleEndState = useCallback((victory: boolean, snapshot: HudSnapshot) => {
    setSavedStats((prev) => {
      const next: SavedStats = {
        ethiopiaWins: prev.ethiopiaWins + (victory && snapshot.playerFaction === 'ethiopia' ? 1 : 0),
        italyWins: prev.italyWins + (victory && snapshot.playerFaction === 'italy' ? 1 : 0),
        fastestWinSec: victory
          ? prev.fastestWinSec === null
            ? snapshot.elapsedSec
            : Math.min(prev.fastestWinSec, snapshot.elapsedSec)
          : prev.fastestWinSec,
        totalBattles: prev.totalBattles + 1,
      };
      saveStats(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new AdwaGameEngine(canvas, setHud, handleEndState);
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [handleEndState]);

  const handleStart = useCallback(() => {
    engineRef.current?.startBattle(selectedFaction, selectedDifficulty, selectedEra);
  }, [selectedFaction, selectedDifficulty, selectedEra]);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartBattle();
  }, []);

  const handleSwitchFaction = useCallback(() => {
    const nextFaction: Faction = hud.playerFaction === 'ethiopia' ? 'italy' : 'ethiopia';
    setSelectedFaction(nextFaction);
    engineRef.current?.startBattle(nextFaction, selectedDifficulty, selectedEra);
  }, [hud.playerFaction, selectedDifficulty, selectedEra]);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.setScreen('TITLE_MENU');
  }, []);

  const handleUpgradeTech = useCallback((id: TechUpgradeId) => {
    engineRef.current?.purchaseTechUpgrade(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (hud.screen === 'TITLE_MENU') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (e.key === 'Escape' || key === 'p') {
        if (hud.screen === 'PLAYING' || hud.screen === 'PAUSED') {
          e.preventDefault();
          engineRef.current?.togglePause();
        }
        return;
      }

      if (hud.screen !== 'PLAYING') return;

      if (e.key >= '1' && e.key <= '7') {
        e.preventDefault();
        engineRef.current?.selectUnitByHotkey(Number(e.key));
      } else if (key === 'a') {
        e.preventDefault();
        engineRef.current?.selectAllPlayerUnits();
      } else if (e.key === ' ') {
        e.preventDefault();
        engineRef.current?.triggerChargeOrder();
      } else if (key === 'f') {
        e.preventDefault();
        engineRef.current?.toggleAirstrikeTargeting(true);
      } else if (key === 'e') {
        e.preventDefault();
        engineRef.current?.triggerElectronicWarfare();
      } else if (key === 'r') {
        e.preventDefault();
        engineRef.current?.callReinforcements();
      } else if (key === 'm') {
        e.preventDefault();
        engineRef.current?.toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.screen, handleStart]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#191410]">
      <div className="absolute inset-0">
        <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair" />
      </div>

      {hud.screen === 'TITLE_MENU' && (
        <TitleScreen
          selectedFaction={selectedFaction}
          selectedDifficulty={selectedDifficulty}
          selectedEra={selectedEra}
          onSelectFaction={setSelectedFaction}
          onSelectDifficulty={setSelectedDifficulty}
          onSelectEra={setSelectedEra}
          onStart={handleStart}
          muted={hud.muted}
          onToggleMute={handleToggleMute}
          savedStats={savedStats}
        />
      )}

      {(hud.screen === 'PLAYING' || hud.screen === 'PAUSED') && (
        <HudOverlay
          hud={hud}
          onSelectUnit={(id) => engineRef.current?.selectUnitById(id, false)}
          onSelectAll={() => engineRef.current?.selectAllPlayerUnits()}
          onCharge={() => engineRef.current?.triggerChargeOrder()}
          onAirstrike={() => engineRef.current?.toggleAirstrikeTargeting(false)}
          onElectronicWarfare={() => engineRef.current?.triggerElectronicWarfare()}
          onUpgradeTech={handleUpgradeTech}
          onReinforce={() => engineRef.current?.callReinforcements()}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
        />
      )}

      {(hud.screen === 'PAUSED' || hud.screen === 'VICTORY' || hud.screen === 'DEFEAT') && (
        <BattleModal
          hud={hud}
          savedStats={savedStats}
          onResume={handlePause}
          onRestart={handleRestart}
          onSwitchFaction={handleSwitchFaction}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}

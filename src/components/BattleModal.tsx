import { HudSnapshot, SavedStats } from '../game/types';
import { HISTORICAL_OUTCOMES } from '../game/units';

interface BattleModalProps {
  hud: HudSnapshot;
  savedStats: SavedStats;
  onResume: () => void;
  onRestart: () => void;
  onSwitchFaction: () => void;
  onReturnTitle: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BattleModal({
  hud,
  savedStats,
  onResume,
  onRestart,
  onSwitchFaction,
  onReturnTitle,
}: BattleModalProps) {
  if (hud.screen === 'PAUSED') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#120e0a]/72 px-4">
        <div className="w-full max-w-sm rounded-lg border border-[#d6b676]/35 bg-[#201913] p-6 text-center shadow-2xl">
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f6ebd5]">
            Battle Paused
          </h2>
          <p className="mt-2 text-sm text-[#cbb895]">
            {hud.playerFaction === 'ethiopia'
              ? 'Ethiopian Imperial Command'
              : 'Italian Expeditionary Corps'}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="min-h-[44px] rounded-md bg-[#dfb14b] px-4 py-2.5 text-sm font-semibold text-[#1b140c] transition-colors hover:bg-[#e8be61]"
            >
              Resume Battle
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="min-h-[44px] rounded-md border border-[#d6b676]/30 bg-[#2a2119] px-4 py-2.5 text-sm font-medium text-[#f2e5cb] transition-colors hover:border-[#d6b676]/60"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[44px] rounded-md border border-transparent px-4 py-2 text-sm font-medium text-[#cbb895] transition-colors hover:text-[#f6ebd5]"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isVictory = hud.screen === 'VICTORY';
  const key =
    hud.playerFaction === 'ethiopia'
      ? isVictory
        ? 'ethiopia_win'
        : 'ethiopia_loss'
      : isVictory
        ? 'italy_win'
        : 'italy_loss';
  const copy = HISTORICAL_OUTCOMES[key];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#120e0a]/78 px-4">
      <div className="w-full max-w-lg rounded-lg border border-[#d6b676]/40 bg-[#201913] p-7 shadow-2xl">
        <div className="text-center">
          <div className="text-xs font-medium tracking-[0.14em] text-[#d8b468]">
            {copy.subtitle}
          </div>
          <h2 className="mt-1.5 font-display text-3xl font-bold text-[#f7ecd6]">
            {copy.title}
          </h2>
          <p className="mt-2 text-sm text-[#d4c2a2]">{hud.outcomeReason}</p>
        </div>

        {/* Crisp Tabular Battle Metrics */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-y border-[#d6b676]/20 py-4 sm:grid-cols-4">
          <div className="text-center">
            <div className="text-[11px] text-[#baa684]">Time</div>
            <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#f5e7cb]">
              {formatDuration(hud.elapsedSec)}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[11px] text-[#baa684]">Flanks</div>
            <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#e6bc54]">
              {hud.flanksExecuted}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[11px] text-[#baa684]">Enemy Losses</div>
            <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#7ad99a]">
              {hud.enemyCasualties}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[11px] text-[#baa684]">Own Losses</div>
            <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#e89882]">
              {hud.playerCasualties}
            </div>
          </div>
        </div>

        {/* Brief Historical Note */}
        <p className="mt-4 text-center text-xs leading-relaxed text-[#cbb895]">
          {copy.note}
        </p>

        {savedStats.fastestWinSec !== null && (
          <div className="mt-3 text-center font-mono-num text-[11px] text-[#b9a47f]">
            Record · Ethiopia {savedStats.ethiopiaWins} wins · Italy{' '}
            {savedStats.italyWins} wins · Fastest {formatDuration(savedStats.fastestWinSec)}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onRestart}
            className="min-h-[46px] flex-1 rounded-md bg-[#dfb14b] px-4 py-2.5 text-sm font-bold text-[#1c140d] transition-colors hover:bg-[#e9c268]"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onSwitchFaction}
            className="min-h-[46px] flex-1 rounded-md border border-[#d6b676]/35 bg-[#2b221a] px-4 py-2.5 text-sm font-medium text-[#f2e5cb] transition-colors hover:border-[#dfb14b]/70"
          >
            Play as {hud.playerFaction === 'ethiopia' ? 'Italy' : 'Ethiopia'}
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="min-h-[46px] rounded-md border border-[#d6b676]/20 px-4 py-2.5 text-sm font-medium text-[#cbb895] transition-colors hover:text-[#f6ebd5]"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { ASSETS, Difficulty, Faction, SavedStats, WarEra } from '../game/types';
import { ERA_METADATA } from '../game/units';

interface TitleScreenProps {
  selectedFaction: Faction;
  selectedDifficulty: Difficulty;
  selectedEra: WarEra;
  onSelectFaction: (f: Faction) => void;
  onSelectDifficulty: (d: Difficulty) => void;
  onSelectEra: (era: WarEra) => void;
  onStart: () => void;
  muted: boolean;
  onToggleMute: () => void;
  savedStats: SavedStats;
}

export function TitleScreen({
  selectedFaction,
  selectedDifficulty,
  selectedEra,
  onSelectFaction,
  onSelectDifficulty,
  onSelectEra,
  onStart,
  muted,
  onToggleMute,
  savedStats,
}: TitleScreenProps) {
  const [backdropFailed, setBackdropFailed] = useState(false);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const eraList: WarEra[] = ['adwa_1896', 'mechanized', 'modern'];

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-[#1b1510]">
      {!backdropFailed ? (
        <img
          src={ASSETS.backdrop}
          alt="Sunrise over the volcanic ridges of Adwa, Ethiopia"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 75% 40%, #8c6334 0%, #3d2c1b 48%, #18130e 100%)',
          }}
        />
      )}

      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(96deg, rgba(18, 13, 9, 0.92) 0%, rgba(18, 13, 9, 0.76) 42%, rgba(18, 13, 9, 0.22) 72%, rgba(18, 13, 9, 0.34) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-28"
        style={{
          background: 'linear-gradient(to top, rgba(16, 11, 8, 0.88), transparent)',
        }}
      />

      <div className="absolute right-6 top-6 z-20">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="flex h-11 w-11 items-center justify-center rounded-md border border-[#d8b878]/30 bg-[#1e1711]/75 text-[#f0e0be] transition-colors hover:border-[#d8b878]/70 hover:bg-[#2a2017]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfb14b]"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col justify-center overflow-y-auto px-7 py-10 sm:px-14">
        <div className="mb-2.5 flex items-center gap-2 text-xs font-medium tracking-[0.18em] text-[#d8b673]">
          <span>{ERA_METADATA[selectedEra].years}</span>
          <span aria-hidden="true">·</span>
          <span>Adwa Highlands</span>
        </div>

        <div className="mb-3 max-w-[420px]">
          <svg
            viewBox="0 0 460 112"
            role="img"
            aria-label="Adwa Tactical War"
            className="h-auto w-full drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
          >
            <path
              d="M4 22 L38 22 M54 22 L66 10 L78 22 L92 14 L106 22 M122 22 L456 22"
              stroke="#d9aa49"
              strokeWidth="1.5"
              strokeOpacity="0.65"
              fill="none"
            />
            <text
              x="2"
              y="84"
              fill="#f6ebd5"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              fontSize="74"
              letterSpacing="7"
            >
              ADWA
            </text>
            <text
              x="312"
              y="84"
              fill="#e1b34e"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="600"
              fontSize="44"
              letterSpacing="3"
            >
              {selectedEra === 'adwa_1896' ? '1896' : selectedEra === 'mechanized' ? 'MECH' : 'TECH'}
            </text>
            <line
              x1="4"
              y1="98"
              x2="452"
              y2="98"
              stroke="#d9aa49"
              strokeWidth="1.2"
              strokeOpacity="0.45"
            />
          </svg>
        </div>

        <p className="mb-5 max-w-lg text-[14px] leading-relaxed text-[#e6d7ba]/88">
          {ERA_METADATA[selectedEra].summary}
        </p>

        {/* Era / Technology Tier Selection */}
        <div className="mb-4 max-w-lg">
          <div className="mb-1.5 text-xs font-medium text-[#cbb794]">Warfare Era</div>
          <div className="grid grid-cols-3 gap-1.5 rounded-md border border-[#d6be92]/22 bg-[#1a140f]/82 p-1">
            {eraList.map((era) => {
              const active = selectedEra === era;
              return (
                <button
                  key={era}
                  type="button"
                  onClick={() => onSelectEra(era)}
                  className={`min-h-[40px] whitespace-nowrap rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#d8aa47] text-[#1c150e]'
                      : 'text-[#d8c8a9] hover:text-[#f8edd7]'
                  }`}
                >
                  {ERA_METADATA[era].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Faction Selection */}
        <div className="mb-4 max-w-lg">
          <div className="mb-1.5 text-xs font-medium text-[#cbb794]">Choose Command</div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onSelectFaction('ethiopia')}
              className={`group flex min-h-[66px] items-center gap-3 rounded-lg border px-3.5 py-2 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfb14b] ${
                selectedFaction === 'ethiopia'
                  ? 'border-[#e0b24c] bg-[#2a2016]/90 shadow-[0_0_0_1px_rgba(224,178,76,0.35)]'
                  : 'border-[#d6be92]/20 bg-[#1a140f]/75 hover:border-[#d6be92]/45'
              }`}
            >
              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#cfa149]/60 bg-[#3a2a19]">
                <img
                  src={ASSETS.ethiopiaEmblem}
                  alt="Ethiopian Commander"
                  referrerPolicy="no-referrer"
                  className="h-full w-full scale-[1.12] object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-semibold text-[#f7ecd6]">
                  Ethiopia
                </div>
                <div className="truncate text-xs text-[#cbb894]">
                  {selectedEra === 'adwa_1896'
                    ? 'Menelik II · Taytu Betul'
                    : selectedEra === 'mechanized'
                      ? 'Highland Armored Corps'
                      : 'Modern Defense Forces'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectFaction('italy')}
              className={`group flex min-h-[66px] items-center gap-3 rounded-lg border px-3.5 py-2 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dfb14b] ${
                selectedFaction === 'italy'
                  ? 'border-[#6da1d1] bg-[#1a222b]/90 shadow-[0_0_0_1px_rgba(109,161,209,0.35)]'
                  : 'border-[#d6be92]/20 bg-[#1a140f]/75 hover:border-[#d6be92]/45'
              }`}
            >
              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#7ea4c7]/60 bg-[#232a33]">
                <img
                  src={ASSETS.italyEmblem}
                  alt="Italian Commander"
                  referrerPolicy="no-referrer"
                  className="h-full w-full scale-[1.12] object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-semibold text-[#f0f4f8]">
                  Italy
                </div>
                <div className="truncate text-xs text-[#b5c2cf]">
                  {selectedEra === 'adwa_1896'
                    ? 'Gen. Oreste Baratieri'
                    : selectedEra === 'mechanized'
                      ? 'Alpine Armored Group'
                      : 'Expeditionary Task Force'}
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Difficulty + Stats */}
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <div className="inline-flex rounded-md border border-[#d6be92]/20 bg-[#1a140f]/80 p-1">
            {(['skirmish', 'historical', 'veteran'] as Difficulty[]).map((diff) => {
              const active = selectedDifficulty === diff;
              const label =
                diff === 'skirmish'
                  ? 'Skirmish'
                  : diff === 'historical'
                    ? 'Historical'
                    : 'Veteran';
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => onSelectDifficulty(diff)}
                  className={`min-h-[38px] whitespace-nowrap rounded px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#d8aa47] text-[#1c150e]'
                      : 'text-[#d8c8a9] hover:text-[#f8edd7]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {savedStats.totalBattles > 0 && (
            <div className="flex items-center gap-2 text-xs text-[#c7b38e]">
              <span className="font-mono-num">
                Wins: {savedStats.ethiopiaWins} ET · {savedStats.italyWins} IT
              </span>
              {savedStats.fastestWinSec !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    Best {formatTime(savedStats.fastestWinSec)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={onStart}
            className="min-h-[50px] whitespace-nowrap rounded-md bg-[#dfb14b] px-9 py-3 font-display text-sm font-bold tracking-[0.12em] text-[#1c140d] shadow-[0_6px_22px_rgba(223,177,75,0.28)] transition-all duration-150 hover:bg-[#e8bf62] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5d583]"
          >
            Start Battle
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-6">
        <p className="text-center text-xs tracking-wide text-[#d4c2a2]/80">
          Tap or drag to select · Tap ground/enemy to command · Space Charge · F Air Strike · E Radar EW · Esc Pause
        </p>
      </div>
    </div>
  );
}

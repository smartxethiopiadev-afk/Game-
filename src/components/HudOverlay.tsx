import { useState } from 'react';
import {
  Crosshair,
  Flag,
  Flame,
  Pause,
  Plane,
  Radio,
  Shield,
  SlidersHorizontal,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, TechUpgradeId, UnitKind } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  onSelectUnit: (id: string) => void;
  onSelectAll: () => void;
  onCharge: () => void;
  onAirstrike: () => void;
  onElectronicWarfare: () => void;
  onUpgradeTech: (id: TechUpgradeId) => void;
  onReinforce: () => void;
  onPause: () => void;
  onToggleMute: () => void;
}

function UnitIcon({ kind }: { kind: UnitKind }) {
  switch (kind) {
    case 'rifle':
    case 'scout':
    case 'atgm':
      return <Crosshair className="h-4 w-4" />;
    case 'spear':
      return <Swords className="h-4 w-4" />;
    case 'cavalry':
    case 'tank':
    case 'ifv':
      return <Flag className="h-4 w-4" />;
    case 'artillery':
    case 'mlrs':
      return <Flame className="h-4 w-4" />;
    case 'drone':
      return <Plane className="h-4 w-4" />;
    case 'guard':
      return <Shield className="h-4 w-4" />;
  }
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function HudOverlay({
  hud,
  onSelectUnit,
  onSelectAll,
  onCharge,
  onAirstrike,
  onElectronicWarfare,
  onUpgradeTech,
  onReinforce,
  onPause,
  onToggleMute,
}: HudOverlayProps) {
  const [techOpen, setTechOpen] = useState(false);
  const isEthPlayer = hud.playerFaction === 'ethiopia';
  const isModern = hud.era !== 'adwa_1896';

  const upgradeItems: { id: TechUpgradeId; label: string; level: number }[] = [
    { id: 'armor', label: 'Armor', level: hud.techUpgrades.armorLevel },
    { id: 'munitions', label: 'Munitions', level: hud.techUpgrades.munitionsLevel },
    { id: 'logistics', label: 'Logistics', level: hud.techUpgrades.logisticsLevel },
  ];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Slim Top Command Bar */}
      <div className="pointer-events-auto flex min-h-[54px] items-center justify-between gap-4 border-b border-[#d6b676]/22 bg-[#1c1610]/94 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex flex-col">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#f3e6ca]">
              <span className="font-display tracking-wide">Ethiopia</span>
              <span className="font-mono-num text-[#e6bd54]">{hud.ethiopiaScore}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-2 w-24 overflow-hidden rounded-sm bg-[#33271c] sm:w-32">
                <div
                  className="h-full origin-left bg-[#3f9c60] transition-transform duration-150"
                  style={{ transform: `scaleX(${hud.ethiopiaScore / 100})` }}
                />
              </div>
              <span className="font-mono-num text-[11px] text-[#cbb894]">
                {hud.ethiopiaStrengthPct}%
              </span>
            </div>
          </div>
        </div>

        <div className="hidden items-center gap-4 md:flex">
          {hud.passes.map((pass) => {
            const colorClass =
              pass.owner === 'ethiopia'
                ? 'border-[#3f9c60] text-[#7be09c]'
                : pass.owner === 'italy'
                  ? 'border-[#548dc2] text-[#8fc1f0]'
                  : pass.contested
                    ? 'border-[#e07d4f] text-[#f4a57f]'
                    : 'border-[#c8b288]/30 text-[#d8c8aa]';
            const tag =
              pass.owner === 'ethiopia'
                ? 'ET'
                : pass.owner === 'italy'
                  ? 'IT'
                  : pass.contested
                    ? '!!'
                    : '—';
            return (
              <div
                key={pass.id}
                className={`flex items-center gap-1.5 border-b-2 px-1 py-0.5 text-[11px] ${colorClass}`}
              >
                <span className="whitespace-nowrap font-medium text-[#ede0c5]">
                  {pass.name}
                </span>
                <span className="font-mono-num font-semibold">{tag}</span>
              </div>
            );
          })}
          <span className="mx-1 text-[#c8b288]/40">|</span>
          <span className="font-mono-num text-xs font-semibold text-[#e6d5b2]">
            {formatClock(hud.elapsedSec)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex flex-col items-end">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#e8eef3]">
              <span className="font-mono-num text-[#7eb2e0]">{hud.italyScore}</span>
              <span className="font-display tracking-wide">Italy</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono-num text-[11px] text-[#aebbc7]">
                {hud.italyStrengthPct}%
              </span>
              <div className="h-2 w-24 overflow-hidden rounded-sm bg-[#252f38] sm:w-32">
                <div
                  className="h-full origin-right bg-[#4a85b8] transition-transform duration-150"
                  style={{ transform: `scaleX(${hud.italyScore / 100})` }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={() => setTechOpen((v) => !v)}
              title="Field Tech Upgrades"
              className={`flex h-9 items-center gap-1.5 rounded border px-2.5 text-xs font-semibold transition-colors ${
                techOpen
                  ? 'border-[#dfb14b] bg-[#362916] text-[#f7db88]'
                  : 'border-[#d6b676]/25 bg-[#261e16] text-[#eadbc0] hover:border-[#dfb14b]/70'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="font-mono-num">{hud.techCredits}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-9 w-9 items-center justify-center rounded border border-[#d6b676]/25 bg-[#261e16] text-[#eadbc0] transition-colors hover:border-[#dfb14b]/70 hover:text-white"
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause battle"
              className="flex h-9 w-9 items-center justify-center rounded border border-[#d6b676]/25 bg-[#261e16] text-[#eadbc0] transition-colors hover:border-[#dfb14b]/70 hover:text-white"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Field Technology Drawer (Zero-occlusion when closed) */}
      {techOpen && (
        <div className="pointer-events-auto absolute right-4 top-16 z-30 w-64 rounded-lg border border-[#d6b676]/35 bg-[#1f1812]/96 p-3.5 shadow-xl sm:right-6">
          <div className="mb-2.5 flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-[#f3e6ca]">
              Field Technology
            </span>
            <span className="font-mono-num font-semibold text-[#e6bd54]">
              {hud.techCredits} CR
            </span>
          </div>
          <div className="space-y-2">
            {upgradeItems.map((item) => {
              const maxed = item.level >= 3;
              const cost = 50 + item.level * 35;
              const affordable = !maxed && hud.techCredits >= cost;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!affordable}
                  onClick={() => onUpgradeTech(item.id)}
                  className={`flex min-h-[42px] w-full items-center justify-between rounded border px-3 py-1.5 text-left text-xs transition-colors ${
                    affordable
                      ? 'border-[#d6b676]/40 bg-[#2a2118] text-[#f5e8ce] hover:border-[#dfb14b]'
                      : 'cursor-not-allowed border-[#d6b676]/15 bg-[#19130e] text-[#8d7f68]'
                  }`}
                >
                  <span className="font-medium">
                    {item.label} <span className="font-mono-num text-[#d8b468]">Lv.{item.level}</span>
                  </span>
                  <span className="font-mono-num font-semibold">
                    {maxed ? 'MAX' : `${cost} CR`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Airstrike targeting banner */}
      {hud.airstrikeTargeting && (
        <div className="pointer-events-none mx-auto rounded border border-[#ff8957]/60 bg-[#241610]/92 px-4 py-1.5 text-xs font-semibold text-[#ffbf9c]">
          Tap or click target zone on map to launch strike · Right-click to cancel
        </div>
      )}

      {/* Bottom Compact Regiment & Command Ribbon */}
      <div className="pointer-events-auto flex min-h-[82px] items-center justify-between gap-3 border-t border-[#d6b676]/22 bg-[#1c1610]/94 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={onSelectAll}
            title="Select all units (A)"
            className="flex h-[58px] shrink-0 flex-col items-center justify-center rounded border border-[#d6b676]/25 bg-[#261e16] px-2.5 text-[#e6d5b2] transition-colors hover:border-[#dfb14b]/70"
          >
            <Users className="h-4 w-4" />
            <span className="mt-1 font-mono-num text-[10px] font-semibold">All · A</span>
          </button>

          {hud.playerUnits.map((unit) => {
            const destroyed = unit.state === 'destroyed';
            const routing = unit.state === 'routing';
            const activeBorder = unit.selected
              ? isEthPlayer
                ? 'border-[#e6b94c] bg-[#2e2418]'
                : 'border-[#6fa2cf] bg-[#1e2730]'
              : 'border-[#d6b676]/18 bg-[#231c15] hover:border-[#d6b676]/45';
            return (
              <button
                key={unit.id}
                type="button"
                disabled={destroyed}
                onClick={() => onSelectUnit(unit.id)}
                className={`relative flex h-[58px] min-w-[98px] shrink-0 flex-col justify-between rounded border px-2.5 py-1.5 text-left transition-colors sm:min-w-[112px] ${
                  destroyed
                    ? 'cursor-not-allowed border-[#5c4e3d]/20 bg-[#1a1511] opacity-40'
                    : activeBorder
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5 text-[#ebd9b8]">
                    <UnitIcon kind={unit.kind} />
                    <span className="truncate text-[11px] font-semibold">
                      {unit.shortName}
                    </span>
                  </span>
                  <span className="font-mono-num text-[10px] text-[#cbb68d]">
                    {unit.hotkey}
                  </span>
                </div>

                <div className="w-full space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#120e0a]">
                    <div
                      className={`h-full origin-left transition-transform duration-150 ${
                        isEthPlayer ? 'bg-[#3ea05f]' : 'bg-[#4a85b8]'
                      }`}
                      style={{ transform: `scaleX(${unit.hpPct / 100})` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono-num text-[#d5c3a1]">
                      {destroyed ? 'Lost' : routing ? 'Rout' : `${unit.hpPct}%`}
                    </span>
                    <span className="text-[#c9b385]">
                      {unit.isAirborne
                        ? 'Air'
                        : unit.onHighGround
                          ? 'Ridge'
                          : unit.inCover
                            ? 'Cover'
                            : unit.flanked
                              ? 'Flank!'
                              : ''}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Tactical Command Orders */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!hud.ewReady}
            onClick={onElectronicWarfare}
            title={isModern ? 'EW Radar Jamming (E)' : 'Tactical Fortify (E)'}
            className={`flex h-[58px] min-w-[74px] flex-col items-center justify-center rounded border px-2 text-xs font-semibold transition-colors ${
              hud.ewReady
                ? 'border-[#59b6d4]/70 bg-[#172830] text-[#8be3ff] hover:bg-[#1f3640]'
                : 'cursor-not-allowed border-[#d6b676]/15 bg-[#1e1813] text-[#9b8d74]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span className="mt-1 whitespace-nowrap font-mono-num text-[10px]">
              {hud.ewReady ? (isModern ? 'EW · E' : 'Shield · E') : `${hud.ewTimeLeft}s`}
            </span>
          </button>

          <button
            type="button"
            disabled={!hud.airstrikeReady}
            onClick={onAirstrike}
            title={isModern ? 'Tactical Air Strike (F)' : 'Heavy Barrage (F)'}
            className={`flex h-[58px] min-w-[78px] flex-col items-center justify-center rounded border px-2 text-xs font-semibold transition-colors ${
              hud.airstrikeTargeting
                ? 'border-[#ff8e5c] bg-[#5c2614] text-[#ffd7c4]'
                : hud.airstrikeReady
                  ? 'border-[#df7c4b]/75 bg-[#362016] text-[#ffb894] hover:bg-[#472a1c]'
                  : 'cursor-not-allowed border-[#d6b676]/15 bg-[#1e1813] text-[#9b8d74]'
            }`}
          >
            <Plane className="h-3.5 w-3.5" />
            <span className="mt-1 whitespace-nowrap font-mono-num text-[10px]">
              {hud.airstrikeTargeting
                ? 'Aiming'
                : hud.airstrikeReady
                  ? isModern
                    ? 'Strike · F'
                    : 'Salvo · F'
                  : `${hud.airstrikeTimeLeft}s`}
            </span>
          </button>

          <button
            type="button"
            disabled={hud.reinforceDeployed || !hud.reinforceReady}
            onClick={onReinforce}
            className={`hidden h-[58px] min-w-[82px] flex-col items-center justify-center rounded border px-2.5 text-xs font-semibold transition-colors sm:flex ${
              hud.reinforceReady && !hud.reinforceDeployed
                ? 'border-[#dfb14b] bg-[#362916] text-[#f7db88] hover:bg-[#44341c]'
                : 'cursor-not-allowed border-[#d6b676]/15 bg-[#1e1813] text-[#9b8d74]'
            }`}
          >
            <span className="whitespace-nowrap">
              {hud.reinforceDeployed ? 'Deployed' : 'Reinforce'}
            </span>
            <span className="mt-0.5 font-mono-num text-[10px]">
              {hud.reinforceDeployed
                ? 'In field'
                : hud.reinforceReady
                  ? 'Ready · R'
                  : `${hud.reinforceCountdown}s`}
            </span>
          </button>

          <button
            type="button"
            disabled={!hud.chargeReady}
            onClick={onCharge}
            className={`flex h-[58px] min-w-[90px] flex-col items-center justify-center rounded border px-3 text-xs font-bold transition-colors ${
              hud.chargeReady
                ? 'border-[#e8bc52] bg-[#dfb14b] text-[#1c140d] hover:bg-[#e8c063]'
                : 'cursor-not-allowed border-[#d6b676]/18 bg-[#241d17] text-[#a5957a]'
            }`}
          >
            <span className="whitespace-nowrap font-display tracking-wide">
              {hud.era === 'modern' ? 'Surge' : 'Charge'}
            </span>
            <span className="mt-0.5 font-mono-num text-[10px]">
              {hud.chargeReady ? 'Space' : `${hud.chargeTimeLeft}s`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

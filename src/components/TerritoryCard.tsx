import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Divider} from '@astryxdesign/core/Divider';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {VStack} from '@astryxdesign/core/VStack';
import type {WhatIfTeam} from '../data/whatIf';
import type {TerritorySite} from '../lib/closest';
import {formatPeople} from '../lib/population';

export interface TerritoryRow {
  site: TerritorySite;
  people: number;
  /** People it would have without the switched-on what-ifs (only when one is on). */
  before?: number;
}

/**
 * The closest-team card: how many people live nearest each team (largest first), and
 * "What if…" switches that add a proposed or former team's territory.
 */
export function TerritoryCard({
  rows,
  total,
  whatIfs,
  whatIfOn,
  onWhatIfChange,
  onOpenCity,
  isCompact = false,
}: {
  /** Null while the population data loads. */
  rows: TerritoryRow[] | null;
  total: number;
  whatIfs: WhatIfTeam[];
  whatIfOn: string[];
  onWhatIfChange: (id: string, on: boolean) => void;
  onOpenCity: (id: string) => void;
  /** Phones: full width along the bottom, the top 3 until expanded. */
  isCompact?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const limit = isCompact && !isExpanded ? 3 : Infinity;
  const shown = rows?.slice(0, limit) ?? [];
  const max = rows?.[0]?.people ?? 1;
  return (
    <div className={`glass glass-strong card-radius pointer-events-auto py-2 ps-3 pe-2 ${isCompact ? 'w-full' : 'w-72'}`}>
      <VStack gap={1}>
        <Text weight="semibold">People nearest each team</Text>
        {rows === null ? (
          <Text type="supporting" size="sm">
            Counting…
          </Text>
        ) : (
          <ol className={`flex flex-col ${isCompact ? '' : 'territory-list'}`}>
            {shown.map((row) => (
              <TerritoryRowView key={row.site.key} row={row} share={row.people / total} width={row.people / max} onOpenCity={onOpenCity} />
            ))}
          </ol>
        )}
        {isCompact && rows && rows.length > 3 && (
          <Button
            size="sm"
            variant="ghost"
            label={isExpanded ? 'Show fewer' : whatIfs.length ? `Show all ${rows.length} · What if…` : `Show all ${rows.length}`}
            onClick={() => setIsExpanded((e) => !e)}
          />
        )}
        {whatIfs.length > 0 && (!isCompact || isExpanded || rows === null || rows.length <= 3) && (
          <VStack gap={1} className="mt-1">
            <Divider label="What if…" />
            {whatIfs.map((w) => (
              <Switch
                key={w.id}
                size="sm"
                label={w.name}
                description={w.note}
                value={whatIfOn.includes(w.id)}
                onChange={(on) => onWhatIfChange(w.id, on)}
              />
            ))}
          </VStack>
        )}
        <Text type="supporting" size="xsm">
          Straight-line distance. Population: Kontur 2023 estimate.
        </Text>
      </VStack>
    </div>
  );
}

function TerritoryRowView({row, share, width, onOpenCity}: {row: TerritoryRow; share: number; width: number; onOpenCity: (id: string) => void}) {
  const {site, people, before} = row;
  const color = `rgb(${site.rgb.join(' ')})`;
  const delta = before !== undefined ? people - before : 0;
  const body = (
    <>
      <span
        aria-hidden
        className="size-2.5 shrink-0 rounded-full"
        style={site.whatIf ? {border: `2px dashed ${color}`, width: 11, height: 11} : {background: color}}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-1.5">
          <Text size="sm" className="min-w-0 flex-1" maxLines={1} style={site.whatIf ? {fontStyle: 'italic'} : undefined}>
            {site.name}
            {site.whatIf ? '?' : ''}
          </Text>
          {delta < -500 && (
            <Text size="xsm" type="supporting" hasTabularNumbers>
              −{formatPeople(-delta)}
            </Text>
          )}
          <Text size="sm" weight="semibold" hasTabularNumbers>
            {formatPeople(people)}
          </Text>
          <Text size="xsm" type="supporting" hasTabularNumbers className="w-7 text-end">
            {share >= 0.995 ? '100%' : share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`}
          </Text>
        </span>
        <span className="territory-bar block h-1 overflow-hidden rounded-full">
          <span className="block h-full rounded-full" style={{width: `${Math.max(2, width * 100)}%`, background: color}} />
        </span>
      </span>
    </>
  );
  return (
    <li>
      {site.whatIf ? (
        <div className="flex w-full items-center gap-2 px-1 py-1">{body}</div>
      ) : (
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-start hover:bg-[var(--color-background-muted)]"
          aria-label={`${site.name}: ${formatPeople(people)} people, ${Math.round(share * 100)}%. Open ${site.city.name}.`}
          onClick={() => onOpenCity(site.city.id)}>
          {body}
        </button>
      )}
    </li>
  );
}

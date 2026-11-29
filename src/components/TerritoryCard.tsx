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

interface TerritoryListProps {
  /** Null while the population data loads. */
  rows: TerritoryRow[] | null;
  total: number;
  whatIfs: WhatIfTeam[];
  whatIfOn: string[];
  onWhatIfChange: (id: string, on: boolean) => void;
  onOpenCity: (id: string) => void;
}

/**
 * The closest-team card (desktop, top left): how many people live nearest each team (largest
 * first), and "What if…" switches that add a proposed or former team's territory. Phones show
 * the same list in a drawer (TerritoryList inside a BottomSheet).
 */
export function TerritoryCard(props: TerritoryListProps) {
  return (
    <div className="glass glass-strong card-radius pointer-events-auto w-72 py-2 ps-3 pe-2">
      <TerritoryList {...props} isScrollCapped />
    </div>
  );
}

/** The card's contents: title, every territory, and the what-if switches. */
export function TerritoryList({
  rows,
  total,
  whatIfs,
  whatIfOn,
  onWhatIfChange,
  onOpenCity,
  isScrollCapped = false,
  hasTitle = true,
}: TerritoryListProps & {
  /** The card caps the list's height and scrolls it; a drawer scrolls as a whole. */
  isScrollCapped?: boolean;
  /** The drawer shows the title in its panel header instead. */
  hasTitle?: boolean;
}) {
  return (
    <VStack gap={1}>
      {hasTitle && <Text weight="semibold">People nearest each team</Text>}
      {rows === null ? (
        <Text type="supporting" size="sm">
          Counting…
        </Text>
      ) : (
        <ol className={`flex flex-col ${isScrollCapped ? 'territory-list' : ''}`}>
          {rows.map((row) => (
            <TerritoryRowView key={row.site.key} row={row} share={row.people / total} onOpenCity={onOpenCity} />
          ))}
        </ol>
      )}
      {whatIfs.length > 0 && (
        <VStack gap={3} className="whatif-switches mt-1">
          <Divider label="What if…" />
          {whatIfs.map((w) => (
            <Switch key={w.id} size="sm" label={w.name} value={whatIfOn.includes(w.id)} onChange={(on) => onWhatIfChange(w.id, on)} />
          ))}
        </VStack>
      )}
    </VStack>
  );
}

function TerritoryRowView({row, share, onOpenCity}: {row: TerritoryRow; share: number; onOpenCity: (id: string) => void}) {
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
      <span className="flex min-w-0 flex-1 flex-col">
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
          <Text size="xsm" type="supporting" hasTabularNumbers className="w-9 shrink-0 whitespace-nowrap text-end">
            {share >= 0.995 ? '100%' : share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`}
          </Text>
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

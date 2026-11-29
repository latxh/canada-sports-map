import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack} from '@astryxdesign/core/HStack';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {VStack} from '@astryxdesign/core/VStack';

/**
 * Chrome shared by every panel: a sticky one-line header with an optional back chevron,
 * the title, and a close button on the right.
 */
export function PanelFrame({
  title,
  backLabel,
  onBack,
  onClose,
  resetKey,
  children,
}: {
  title: string;
  /** Where the back chevron goes, e.g. "Back to Toronto". */
  backLabel?: string;
  onBack?: () => void;
  onClose: () => void;
  /** When this changes, the nearest scrolling container returns to the top. */
  resetKey?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    let el = rootRef.current?.parentElement ?? null;
    while (el) {
      const {overflowY} = getComputedStyle(el);
      if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
        el.scrollTop = 0;
        return;
      }
      el = el.parentElement;
    }
  }, [resetKey]);
  return (
    <VStack gap={4} ref={rootRef}>
      <HStack gap={2} vAlign="center" className="glass-panel-header sticky -top-4 z-10 -mx-4 -mt-4 px-4 pt-4 pb-3">
        {onBack && (
          <IconButton size="sm" variant="ghost" label={backLabel ?? 'Back'} tooltip={backLabel ?? 'Back'} icon={<Icon icon="chevronLeft" />} onClick={onBack} className="-ms-1.5" />
        )}
        <Heading level={2} maxLines={1} className="min-w-0 flex-1">
          {title}
        </Heading>
        <IconButton size="sm" variant="ghost" label="Close panel" tooltip="Close" icon={<Icon icon="close" />} onClick={onClose} />
      </HStack>
      {children}
    </VStack>
  );
}

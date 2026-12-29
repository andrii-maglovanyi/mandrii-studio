'use client';

import { Monitor, Moon, Sun, SunMoon, type LucideIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ThemeChoice } from '../theme/choice.ts';
import { useTheme } from '../theme/theme-provider.tsx';

const shown: Record<ThemeChoice, { label: string; icon: LucideIcon; buttonIcon: LucideIcon }> = {
  // On the button a bare monitor reads as "desktop view" (the discoverability check, task 3.2),
  // so System shows a sun and moon there; the menu item keeps the monitor.
  system: { label: 'System', icon: Monitor, buttonIcon: SunMoon },
  light: { label: 'Light', icon: Sun, buttonIcon: Sun },
  dark: { label: 'Dark', icon: Moon, buttonIcon: Moon },
};

/** The menu's order. */
const choices = (['system', 'light', 'dark'] as const).map((value) => ({ value, ...shown[value] }));

function isChoice(value: unknown): value is ThemeChoice {
  return choices.some((choice) => choice.value === value);
}

/**
 * The Theme menu (add-studio-theme-toggle design.md §5, mockups/theme.png). `rail`: an item
 * at the rail's foot, labelled "Theme", opening to the right. `icon`: a 44 px icon button
 * for the title row below 1024 px, opening below. Either shows the current choice's icon (a
 * sun and moon for System) and is named "Theme: <choice>", which includes the visible label.
 */
export function ThemeMenu({ variant }: Readonly<{ variant: 'rail' | 'icon' }>) {
  const { choice, choose } = useTheme();
  const current = shown[choice];
  const Icon = current.buttonIcon;
  return (
    <DropdownMenu>
      {variant === 'rail' ? (
        <DropdownMenuTrigger
          className="group flex w-15 cursor-pointer flex-col items-center gap-1 rounded-[10px] py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground data-popup-open:text-foreground"
          aria-label={`Theme: ${current.label}`}
        >
          <span className="grid h-9 w-10 place-items-center rounded-[10px] group-hover:bg-muted group-data-popup-open:bg-muted">
            <Icon className="size-5" aria-hidden />
          </span>
          Theme
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-[10px] text-muted-foreground hover:bg-muted hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
          aria-label={`Theme: ${current.label}`}
        >
          <Icon className="size-5" aria-hidden />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        side={variant === 'rail' ? 'right' : 'bottom'}
        align="end"
        sideOffset={variant === 'rail' ? 8 : 4}
        className="min-w-46 rounded-xl p-1.5"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2.5 py-1.5 font-semibold">Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={choice}
            onValueChange={(value: unknown) => {
              if (isChoice(value)) choose(value);
            }}
          >
            {choices.map(({ value, label, icon: ChoiceIcon }) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick className="h-9 gap-2.5 px-2.5 max-lg:h-11 pointer-coarse:h-11">
                <ChoiceIcon className="text-muted-foreground" aria-hidden />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

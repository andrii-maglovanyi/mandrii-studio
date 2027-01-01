'use client';

import { CircleUser, LogOut, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRef, useTransition } from 'react';
import type { ThemeChoice } from '../theme/choice.ts';
import { useTheme } from '../theme/theme-provider.tsx';
import { useLeaveAction } from './navigation-guard.tsx';
import { isRedirect } from './redirect.ts';
import { signOut } from './sign-in/actions.ts';

/** The theme choices, in the menu's order. */
const choices: readonly { value: ThemeChoice; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

function isChoice(value: unknown): value is ThemeChoice {
  return choices.some((choice) => choice.value === value);
}

/** The items' height: 36 px, 44 px on a phone and on a touch screen. */
const itemClass = 'h-9 gap-2.5 px-2.5 max-lg:h-11 pointer-coarse:h-11';

/**
 * The Account menu (add-owner-login design.md §10, mockups/account-*.png): a person icon named
 * "Account", opening a "Theme" group of System, Light and Dark, the current one checked, then
 * "Sign out". `rail`: an item at the rail's foot, labelled "Account", opening to the right.
 * `icon`: a 44 px icon button for the title row below 1024 px, opening below. The theme logic
 * and its cookie are add-studio-theme-toggle's.
 */
export function AccountMenu({ variant }: Readonly<{ variant: 'rail' | 'icon' }>) {
  const { choice, choose } = useTheme();
  const [signingOut, startSigningOut] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const leave = useLeaveAction();
  // While signing out the button says so, and another Sign out does nothing (design.md §10).
  const busy = { 'aria-label': signingOut ? 'Account, signing out…' : 'Account', 'aria-busy': signingOut ? true : undefined } as const;

  function chooseSignOut() {
    if (signingOut) return;
    leave(() => {
      startSigningOut(async () => {
        // The action redirects to /sign-in; Next follows it and rejects this call with its redirect.
        await signOut().catch((error: unknown) => {
          if (!isRedirect(error)) throw error;
        });
      });
    }, trigger.current);
  }

  return (
    <DropdownMenu>
      {variant === 'rail' ? (
        <DropdownMenuTrigger
          ref={trigger}
          className="group flex w-15 cursor-pointer flex-col items-center gap-1 rounded-tile py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground data-popup-open:text-foreground"
          {...busy}
        >
          <span className="grid h-9 w-10 place-items-center rounded-tile group-hover:bg-muted group-data-popup-open:bg-muted">
            <CircleUser className="size-5" aria-hidden />
          </span>
          Account
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          ref={trigger}
          className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-tile text-muted-foreground hover:bg-muted hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
          {...busy}
        >
          <CircleUser className="size-5" aria-hidden />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        side={variant === 'rail' ? 'right' : 'bottom'}
        align="end"
        sideOffset={variant === 'rail' ? 8 : 4}
        className="min-w-[min(13rem,var(--available-width))] rounded-xl p-1.5"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2.5 py-1.5 font-semibold">Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={choice}
            onValueChange={(value: unknown) => {
              if (isChoice(value)) choose(value);
            }}
          >
            {choices.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick className={itemClass}>
                <Icon className="text-muted-foreground" aria-hidden />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="my-1.5" />
        <DropdownMenuItem className={itemClass} onClick={chooseSignOut}>
          <LogOut className="text-muted-foreground" aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

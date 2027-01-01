"use client"

import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import { CircleAlert, CircleCheck, ExternalLink, Info, X } from "lucide-react"
import type { ReactNode } from "react"

/**
 * The studio's toasts on Base UI's Toast (polish-studio-list design.md §1). Not stacked:
 * each toast keeps its own line, the newest at the bottom, so every result stays readable.
 * Bottom right from 1024 px, along the bottom edge narrower, above the safe area.
 */
function ToastProvider({ children }: Readonly<{ children: ReactNode }>) {
  return <ToastPrimitive.Provider limit={3}>{children}</ToastPrimitive.Provider>
}

const icon = {
  success: <CircleCheck className="mt-0.5 size-4 shrink-0 text-published-dot" aria-hidden />,
  error: <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />,
  // Neither a success nor a failure, such as a post deleted elsewhere.
  info: <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />,
}

function ToastViewport() {
  const { toasts } = ToastPrimitive.useToastManager()
  return (
    <ToastPrimitive.Portal>
      <ToastPrimitive.Viewport
        data-slot="toast-viewport"
        className="fixed inset-x-4 bottom-[calc(1rem+var(--toast-safe-bottom))] z-50 flex flex-col-reverse gap-2 rounded-xl lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-[min(22rem,calc(100vw-2rem))]"
      >
        {toasts.map((toast) => (
          <ToastPrimitive.Root
            key={toast.id}
            toast={toast}
            data-slot="toast"
            className="flex items-start gap-2.5 rounded-xl bg-popover py-3 pr-2 pl-3.5 text-sm text-popover-foreground shadow-lg ring-1 ring-border transition-opacity duration-150 data-ending-style:opacity-0 data-limited:hidden data-starting-style:opacity-0"
          >
            {icon[toast.type === "error" || toast.type === "info" ? toast.type : "success"]}
            {/* The link goes under the text when both don't fit, as at 200% text on a phone. */}
            <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-3">
              <ToastPrimitive.Title className="min-w-0 grow basis-40 [overflow-wrap:anywhere]" />
              <ToastLink data={toast.data as unknown} />
            </div>
            {/* 44 by 44 px to tap below 1024 px, reaching into the toast's padding. */}
            <ToastPrimitive.Close
              className="-my-3 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:text-foreground lg:-my-1.5 lg:size-8"
              aria-label="Dismiss"
            >
              <X className="size-4" aria-hidden />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
      </ToastPrimitive.Viewport>
    </ToastPrimitive.Portal>
  )
}

/**
 * A toast's link, for the signed-out toast (add-owner-login design.md §11, mockups/toast-laptop-light.png):
 * sign in in a new tab, so the flow the owner is in stays open. Its name says so; the icon shows it.
 * 44 by 44 px to tap below 1024 px, reaching into the toast's padding as Dismiss does.
 */
function ToastLink({ data }: Readonly<{ data: unknown }>) {
  const link = (data as { link?: { href?: unknown; label?: unknown } } | undefined)?.link
  if (typeof link?.href !== "string" || typeof link.label !== "string") return null
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener"
      className="-my-3 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-1 font-semibold text-primary no-underline hover:underline lg:-my-1.5 lg:min-h-8 lg:min-w-0"
    >
      {link.label}
      <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

export { ToastProvider, ToastViewport }
export const useToastManager = ToastPrimitive.useToastManager

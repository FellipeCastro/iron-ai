"use client"

import NextLink, { useLinkStatus } from "next/link"
import { createPortal } from "react-dom"

/** Next's `Link` plus a thin bar at the top of the screen while the next page is on its way. Use it instead of `next/link`. */
export default function Link({ children, ...props }: React.ComponentProps<typeof NextLink>) {
  return (
    <NextLink {...props}>
      {children}
      <LinkProgress />
    </NextLink>
  )
}

/** Outside the link in the DOM (portal), so it never moves the content of the link nor gets clipped by it. */
function LinkProgress() {
  const { pending } = useLinkStatus()
  if (!pending) return null
  return createPortal(
    <div role="progressbar" aria-label="Carregando página" className="pointer-events-none fixed inset-x-0 top-0 z-100 h-[calc(env(safe-area-inset-top)+3px)] animate-nav-progress-in overflow-hidden">
      <div className="absolute bottom-0 left-0 h-[3px] w-2/5 animate-nav-progress rounded-full bg-brand motion-reduce:w-full motion-reduce:animate-none" />
    </div>,
    document.body,
  )
}

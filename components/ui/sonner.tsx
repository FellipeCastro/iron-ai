"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Iron AI toast: a dark pill centered at the bottom, kept above the mobile bottom nav.
// It is dark on both themes (colors below), so Sonner's own theme stays fixed.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      // Sonner's mobileOffset only applies below 600px, but the bottom nav shows up to 1024px: the CSS variable
      // (app/globals.css) switches between 96px and 24px at the lg breakpoint.
      offset={{ bottom: "var(--toaster-offset-bottom)" }}
      mobileOffset={{ bottom: "var(--toaster-offset-bottom)" }}
      containerAriaLabel="Notificações"
      duration={3000}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-green-400" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4 text-amber-300" />,
        error: <OctagonXIcon className="size-4 text-brand" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast: "!px-5 !py-3 !text-[15px] !font-medium !shadow-[0_10px_30px_rgba(0,0,0,0.25)]",
        },
      }}
      style={
        {
          "--normal-bg": "var(--surface-dark)",
          "--normal-text": "#ffffff",
          "--normal-border": "transparent",
          "--success-bg": "var(--surface-dark)",
          "--success-text": "#ffffff",
          "--success-border": "transparent",
          "--error-bg": "var(--surface-dark)",
          "--error-text": "#ffffff",
          "--error-border": "transparent",
          "--border-radius": "9999px",
          "--width": "min(420px, calc(100vw - 32px))",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }

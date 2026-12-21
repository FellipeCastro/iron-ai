import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/nextjs";

type Appearance = NonNullable<ComponentProps<typeof ClerkProvider>["appearance"]>;

// Visual identity of the landing page applied to every Clerk component.
// Tailwind classes win over Clerk's styles because of the `clerk` layer declared in globals.css.
// Colors are design tokens, so Clerk follows the theme. Never use `--accent` or `--border` here: Clerk sets its own
// values for them on its elements. Use the copies `--clerk-hover` and `--clerk-line` (app/globals.css).
export const clerkAppearance: Appearance = {
  cssLayerName: "clerk",
  variables: {
    colorPrimary: "var(--foreground)",
    colorPrimaryForeground: "var(--primary-foreground)",
    colorForeground: "var(--foreground)",
    colorMutedForeground: "var(--muted-foreground)",
    colorBackground: "var(--clerk-surface)",
    colorInput: "var(--background)",
    colorInputForeground: "var(--foreground)",
    colorBorder: "var(--clerk-line)",
    colorNeutral: "var(--chart-2)",
    colorDanger: "var(--brand)",
    fontFamily: "var(--font-funnel), system-ui, sans-serif",
    borderRadius: "6px",
  },
  options: {
    socialButtonsVariant: "blockButton",
  },
  // Shared by every component (sign-in/up, user button popover, account modal).
  elements: {
    socialButtonsBlockButton: "h-11 rounded-md border-clerk-line text-[15px] font-medium hover:bg-clerk-hover",
    dividerLine: "bg-divider",
    formFieldLabel: "text-[14px] font-medium text-foreground",
    formFieldInput: "h-11 rounded-md border-clerk-line px-4 text-[16px] sm:text-[15px] focus:border-foreground",
    formButtonPrimary:
      "h-11 rounded-md bg-primary text-[15px] text-primary-foreground font-semibold normal-case shadow-none transition-opacity hover:bg-primary hover:opacity-85",
    footerActionLink: "font-semibold text-foreground underline-offset-4 hover:text-foreground hover:underline",
    userButtonAvatarBox: "size-9",
  },
  // The narrow centered card only suits the auth flows. The account modal (<UserProfile />) is a two-column
  // layout and must keep Clerk's own width, otherwise its content is squeezed and clipped.
  signIn: { elements: authCard() },
  signUp: { elements: authCard() },
};

function authCard() {
  return {
    rootBox: "w-full max-w-[560px]",
    cardBox: "w-full max-w-[560px] rounded-lg border border-divider shadow-[0_8px_30px_rgba(0,0,0,0.06)]",
    card: "px-10 py-11 shadow-none",
    headerTitle: "text-[26px] font-semibold tracking-[-0.01em] text-foreground",
    headerSubtitle: "text-[15px] text-muted-foreground",
    footer: "bg-[#fafaf7] dark:bg-muted",
  };
}

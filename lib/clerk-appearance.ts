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
    colorInput: "var(--field)",
    colorInputForeground: "var(--foreground)",
    colorBorder: "var(--clerk-line)",
    colorNeutral: "var(--chart-2)",
    colorDanger: "var(--brand)",
    fontFamily: "var(--font-brand), system-ui, sans-serif",
    borderRadius: "12px",
  },
  options: {
    socialButtonsVariant: "blockButton",
  },
  // Shared by every component (sign-in/up, user button popover, account modal).
  elements: {
    socialButtonsBlockButton: "h-12 rounded-full border border-solid border-clerk-line text-[15px] font-semibold text-foreground shadow-none hover:bg-clerk-hover",
    socialButtonsBlockButtonText: "text-[15px]",
    dividerLine: "bg-divider",
    formFieldLabel: "text-[13px] font-medium text-foreground",
    formFieldInput: "h-12 max-h-none rounded-full border border-solid border-transparent bg-field px-5 text-[16px] shadow-none placeholder:text-[14px] placeholder:text-muted-foreground focus:border-foreground",
    formButtonPrimary:
      "h-12 rounded-full bg-primary text-[15px] text-primary-foreground font-bold normal-case shadow-none transition-opacity before:hidden after:hidden hover:bg-primary hover:opacity-85",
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
    rootBox: "w-full max-w-[520px]",
    cardBox: "w-full max-w-[520px] rounded-card border border-divider shadow-card",
    card: "px-5 py-7 shadow-none sm:px-10 sm:py-11",
    headerTitle: "text-[24px] leading-8 font-bold text-foreground sm:text-[28px] sm:leading-9",
    headerSubtitle: "text-[14px] text-muted-foreground",
    footer: "bg-[#fafaf7] dark:bg-muted",
  };
}

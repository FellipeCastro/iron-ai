/** Id of the element Sentry creates to hold the feedback form. */
export const FEEDBACK_ID = "sentry-feedback";

/**
 * Colors of Sentry's feedback form, from the tokens in app/globals.css (they reach the shadow root and follow the theme).
 * Sentry redefines `--background`, `--foreground` and `--border` in there, so those three cannot be used.
 */
export const feedbackTheme = {
  foreground: "var(--secondary-foreground)",
  background: "var(--card)",
  accentForeground: "var(--primary-foreground)",
  accentBackground: "var(--primary)",
  successColor: "var(--success)",
  errorColor: "var(--danger)",
  border: "1px solid var(--input)",
  boxShadow: "0 20px 60px rgba(0, 0, 0, 0.18)",
  outline: "2px solid var(--ring)",
  interactiveFilter: "none",
};

/** Same look as components/ui/dialog.tsx, button.tsx and textarea.tsx: change them together. */
const FORM_CSS = `
  :host { color-scheme: inherit; --font-family: var(--font-brand), system-ui, sans-serif; }
  :host .dialog { background: rgba(0, 0, 0, 0.5); }
  :host .dialog__position {
    inset: auto; padding: 0; box-sizing: border-box;
    width: min(420px, calc(100vw - 2 * var(--page-margin)));
    max-height: calc(100dvh - 2 * var(--page-margin));
  }
  :host .dialog__content {
    box-sizing: border-box; padding: 20px; border: 0;
    border-radius: var(--card-radius); background: var(--secondary);
  }
  :host .dialog__header { justify-content: center; }
  :host .dialog__title { width: auto; text-align: center; text-transform: uppercase; font-size: 17px; line-height: 24px; font-weight: 800; }
  /* Only the panel scrolls: inner scroll areas would cut the focus ring of the field. */
  :host .form { flex: none; overflow: visible; }
  :host .form__right { box-sizing: border-box; width: 100%; min-width: 0; overflow: visible; gap: 16px; }
  :host .form__error-container { text-align: center; font-size: 13px; line-height: 20px; }
  :host .form__label { gap: 8px; }
  :host .form__label__text { justify-content: center; font-size: 13px; line-height: 20px; font-weight: 500; }
  :host .form__label__text--required { font-size: 12px; font-weight: 400; color: var(--muted-foreground); }
  /* 16px of text on touch screens, or iOS zooms the page. */
  :host .form__input {
    width: 100%; padding: 14px 20px; border: 1px solid transparent; border-radius: 16px;
    background: var(--field-strong); font-size: 16px; line-height: 24px; font-weight: 400;
  }
  :host .form__input::placeholder { opacity: 1; color: var(--muted-foreground); }
  :host .form__input:focus-visible {
    outline: none; border-color: var(--ring);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 15%, transparent);
  }
  :host .btn {
    height: 48px; padding: 0 20px; border-radius: 9999px; font-size: 15px; font-weight: 600;
    transition: opacity 0.15s, transform 0.15s;
  }
  :host .btn:active { transform: scale(0.98); }
  :host .btn[disabled] { opacity: 0.4; }
  :host .btn--primary { border: 0; font-weight: 700; }
  :host .btn--primary:hover { opacity: 0.85; }
  :host .btn--default:hover { background: var(--accent); }
  :host .btn:focus-visible { outline: var(--outline); outline-offset: 2px; }
  @media (min-width: 40rem) {
    :host .dialog__content { padding: 28px; }
  }
  @media (min-width: 40rem) and (pointer: fine) {
    :host .form__input { font-size: 14px; }
  }
`;

/** Makes Sentry's form look like the app's dialogs. Runs when it opens: it lives in a shadow root, out of reach of globals.css. */
export function styleFeedbackForm() {
  const root = document.getElementById(FEEDBACK_ID)?.shadowRoot;
  if (!root || root.querySelector("style[data-app]")) return;
  const style = document.createElement("style");
  style.dataset.app = "";
  style.textContent = FORM_CSS;
  root.append(style);
}

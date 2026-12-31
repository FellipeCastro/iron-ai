import * as Sentry from "@sentry/nextjs";
import { FEEDBACK_ID, feedbackTheme, styleFeedbackForm } from "@/lib/feedback-form";
import { sentryOptions } from "@/lib/sentry";

Sentry.init({
  ...sentryOptions,
  integrations: [
    // No floating widget: the form opens from our own button (components/app/feedback-button.tsx).
    // Only the message is asked: no name, email or screenshot.
    Sentry.feedbackIntegration({
      id: FEEDBACK_ID,
      autoInject: false,
      onFormOpen: styleFeedbackForm,
      // One set of colors: the tokens in it already change with the app's theme.
      colorScheme: "light",
      showName: false,
      showEmail: false,
      enableScreenshot: false,
      showBranding: false,
      formTitle: "Enviar feedback",
      messageLabel: "Mensagem",
      messagePlaceholder: "Conte o que achou, o que deu errado ou o que poderia melhorar.",
      submitButtonLabel: "Enviar",
      cancelButtonLabel: "Cancelar",
      confirmButtonLabel: "Confirmar",
      isRequiredLabel: "(obrigatório)",
      successMessageText: "Obrigado pelo feedback!",
      themeLight: feedbackTheme,
    }),
  ],
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

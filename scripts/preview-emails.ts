import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sendEmail } from "../lib/email/client";
import { activationEmail, cartRecoveryEmail, inactivityEmail, paymentFailedEmail, winbackEmail } from "../lib/email/templates";
import { siteUrl } from "../lib/env";

/**
 * Renders every automatic e-mail with sample data, to review the copy and layout. Touches no database.
 *
 *   npx tsx --env-file=.env scripts/preview-emails.ts <out-dir>              → one .html per e-mail + index.html
 *   npx tsx --env-file=.env scripts/preview-emails.ts <out-dir> <address>    → also sends them all to <address>
 *
 * Sending uses RESEND_API_KEY and EMAIL_FROM; subjects get a "[teste]" prefix. Images load from NEXT_PUBLIC_SITE_URL,
 * so they only show in the inbox when it is a public URL.
 */

const [outDir, to] = process.argv.slice(2);
if (!outDir) {
  console.error("Uso: npx tsx --env-file=.env scripts/preview-emails.ts <pasta-de-saida> [e-mail]");
  process.exit(1);
}

const site = siteUrl();
const unsubscribeUrl = `${site}/api/email/unsubscribe?u=exemplo&t=exemplo`;
const firstName = "Ana";

const emails: { id: string; label: string; email: { subject: string; html: string; text: string } }[] = [
  ...[1, 2, 3].map((step) => ({
    id: `cart_${step}`,
    label: `Carrinho ${step} (${["1h", "24h", "72h"][step - 1]} após o cadastro)`,
    email: cartRecoveryEmail(step as 1 | 2 | 3, { firstName, subscribeUrl: `${site}/assinar`, unsubscribeUrl }),
  })),
  ...[1, 2, 3].map((step) => ({
    id: `activation_${step}`,
    label: `Ativação ${step} (${["1h", "24h", "72h"][step - 1]} após assinar, sem Telegram)`,
    email: activationEmail(step, { firstName, dashboardUrl: `${site}/dashboard` }),
  })),
  ...[1, 2, 3].map((step) => ({
    id: `inactive_${step}`,
    label: `Inatividade ${step} (${[7, 14, 21][step - 1]} dias sem treino)`,
    email: inactivityEmail(step, { firstName, daysSince: [8, 15, 22][step - 1], nextDay: "Treino B (Costas e bíceps)", chatUrl: "https://t.me/seu_bot", unsubscribeUrl }),
  })),
  {
    id: "inactive_1_never_trained",
    label: "Inatividade 1, variação: conectou e nunca treinou, sem rotina",
    email: inactivityEmail(1, { firstName, daysSince: null, nextDay: null, chatUrl: "https://t.me/seu_bot", unsubscribeUrl }),
  },
  ...[1, 2].map((step) => ({
    id: `payment_${step}`,
    label: `Pagamento recusado ${step} (${["na hora", "4 dias depois"][step - 1]})`,
    email: paymentFailedEmail(step, { firstName, payUrl: "https://invoice.stripe.com/i/exemplo" }),
  })),
  ...([[1, "fresh"], [2, "fresh"], [2, "farewell"], [3, "fresh"]] as const).map(([step, group]) => ({
    id: `winback_${step}_${group}`,
    label: `Campanha ${step} (${group === "fresh" ? "nunca recebeu e-mail" : "já recebeu o último da recuperação"})`,
    email: winbackEmail(step, { firstName, group, subscribeUrl: `${site}/assinar`, unsubscribeUrl }),
  })),
  {
    id: "no_name",
    label: "Sem nome na Clerk (saudação genérica)",
    email: activationEmail(1, { firstName: null, dashboardUrl: `${site}/dashboard` }),
  },
];

const dir = resolve(outDir);
mkdirSync(dir, { recursive: true });
for (const { id, email } of emails) {
  writeFileSync(join(dir, `${id}.html`), email.html);
  writeFileSync(join(dir, `${id}.txt`), `Assunto: ${email.subject}\n\n${email.text}`);
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
writeFileSync(
  join(dir, "index.html"),
  `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>E-mails do Iron AI</title>
<style>body{font-family:system-ui,sans-serif;margin:0;display:flex;height:100vh}nav{width:340px;overflow:auto;border-right:1px solid #ddd;padding:12px}
a{display:block;padding:8px;border-radius:6px;color:#111;text-decoration:none;font-size:14px}a:hover{background:#f2f2f2}small{color:#777;display:block}iframe{flex:1;border:0}</style></head>
<body><nav>${emails.map((e) => `<a href="${e.id}.html" target="view">${esc(e.label)}<small>${esc(e.email.subject)}</small></a>`).join("")}</nav>
<iframe name="view" src="${emails[0].id}.html"></iframe></body></html>`,
);
console.log(`${emails.length} e-mails gerados. Abra ${join(dir, "index.html")}`);

async function sendAll(address: string) {
  for (const { id, email } of emails) {
    const resendId = await sendEmail({ to: address, ...email, subject: `[teste] ${email.subject}` });
    console.log(`enviado ${id} (${resendId})`);
    await new Promise((r) => setTimeout(r, 700)); // Resend: 2 req/s
  }
}

if (to) {
  sendAll(to).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

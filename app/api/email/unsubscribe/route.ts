import { eq, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db, users } from "@/db";
import { UNSUBSCRIBE_PATH, verifyUnsubscribeToken } from "@/lib/email/unsubscribe";

// Public route (no session): the HMAC token in the link is the only check. proxy.ts leaves /api routes to themselves.
// POST records the opt-out: the RFC 8058 one-click request from Gmail/Yahoo, or the button on the GET page.
// GET only shows the confirmation button: link scanners (Safe Links, antivirus) open e-mail links on their own,
// and a GET that wrote would unsubscribe people who never clicked.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readParams(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") ?? "";
  const t = req.nextUrl.searchParams.get("t") ?? "";
  return UUID.test(u) && t && verifyUnsubscribeToken(u, t) ? { userId: u, token: t } : null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function page(title: string, body: string, status = 200) {
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · Iron AI</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#f7fbf7;color:#111">
<main style="max-width:480px;margin:80px auto;padding:32px;background:#fff;border-radius:16px">
<p style="margin:0 0 24px;font-size:20px;font-weight:700">Iron AI</p><h1 style="margin:0 0 12px;font-size:24px">${esc(title)}</h1>${body}
</main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

const invalid = () =>
  page("Link inválido", `<p style="font-size:16px;line-height:24px;color:#333">Este link de descadastro não é válido. Use o link do e-mail mais recente.</p>`, 400);

export async function GET(req: NextRequest) {
  const params = readParams(req);
  if (!params) return invalid();
  const action = `${UNSUBSCRIBE_PATH}?u=${encodeURIComponent(params.userId)}&t=${encodeURIComponent(params.token)}`;
  return page(
    "Cancelar e-mails",
    `<p style="font-size:16px;line-height:24px;color:#333">Confirme para não receber mais os lembretes do Iron AI por e-mail.</p>
<form method="post" action="${esc(action)}"><button type="submit" style="margin-top:8px;padding:12px 24px;border:0;border-radius:999px;background:#111;color:#fff;font-size:16px;font-weight:600;cursor:pointer">Não quero mais receber</button></form>`,
  );
}

export async function POST(req: NextRequest) {
  const params = readParams(req);
  if (!params) return invalid();
  // Keeps the first opt-out date. A deleted account has no row: nothing to update, same answer.
  await db
    .update(users)
    .set({ marketingOptOutAt: sql`coalesce(${users.marketingOptOutAt}, now())` })
    .where(eq(users.id, params.userId));
  return page("Pronto", `<p style="font-size:16px;line-height:24px;color:#333">Você não receberá mais esses e-mails.</p>`);
}

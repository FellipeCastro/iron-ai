import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, emailLog, users } from "@/db";
import { unsubscribeToken } from "@/lib/email/unsubscribe";
import { GET, POST } from "@/app/api/email/unsubscribe/route";
import { cartRecovery } from "@/trigger/cart-recovery";
import { createSubscription, createUser } from "./helpers/factories";
import { clerkState, resendCalls, resendState } from "./helpers/mocks";
import { request } from "./helpers/requests";
import { runTask } from "./helpers/tasks";

// Recuperação de carrinho: a task roda pelo `run`, contra o banco real, com Clerk e Resend simulados.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

beforeAll(() => {
  process.env.RESEND_API_KEY ??= "re_test";
  process.env.EMAIL_FROM ??= "Iron AI <contato@example.com>";
  process.env.EMAIL_UNSUBSCRIBE_SECRET ??= "unsubscribe-secret-test";
  process.env.CLERK_SECRET_KEY ??= "sk_test_fake";
  process.env.EMAIL_SEND_INTERVAL_MS = "0";
});

/** Usuário cadastrado há `ageMs`, com perfil na Clerk falsa. */
async function lead(ageMs: number, now: number, overrides: Partial<typeof users.$inferInsert> = {}) {
  const user = await createUser({ createdAt: new Date(now - ageMs), ...overrides });
  clerkState.profiles.set(user.clerkId, { firstName: "Ana", email: `${user.id}@example.com` });
  return user;
}

const run = (now: number) => runTask<{ timestamp: Date }, { sent: number; skipped: number; failed: number }>(cartRecovery, { timestamp: new Date(now) });
const kinds = async (userId: string) => (await db.select().from(emailLog).where(eq(emailLog.userId, userId))).map((r) => r.kind).sort();
const statuses = async (userId: string) =>
  (await db.select().from(emailLog).where(eq(emailLog.userId, userId))).map((r) => `${r.kind}:${r.status}`).sort();

describe("cart-recovery", () => {
  it("quando o lead tem 2h de conta, então recebe a etapa 1 com link para /assinar e cabeçalhos de descadastro", async () => {
    const now = Date.now();
    const user = await lead(2 * HOUR, now);

    expect(await run(now)).toEqual({ sent: 1, skipped: 0, failed: 0 });

    expect(resendCalls).toHaveLength(1);
    const [call] = resendCalls;
    expect(call.to).toEqual([`${user.id}@example.com`]);
    expect(call.subject).toBe("Faltou só escolher o plano");
    expect(call.html).toContain("/assets/logo-icon-black.png");
    expect(call.html).toContain("/assinar?utm_source=email&amp;utm_medium=cart_recovery&amp;utm_campaign=step_1");
    expect(call.text).toContain("Oi, Ana,");
    expect(call.idempotencyKey).toBe(`cart-${user.id}-1`);
    expect(call.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(call.headers?.["List-Unsubscribe"]).toContain(`/api/email/unsubscribe?u=${user.id}&t=`);
    const [row] = await db.select().from(emailLog).where(eq(emailLog.userId, user.id));
    expect(row).toMatchObject({ kind: "cart_1", status: "sent", resendId: "re_email_1" });
  });

  it("quando roda 2 vezes, então não reenvia", async () => {
    const now = Date.now();
    await lead(2 * HOUR, now);

    await run(now);
    const second = await run(now + 10 * 60_000);

    expect(second).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(resendCalls).toHaveLength(1);
  });

  it("segue a sequência 1h → 24h → 72h", async () => {
    const now = Date.now();
    const user = await lead(2 * HOUR, now);

    await run(now);
    await run(now + 23 * HOUR); // 25h de conta
    await run(now + 71 * HOUR); // 73h de conta
    await run(now + 72 * HOUR);

    expect(await kinds(user.id)).toEqual(["cart_1", "cart_2", "cart_3"]);
    expect(resendCalls).toHaveLength(3);
    expect(resendCalls[2].html).toContain("plan=annual");
  });

  it("quando o lead tem 10 dias de conta e nunca recebeu nada, então segue a sequência inteira a partir da etapa 1", async () => {
    const now = Date.now();
    const user = await lead(10 * DAY, now);

    await run(now);
    expect(await kinds(user.id)).toEqual(["cart_1"]);
    await run(now + 22 * HOUR); // ainda não: a etapa 2 conta a partir da etapa 1
    expect(await kinds(user.id)).toEqual(["cart_1"]);
    // +1 min: o claim da etapa 1 grava a hora real do banco, um instante depois de `now`.
    await run(now + 23 * HOUR + 60_000);
    await run(now + 71 * HOUR + 60_000);

    expect(await kinds(user.id)).toEqual(["cart_1", "cart_2", "cart_3"]);
    expect(resendCalls).toHaveLength(3);
  });

  it("quem já começou a sequência continua mesmo depois dos 30 dias de conta", async () => {
    const now = Date.now();
    const user = await lead(31 * DAY, now);
    await db.insert(emailLog).values({ userId: user.id, kind: "cart_1", status: "sent", sentAt: new Date(now - 2 * DAY) });

    expect(await run(now)).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(await kinds(user.id)).toEqual(["cart_1", "cart_2"]);
  });

  it("quem já recebeu uma etapa posterior pela regra antiga não volta para a etapa 1", async () => {
    const now = Date.now();
    const user = await lead(10 * DAY, now);
    await db.insert(emailLog).values({ userId: user.id, kind: "cart_3", status: "sent", sentAt: new Date(now - 5 * DAY) });

    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });

  it("não envia para quem tem menos de 1h ou mais de 30 dias de conta", async () => {
    const now = Date.now();
    await lead(30 * 60_000, now);
    await lead(31 * DAY, now);

    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(resendCalls).toHaveLength(0);
  });

  it("não envia para quem tem assinatura (qualquer status), acesso cortesia ou descadastro", async () => {
    const now = Date.now();
    const active = await lead(2 * HOUR, now);
    await createSubscription(active.id);
    const canceled = await lead(2 * HOUR, now);
    await createSubscription(canceled.id, { status: "canceled" });
    await lead(2 * HOUR, now, { complimentary: true });
    await lead(2 * HOUR, now, { marketingOptOutAt: new Date(now - HOUR) });

    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(resendCalls).toHaveLength(0);
    expect(await db.select().from(emailLog)).toHaveLength(0);
  });

  it("quando o usuário não existe mais na Clerk, então mantém o claim e não envia", async () => {
    const now = Date.now();
    const user = await createUser({ createdAt: new Date(now - 2 * HOUR) });

    expect(await run(now)).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(await statuses(user.id)).toEqual(["cart_1:skipped"]);
    expect(resendCalls).toHaveLength(0);
  });

  it("quando o Resend falha de forma transitória, então o claim fica pendente e a próxima run reenvia com a mesma chave", async () => {
    const now = Date.now();
    const user = await lead(2 * HOUR, now);
    resendState.fail.push({ status: 500, name: "internal_server_error" });

    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(await statuses(user.id)).toEqual(["cart_1:pending"]);
    // Ainda dentro do prazo de uma run em andamento: não é retomado.
    expect(await run(now + 5 * 60_000)).toEqual({ sent: 0, skipped: 0, failed: 0 });

    expect(await run(now + HOUR)).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(await statuses(user.id)).toEqual(["cart_1:sent"]);
    expect(resendCalls.map((c) => c.idempotencyKey)).toEqual([`cart-${user.id}-1`]);
  });

  it("quando uma run morreu depois do claim, então a próxima retoma; fora da janela de idempotência, fecha sem enviar", async () => {
    const now = Date.now();
    const recent = await lead(3 * HOUR, now);
    const old = await lead(26 * HOUR, now);
    await db.insert(emailLog).values([
      { userId: recent.id, kind: "cart_1", sentAt: new Date(now - HOUR), attemptedAt: new Date(now - HOUR) },
      { userId: old.id, kind: "cart_1", sentAt: new Date(now - 25 * HOUR), attemptedAt: new Date(now - 25 * HOUR) },
    ]);

    // O antigo fica com a etapa 1 encerrada como pulada e segue a sequência normal (etapa 2 já devida).
    expect(await run(now)).toEqual({ sent: 2, skipped: 0, failed: 0 });
    expect(await statuses(recent.id)).toEqual(["cart_1:sent"]);
    expect(await statuses(old.id)).toEqual(["cart_1:skipped", "cart_2:sent"]);
    expect(resendCalls.map((c) => c.idempotencyKey).sort()).toEqual([`cart-${old.id}-2`, `cart-${recent.id}-1`].sort());
  });

  it("quando o Resend recusa o endereço, então mantém o claim e não tenta de novo", async () => {
    const now = Date.now();
    const user = await lead(2 * HOUR, now);
    resendState.fail.push({ status: 422, name: "validation_error" });

    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(await run(now + HOUR)).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(await statuses(user.id)).toEqual(["cart_1:skipped"]);
  });
});

describe("descadastro (/api/email/unsubscribe)", () => {
  const url = (userId: string, token: string) => `/api/email/unsubscribe?u=${userId}&t=${encodeURIComponent(token)}`;
  const optOut = async (userId: string) => (await db.query.users.findFirst({ where: eq(users.id, userId) }))?.marketingOptOutAt;

  it("POST com token inválido → 400 e não grava", async () => {
    const user = await createUser();
    const res = await POST(request(url(user.id, "errado"), { method: "POST", body: "List-Unsubscribe=One-Click" }));
    expect(res.status).toBe(400);
    expect(await optOut(user.id)).toBeNull();
  });

  it("POST com token de outro usuário → 400", async () => {
    const user = await createUser();
    const other = await createUser();
    const res = await POST(request(url(user.id, unsubscribeToken(other.id)), { method: "POST" }));
    expect(res.status).toBe(400);
  });

  it("POST one-click válido grava o descadastro, e a task deixa de enviar", async () => {
    const now = Date.now();
    const user = await lead(2 * HOUR, now);
    const res = await POST(request(url(user.id, unsubscribeToken(user.id)), { method: "POST", body: "List-Unsubscribe=One-Click" }));

    expect(res.status).toBe(200);
    expect(await optOut(user.id)).toBeInstanceOf(Date);
    expect(await run(now)).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });

  it("GET mostra a confirmação sem gravar (scanners de link não descadastram)", async () => {
    const user = await createUser();
    const res = await GET(request(url(user.id, unsubscribeToken(user.id))));

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('method="post"');
    expect(await optOut(user.id)).toBeNull();
  });
});

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTelegramLinkAction, startCheckoutAction } from "@/app/(app)/actions";
import { checkoutSlots, db, linkTokens } from "@/db";
import { createUser } from "./helpers/factories";
import { signIn, stripeMock } from "./helpers/mocks";

const BLOCKED = { ok: false, error: "Muitas tentativas seguidas. Espere alguns minutos e tente de novo." };
const MAX_CHECKOUT = 20;
const MAX_LINKS = 10;

async function login() {
  const user = await createUser();
  signIn(user.clerkId);
  return user;
}

describe("limite de tentativas por usuário: checkout", () => {
  const nearLimit = (userId: string, attempts: number, since = sql`now()`) => db.insert(checkoutSlots).values({ userId, attempts, attemptsSince: since });

  it("quando passa do limite, então recusa sem falar com o Stripe", async () => {
    const user = await login();
    await nearLimit(user.id, MAX_CHECKOUT - 1);

    expect(await startCheckoutAction({ plan: "monthly", idempotencyKey: randomUUID() })).toMatchObject({ ok: true });
    vi.clearAllMocks();
    expect(await startCheckoutAction({ plan: "monthly", idempotencyKey: randomUUID() })).toEqual(BLOCKED);
    expect(await startCheckoutAction({ plan: "annual" })).toEqual(BLOCKED);

    expect(stripeMock.checkout.sessions.list).not.toHaveBeenCalled();
    expect(stripeMock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("quando 2 chamadas simultâneas disputam a última tentativa, então só uma passa", async () => {
    const user = await login();
    await nearLimit(user.id, MAX_CHECKOUT - 1);

    const results = await Promise.all([startCheckoutAction({ plan: "monthly" }), startCheckoutAction({ plan: "monthly" })]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual(BLOCKED);
  });

  it("quando a janela de 10 minutos passou, então volta a aceitar; e o limite de um usuário não afeta o outro", async () => {
    const blocked = await login();
    await nearLimit(blocked.id, MAX_CHECKOUT);
    expect(await startCheckoutAction({ plan: "monthly" })).toEqual(BLOCKED);

    await login();
    expect(await startCheckoutAction({ plan: "monthly" })).toMatchObject({ ok: true });

    signIn(blocked.clerkId);
    await db.update(checkoutSlots).set({ attemptsSince: sql`now() - interval '11 minutes'` }).where(eq(checkoutSlots.userId, blocked.id));
    expect(await startCheckoutAction({ plan: "monthly" })).toMatchObject({ ok: true });
    expect((await db.select().from(checkoutSlots).where(eq(checkoutSlots.userId, blocked.id)))[0].attempts).toBe(1);
  });
});

describe("limite de tentativas por usuário: link do Telegram", () => {
  beforeEach(() => vi.stubEnv("TELEGRAM_BOT_USERNAME", "iron_bot"));
  const tokens = (userId: string) => db.select().from(linkTokens).where(eq(linkTokens.userId, userId));

  it("quando 12 pedidos chegam juntos, então cria só 10 links", async () => {
    const user = await login();

    const results = await Promise.all(Array.from({ length: MAX_LINKS + 2 }, () => createTelegramLinkAction()));

    expect(results.filter((r) => r.ok)).toHaveLength(MAX_LINKS);
    expect(results.filter((r) => !r.ok)).toEqual([BLOCKED, BLOCKED]);
    expect(await tokens(user.id)).toHaveLength(MAX_LINKS);
  });

  it("quando os links anteriores já venceram, então volta a criar", async () => {
    const user = await login();
    await db.insert(linkTokens).values(Array.from({ length: MAX_LINKS }, () => ({ tokenHash: randomUUID(), userId: user.id, expiresAt: new Date(Date.now() - 1000) })));

    expect(await createTelegramLinkAction()).toMatchObject({ ok: true });
  });
});

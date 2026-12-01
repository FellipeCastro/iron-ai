import { ClerkAPIResponseError } from "@clerk/nextjs/errors";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deleteAccountAction, openBillingPortalAction } from "@/app/(app)/actions";
import { db, sessions, subscriptions, telegramLinks, users } from "@/db";
import { DeletedAccountError, ensureUser } from "@/lib/services/users";
import { createExercise, createSession, createSet, createSubscription, createUser, linkTelegram } from "./helpers/factories";
import { clerkMock, clerkState, sentryMock, signIn, stripeMock, stripeState } from "./helpers/mocks";

/** Destino de um `redirect()` do Next (o erro tem digest "NEXT_REDIRECT;<tipo>;<url>;<status>;"), ou null. */
const redirectTarget = (err: unknown) => {
  const digest = (err as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;") ? digest.split(";").slice(2, -2).join(";") : null;
};

const userExists = async (id: string) => Boolean(await db.query.users.findFirst({ where: eq(users.id, id) }));

/**
 * Usuário com cliente Stripe, assinatura, Telegram e um treino com série (de exercício do catálogo).
 * O caso do exercício personalizado já usado em séries tem teste próprio.
 */
async function populatedUser() {
  const user = await createUser({ stripeCustomerId: `cus_${Math.random().toString(36).slice(2, 8)}` });
  await createSubscription(user.id);
  await linkTelegram(user.id);
  const session = await createSession(user.id);
  const exercise = await createExercise();
  await createSet(session.id, exercise.id);
  return user;
}

const rowsOf = async (userId: string) => ({
  sessions: (await db.select().from(sessions).where(eq(sessions.userId, userId))).length,
  subscriptions: (await db.select().from(subscriptions).where(eq(subscriptions.userId, userId))).length,
  telegram: (await db.select().from(telegramLinks).where(eq(telegramLinks.userId, userId))).length,
});

describe("openBillingPortalAction", () => {
  it("quando o usuário está logado, então devolve a URL do portal com return_url em /settings", async () => {
    const user = await createUser({ stripeCustomerId: "cus_portal" });
    signIn(user.clerkId);

    const result = await openBillingPortalAction();

    expect(result.ok).toBe(true);
    expect(stripeMock.billingPortal.sessions.create).toHaveBeenCalledWith({ customer: "cus_portal", return_url: "http://localhost:3000/settings" });
    if (result.ok) expect(result.data.url).toContain("portal.stripe.test");
  });

  it("quando o Stripe falha, então retorna erro amigável", async () => {
    const user = await createUser({ stripeCustomerId: "cus_portal" });
    signIn(user.clerkId);
    stripeState.fail.set("billingPortal.sessions.create", new Error("stripe down"));

    expect(await openBillingPortalAction()).toEqual({ ok: false, error: "Não foi possível abrir o gerenciamento da assinatura. Tente de novo." });
    expect(sentryMock.captureException).toHaveBeenCalled();
  });
});

describe("deleteAccountAction", () => {
  it("quando tudo dá certo, então cancela o cliente no Stripe, apaga o usuário e todos os seus dados, e apaga o login na Clerk", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    expect(stripeMock.customers.del).toHaveBeenCalledWith(user.stripeCustomerId);
    expect(await userExists(user.id)).toBe(false);
    expect(await rowsOf(user.id)).toEqual({ sessions: 0, subscriptions: 0, telegram: 0 });
    expect(clerkMock.deleteUser).toHaveBeenCalledWith(user.clerkId);
  });

  // Exercício personalizado já usado em séries: as FKs que apontam para ele cascateiam (migration 0006), então o DELETE passa.
  it("quando o usuário tem exercício personalizado já usado em séries, então a conta é apagada por inteiro", async () => {
    const user = await populatedUser();
    const custom = await createExercise({ ownerUserId: user.id });
    const [session] = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    await createSet(session.id, custom.id, { setPosition: 2 });
    signIn(user.clerkId);

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });
    expect(await userExists(user.id)).toBe(false);
  });

  it("quando o Stripe falha, então NADA é apagado e o usuário pode tentar de novo", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);
    stripeState.fail.set("customers.del", new Error("stripe down"));

    expect(await deleteAccountAction()).toEqual({ ok: false, error: "Não conseguimos cancelar sua assinatura. Tente de novo." });
    expect(await userExists(user.id)).toBe(true);
    expect(await rowsOf(user.id)).toEqual({ sessions: 1, subscriptions: 1, telegram: 1 });
    expect(clerkMock.deleteUser).not.toHaveBeenCalled();

    stripeState.fail.clear();
    expect(await deleteAccountAction()).toMatchObject({ ok: true });
    expect(await userExists(user.id)).toBe(false);
  });

  it("quando a Clerk falha, então os dados e o login continuam e uma nova tentativa conclui", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);
    clerkState.deleteUserError = new Error("clerk down");

    expect(await deleteAccountAction()).toEqual({ ok: false, error: "Não conseguimos apagar sua conta agora. Tente de novo." });
    expect(stripeMock.customers.del).toHaveBeenCalledWith(user.stripeCustomerId);
    expect(await userExists(user.id)).toBe(true);
    expect(await rowsOf(user.id)).toEqual({ sessions: 1, subscriptions: 1, telegram: 1 });
    expect(sentryMock.captureException).toHaveBeenCalled();

    clerkState.deleteUserError = null;
    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });
    expect(await userExists(user.id)).toBe(false);
  });

  it("quando a Clerk diz que o login já não existe (404), então a exclusão segue até o fim", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);
    clerkState.deleteUserError = new ClerkAPIResponseError("Not Found", { data: [], status: 404 });

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });
    expect(await userExists(user.id)).toBe(false);
  });

  it("quando tudo dá certo, então a ordem é Stripe, depois Clerk, depois o banco", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);
    let existedWhenClerkRan: boolean | undefined;
    clerkMock.deleteUser.mockImplementationOnce(async () => {
      existedWhenClerkRan = await userExists(user.id);
    });

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    expect(stripeMock.customers.del.mock.invocationCallOrder[0]).toBeLessThan(clerkMock.deleteUser.mock.invocationCallOrder[0]);
    expect(existedWhenClerkRan).toBe(true);
    expect(await userExists(user.id)).toBe(false);
  });

  it("depois da exclusão, então uma sessão antiga não recria o usuário", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    await expect(ensureUser(user.clerkId)).rejects.toBeInstanceOf(DeletedAccountError);
    expect(await userExists(user.id)).toBe(false);
    expect(await db.select().from(users).where(eq(users.clerkId, user.clerkId))).toHaveLength(0);
  });

  it("quando o usuário A apaga a conta, então os dados do usuário B continuam intactos", async () => {
    const a = await populatedUser();
    const b = await populatedUser();
    signIn(a.clerkId);

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    expect(await userExists(a.id)).toBe(false);
    expect(await userExists(b.id)).toBe(true);
    expect(await rowsOf(b.id)).toEqual({ sessions: 1, subscriptions: 1, telegram: 1 });
    expect(stripeMock.customers.del).not.toHaveBeenCalledWith(b.stripeCustomerId);
  });

  it("quando 2 exclusões simultâneas disparam, então nenhuma dá erro 500 e os dados somem uma vez só", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);

    const results = await Promise.allSettled([deleteAccountAction(), deleteAccountAction()]);

    // Cada uma termina bem ou, se a outra já apagou a conta antes de ela carregar o usuário, vai para a página
    // inicial (a sessão ficou sem conta). Nunca outro erro, e o usuário não é recriado.
    for (const r of results) {
      if (r.status === "fulfilled") expect(r.value).toEqual({ ok: true, data: undefined });
      else expect(redirectTarget(r.reason)).toBe("/");
    }
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(await userExists(user.id)).toBe(false);
    expect(await db.select().from(users).where(eq(users.clerkId, user.clerkId))).toHaveLength(0);
    expect(await rowsOf(user.id)).toEqual({ sessions: 0, subscriptions: 0, telegram: 0 });
  });

  it("quando a exclusão é repetida com a sessão antiga depois de concluída, então vai para a página inicial sem recriar o usuário", async () => {
    const user = await populatedUser();
    signIn(user.clerkId);
    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    const again = await deleteAccountAction().then(
      () => null,
      (err: unknown) => err,
    );

    expect(redirectTarget(again)).toBe("/");
    expect(await db.select().from(users).where(eq(users.clerkId, user.clerkId))).toHaveLength(0);
  });
});

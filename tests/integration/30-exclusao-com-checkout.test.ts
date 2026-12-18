import type { ErrorEvent } from "@sentry/nextjs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deleteAccountAction, startCheckoutAction } from "@/app/(app)/actions";
import { POST } from "@/app/api/webhooks/stripe/route";
import { db, users } from "@/db";
import { scrub } from "@/lib/sentry";
import { createUser } from "./helpers/factories";
import { clerkMock, putSubscription, sentryMock, signIn, stripeMock, stripeState } from "./helpers/mocks";
import { stripeEvent, stripeWebhookRequest } from "./helpers/requests";
import { withStripeTasks } from "./helpers/tasks";

const row = (id: string) => db.query.users.findFirst({ where: eq(users.id, id) });

describe("excluir a conta com um checkout sendo aberto em outra aba", () => {
  it("quando o checkout cria o cliente Stripe durante a exclusão, então esse cliente também é apagado", async () => {
    const user = await createUser();
    signIn(user.clerkId);
    // Entre "apagar a cobrança" (ainda não havia cliente) e "apagar os dados".
    clerkMock.deleteUser.mockImplementationOnce(async () => void (await startCheckoutAction({ plan: "monthly" })));

    expect(await deleteAccountAction()).toEqual({ ok: true, data: undefined });

    expect(stripeMock.customers.create).toHaveBeenCalledTimes(1);
    expect(await row(user.id)).toBeUndefined();
    expect(stripeState.customers.size).toBe(0);
  });

  it("quando o Stripe falha ao apagar esse cliente, então a conta fica com o id dele para a nova tentativa", async () => {
    const user = await createUser();
    signIn(user.clerkId);
    clerkMock.deleteUser.mockImplementationOnce(async () => {
      await startCheckoutAction({ plan: "monthly" });
      stripeState.fail.set("customers.del", new Error("stripe down"));
    });

    await deleteAccountAction();

    expect((await row(user.id))?.stripeCustomerId).toBe([...stripeState.customers.keys()][0]);
    expect(sentryMock.captureException).toHaveBeenCalled();
  });

  it("quando a conta some antes de o checkout gravar o cliente, então o checkout falha e não deixa cliente sem dono", async () => {
    const user = await createUser();
    signIn(user.clerkId);
    clerkMock.getUser.mockImplementationOnce(async (id: string) => {
      await db.delete(users).where(eq(users.id, user.id));
      return { id, firstName: null, lastName: null, primaryEmailAddress: { emailAddress: "a@example.com" }, emailAddresses: [] };
    });

    expect(await startCheckoutAction({ plan: "monthly" })).toEqual({ ok: false, error: "Não foi possível abrir o pagamento. Tente de novo." });

    expect(stripeState.customers.size).toBe(0);
    expect(stripeMock.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe("assinatura sem dono", () => {
  const deliver = (event: ReturnType<typeof stripeEvent>) => withStripeTasks(() => POST(stripeWebhookRequest(event)));
  const alerts = () => sentryMock.captureEvent.mock.calls.map(([e]) => scrub(structuredClone(e) as ErrorEvent)).filter((e) => e.message === "Stripe subscription without an account");

  it("quando alguém paga sem ter conta, então o dono é avisado uma vez, com os ids", async () => {
    putSubscription({ id: "sub_x", customer: "cus_x", status: "active" });
    const event = stripeEvent("customer.subscription.created", { id: "sub_x", object: "subscription" });

    await deliver(event);
    await deliver(event);

    expect(alerts()).toHaveLength(1);
    expect(alerts()[0].extra).toEqual({ event_id: event.id, customer_id: "cus_x", subscription_id: "sub_x" });
  });

  it("quando a assinatura já terminou (eco da exclusão da conta), então não avisa", async () => {
    putSubscription({ id: "sub_x", customer: "cus_x", status: "canceled" });
    await deliver(stripeEvent("customer.subscription.deleted", { id: "sub_x", object: "subscription" }));
    expect(alerts()).toHaveLength(0);
  });
});

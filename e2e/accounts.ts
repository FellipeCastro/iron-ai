import { randomUUID } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import Stripe from "stripe";
import { e2eEnv } from "./env";

// Contas criadas pelo teste no Clerk e no Stripe (modo teste), e como apagá-las.

const env = e2eEnv();
const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
const stripe = new Stripe(env.STRIPE_SECRET_KEY);

/** O Clerk não envia e-mail para endereços `+clerk_test` e aceita sempre este código. */
export const CLERK_TEST_CODE = "424242";

export type Account = { email: string; password: string };
export const newAccount = (): Account => ({ email: `e2e-${randomUUID()}+clerk_test@example.com`, password: `E2e-${randomUUID()}` });

/** Cria a conta direto no Clerk, sem passar pela tela de cadastro. */
export const createAccount = ({ email, password }: Account) => clerk.users.createUser({ emailAddress: [email], password, skipPasswordChecks: true });

/** Apagar o cliente no Stripe cancela a assinatura. */
async function deleteStripeCustomers(email: string) {
  const customers = await stripe.customers.list({ email });
  for (const customer of customers.data) await stripe.customers.del(customer.id);
}

async function deleteClerkUsers(email: string) {
  const users = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of users.data) await clerk.users.deleteUser(user.id);
}

/** Apaga a conta nos dois serviços, mesmo que um deles falhe, e repassa as falhas. Só alcança o e-mail gerado aqui. */
export async function deleteAccount({ email }: Account) {
  const results = await Promise.allSettled([deleteStripeCustomers(email), deleteClerkUsers(email)]);
  const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
  if (errors.length > 0) throw new AggregateError(errors, `[e2e] conta de teste não apagada por completo: ${errors.map(String).join("; ")}`);
}

/** Assinaturas do cliente com este e-mail no Stripe. */
export async function subscriptionsOf(email: string) {
  const customers = await stripe.customers.list({ email });
  const lists = await Promise.all(customers.data.map((c) => stripe.subscriptions.list({ customer: c.id, status: "all" })));
  return lists.flatMap((l) => l.data);
}

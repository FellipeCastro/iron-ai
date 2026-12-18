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

/** Apaga a conta nos dois serviços. Apagar o cliente no Stripe cancela a assinatura. Só alcança o e-mail gerado aqui. */
export async function deleteAccount({ email }: Account) {
  const customers = await stripe.customers.list({ email });
  for (const customer of customers.data) await stripe.customers.del(customer.id);
  const users = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of users.data) await clerk.users.deleteUser(user.id);
}

/** Assinaturas do cliente com este e-mail no Stripe. */
export async function subscriptionsOf(email: string) {
  const customers = await stripe.customers.list({ email });
  const lists = await Promise.all(customers.data.map((c) => stripe.subscriptions.list({ customer: c.id, status: "all" })));
  return lists.flatMap((l) => l.data);
}

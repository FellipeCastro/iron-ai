import { clerkSetup } from "@clerk/testing/playwright";
import prepareDatabase from "../tests/integration/global-setup";
import { e2eEnv } from "./env";

/** Prepara o banco de teste, com a mesma trava da suíte de integração, e o acesso de teste do Clerk. Devolve a limpeza. */
export default async function setup() {
  const env = e2eEnv();
  await clerkSetup({ publishableKey: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY, dotenv: false });
  process.env.CLERK_SECRET_KEY = env.CLERK_SECRET_KEY; // usada por clerk.signIn({ emailAddress })
  return prepareDatabase();
}

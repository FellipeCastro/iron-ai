import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, test, type Frame, type Page } from "@playwright/test";
import { CLERK_TEST_CODE, createAccount, deleteAccount, newAccount, subscriptionsOf, type Account } from "./accounts";

let account: Account;
test.beforeEach(async ({ page }) => {
  account = newAccount();
  await setupClerkTestingToken({ page });
});
test.afterEach(() => deleteAccount(account));

/** Os campos do cartão e o botão de pagar ficam num iframe do Stripe, sem nome fixo: procura o que tem o número do cartão. */
async function cardForm(page: Page): Promise<Frame> {
  let form: Frame | undefined;
  await expect(async () => {
    for (const frame of page.frames()) if (await frame.getByRole("textbox", { name: "Número do cartão" }).count()) form = frame;
    expect(form).toBeDefined();
  }).toPass({ timeout: 30_000 });
  return form!;
}

test("quando a pessoa se cadastra e paga com o cartão de teste, então entra no painel com 1 assinatura", async ({ page }) => {
  await page.goto("/sign-up");
  await page.locator("input[name=emailAddress]").fill(account.email);
  await page.locator("input[name=password]").fill(account.password);
  await page.locator(".cl-formButtonPrimary").click();
  await page.locator("input[autocomplete=one-time-code]").first().pressSequentially(CLERK_TEST_CODE, { delay: 50 });

  await page.waitForURL("**/assinar**");
  // Sem pagar, o painel devolve para a escolha do plano.
  await page.goto("/dashboard");
  await page.waitForURL("**/assinar**");

  await page.getByRole("radio", { name: "Mensal" }).click();
  // Conta nova: o plano começa com o teste grátis.
  await page.getByRole("button", { name: "Começar teste grátis" }).click();

  await page.waitForURL("https://checkout.stripe.com/**");
  const card = await cardForm(page);
  await card.getByRole("textbox", { name: "Número do cartão" }).fill("4242424242424242");
  await card.getByRole("textbox", { name: "Validade (MM/AA)" }).fill("12 / 34");
  await card.getByRole("textbox", { name: "Código de segurança" }).fill("123");
  await card.getByRole("textbox", { name: "Nome no cartão" }).fill("Teste E2E");
  // Com teste grátis, o botão do Stripe troca "Assinar" por "Iniciar teste" (o rótulo exato é do Stripe).
  await card.getByRole("button", { name: /^(Assinar|Iniciar (o )?(teste|período de teste|avaliação))$/ }).click();

  await page.waitForURL("**/dashboard", { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  expect((await subscriptionsOf(account.email)).map((s) => s.status)).toEqual(["trialing"]);
});

test("quando a conta existe mas não pagou, então toda página do app leva à escolha do plano", async ({ page }) => {
  await createAccount(account);
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: account.email });

  for (const path of ["/dashboard", "/routine", "/history", "/exercises"]) {
    await page.goto(path);
    await page.waitForURL("**/assinar**");
    await expect(page.getByRole("heading", { name: "Escolha seu plano" })).toBeVisible();
  }
});

test("quando não há login, então o painel leva à tela de entrada", async ({ page }) => {
  await page.goto("/dashboard");
  await page.waitForURL("**/sign-in**");
});

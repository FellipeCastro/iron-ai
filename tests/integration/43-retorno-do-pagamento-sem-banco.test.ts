import { neonConfig } from "@neondatabase/serverless";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/(app)/settings/page";
import { GET } from "@/app/assinar/sucesso/route";
import { db, subscriptions } from "@/db";
import { createUser } from "./helpers/factories";
import { putSubscription, sentryMock, signIn, stripeMock } from "./helpers/mocks";
import { request } from "./helpers/requests";

// O banco cai quando o cliente volta do Stripe. Só a resposta 402 do Neon é simulada; a rota, a página e o driver são os reais.

// Fora do Next não há roteador montado.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const originalFetch = neonConfig.fetchFunction;
const bringDatabaseBack = () => void (neonConfig.fetchFunction = originalFetch);
afterEach(bringDatabaseBack);

/** Recusa as consultas de número `from` até `to` (a partir de 0). */
function takeDatabaseDown(from = 0, to = Infinity) {
  let n = 0;
  neonConfig.fetchFunction = async (...args: Parameters<typeof fetch>) => {
    const query = n++;
    if (query < from || query > to) return (originalFetch ?? fetch)(...args);
    return new Response(JSON.stringify({ message: "Your account or project has exceeded the compute time quota." }), { status: 402 });
  };
}

const RETURN_URL = "/assinar/sucesso?session_id=cs_test_1";
const UNVERIFIED = "/settings?checkout=unverified&session_id=cs_test_1";
const ACTIVATING = "Estamos ativando seu acesso";
const RETRY = `href="${RETURN_URL}"`;

async function visit(path: string) {
  const res = await GET(request(path));
  const url = new URL(res!.headers.get("location")!);
  return url.pathname + url.search;
}

const settingsHtml = async (searchParams: Record<string, string | string[]>) =>
  renderToStaticMarkup(createElement("div", null, await SettingsPage({ searchParams: Promise.resolve(searchParams) } as never)));

async function payingUser() {
  const user = await createUser({ stripeCustomerId: "cus_me" });
  signIn(user.clerkId);
  putSubscription({ id: "sub_me", customer: "cus_me", status: "active" });
  stripeMock.checkout.sessions.retrieve.mockResolvedValue({ id: "cs_test_1", customer: "cus_me", subscription: "sub_me" } as never);
  return user;
}

describe("retorno do pagamento com o banco fora do ar", () => {
  afterEach(() => void stripeMock.checkout.sessions.retrieve.mockReset());

  it("quando o banco está fora, então Configurações recebe a compra como não verificada", async () => {
    await payingUser();
    takeDatabaseDown();
    expect(await visit(RETURN_URL)).toBe(UNVERIFIED);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });

  it("quando o banco cai só durante a sincronização, então a compra também fica como não verificada", async () => {
    await payingUser();
    // A leitura do usuário passa; a consulta seguinte, já da sincronização, falha; depois o banco volta.
    takeDatabaseDown(1, 1);
    expect(await visit(RETURN_URL)).toBe(UNVERIFIED);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });

  it("quando o banco volta, então a página oferece verificar a compra, e repetir a verificação libera o acesso uma vez só", async () => {
    const user = await payingUser();
    takeDatabaseDown();
    await visit(RETURN_URL);
    bringDatabaseBack();

    const html = await settingsHtml({ checkout: "unverified", session_id: "cs_test_1" });
    expect(html).toContain(RETRY);
    expect(html).not.toContain(ACTIVATING);

    expect(await Promise.all([visit(RETURN_URL), visit(RETURN_URL)])).toEqual(["/dashboard", "/dashboard"]);
    expect(await visit(RETURN_URL)).toBe("/dashboard");
    expect(await db.select().from(subscriptions)).toMatchObject([{ userId: user.id, stripeSubscriptionId: "sub_me", status: "active" }]);
  });

  it("quando a ativação está mesmo pendente, então a página mantém o aviso de ativação, sem o botão de verificar", async () => {
    await payingUser();
    const html = await settingsHtml({ checkout: "success" });
    expect(html).toContain(ACTIVATING);
    expect(html).not.toContain("/assinar/sucesso");
  });

  it.each([["sub_123"], ["cs_1&next=//evil.test"], [["cs_1", "cs_2"]], [""]])("quando o session_id da página é inválido (%j), então não há link de verificação", async (session_id) => {
    await payingUser();
    const html = await settingsHtml({ checkout: "unverified", session_id });
    expect(html).not.toContain("/assinar/sucesso");
    expect(html).not.toContain(ACTIVATING);
  });
});

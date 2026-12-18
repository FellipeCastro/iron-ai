import type { ErrorEvent } from "@sentry/nextjs";
import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrub } from "@/lib/sentry";

const scrubbed = (event: Partial<ErrorEvent>) => scrub({ type: undefined, ...event });

describe("scrub: nada pessoal sai do app, mas os ids dos alertas chegam", () => {
  it("mantém os campos de alerta da lista (ids, códigos, valores)", () => {
    const extra = {
      event_id: "evt_1",
      customer_id: "cus_1",
      charge_id: "ch_1",
      dispute_id: "dp_1",
      warning_id: "issfr_1",
      fraud_type: "card_never_received",
      reason: "fraudulent",
      amount: 1000,
      refunded_amount: 0,
      cancelled: 2,
      actionable: false,
      kept_subscription_id: "sub_1",
      cancelled_subscription_ids: ["sub_2", "sub_3"],
    };
    expect(scrubbed({ extra: { ...extra } }).extra).toEqual(extra);
  });

  it("apaga campos fora da lista", () => {
    expect(scrubbed({ extra: { event_id: "evt_1", text: "supino", chat_id: 123, email: "a@b.com" } }).extra).toEqual({ event_id: "evt_1" });
  });

  it("apaga valores que não parecem id ou código, mesmo em campo da lista", () => {
    const extra = {
      event_id: "evt_1",
      customer_id: "ana@exemplo.com",
      reason: "texto livre da pessoa",
      charge_id: { id: "ch_1", name: "Ana" },
      dispute_id: null,
      cancelled_subscription_ids: ["sub_1", "ana@exemplo.com"],
    };
    expect(scrubbed({ extra }).extra).toEqual({ event_id: "evt_1" });
  });

  it("remove `extra` quando nada nele é permitido", () => {
    expect(scrubbed({ extra: { text: "supino" } })).not.toHaveProperty("extra");
    expect(scrubbed({})).not.toHaveProperty("extra");
  });

  it("tira os parâmetros da consulta da mensagem de um erro do banco, mantendo o SQL", () => {
    const error = new DrizzleQueryError('insert into "messages" ("text") values ($1)', ["supino 80kg\ndor no ombro"], new Error("connection lost"));
    const event = scrubbed({
      message: error.message,
      exception: { values: [{ type: "Error", value: "connection lost" }, { type: "Error", value: error.message }] },
    });
    expect(event.exception?.values?.map((e) => e.value)).toEqual(["connection lost", 'Failed query: insert into "messages" ("text") values ($1)']);
    expect(JSON.stringify(event)).not.toMatch(/supino|ombro/);
  });

  it("continua apagando usuário e dados da requisição", () => {
    const event = scrubbed({
      user: { email: "a@b.com" },
      request: { url: "/painel", data: "corpo", cookies: { a: "b" }, headers: { a: "b" }, query_string: "q=1" },
    });
    expect(event).not.toHaveProperty("user");
    expect(event.request).toEqual({ url: "/painel" });
  });
});

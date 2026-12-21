import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdLock } from "./integration/lock";

describe("holdLock: renovação pendente", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Banco falso em que a renovação só responde quando o teste manda, e responde "a trava não é mais sua". */
  function pendingRenewal() {
    let answer = () => {};
    const query = vi.fn((text: string) => (text.startsWith("update") ? new Promise((resolve) => (answer = () => resolve([]))) : Promise.resolve([])));
    const onLost = vi.fn();
    const release = holdLock({ query } as never, { owner: "o", schema: "s" }, onLost);
    vi.advanceTimersByTime(10_000);
    return { release, onLost, answer: async () => (answer(), await vi.advanceTimersByTimeAsync(0)) };
  }

  it("quando a resposta chega depois de liberar a trava, então não avisa perda", async () => {
    const { release, onLost, answer } = pendingRenewal();
    const released = release();
    await answer();
    await released;
    expect(onLost).not.toHaveBeenCalled();
  });

  it("quando a trava foi perdida com a suíte rodando, então avisa", async () => {
    const { onLost, answer } = pendingRenewal();
    await answer();
    expect(onLost).toHaveBeenCalledTimes(1);
  });
});

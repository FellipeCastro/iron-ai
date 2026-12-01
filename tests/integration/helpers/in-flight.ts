// Um teste que estoura o timeout não cancela o handleUpdate em andamento. Sem esperar por ele, o trabalho atrasado
// chegaria ao Telegram simulado ou ao banco depois do resetMocks()/truncateAll() do próximo teste, e a resposta
// apareceria lá. O `beforeEach` global (setup.ts) drena tudo antes de limpar o estado.

const inFlight = new Set<Promise<unknown>>();

/** Registra um trabalho que pode sobreviver ao teste que o disparou. Devolve a mesma promise. */
export function track<T>(promise: Promise<T>): Promise<T> {
  inFlight.add(promise);
  promise.finally(() => inFlight.delete(promise)).catch(() => {});
  return promise;
}

/** Espera todo trabalho registrado terminar (com sucesso ou erro). */
export async function drainInFlight() {
  while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
}

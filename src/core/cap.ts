// Database reservations are the authority; this interface keeps payment code from bypassing them.
export interface CapStore {
  reserve(runId: string, amount: bigint): Promise<string | null>;
  settle(reservationId: string, actual: bigint): Promise<void>;
  release(reservationId: string): Promise<void>;
}
export function capGuard(store: CapStore) {
  return {
    reserve: (runId: string, amount: bigint) => {
      if (amount <= 0n) throw new Error("Reservation must be positive");
      return store.reserve(runId, amount);
    },
    settle: (id: string, actual: bigint) => {
      if (actual < 0n) throw new Error("Settlement cannot be negative");
      return store.settle(id, actual);
    },
    release: (id: string) => store.release(id),
  };
}

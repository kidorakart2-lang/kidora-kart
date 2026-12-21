import mongoose, { type ClientSession } from "mongoose";

const STANDALONE_ERROR = /Transaction numbers are only allowed on a replica set member or mongos/i;

export class TransactionUnavailableError extends Error {
  constructor() {
    super("Checkout promotions require a MongoDB replica set or mongos for safe use limits.");
    this.name = "TransactionUnavailableError";
  }
}

/** Limited offers and order creation must commit atomically. */
export async function withRequiredTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  try {
    return await mongoose.connection.transaction(work);
  } catch (error) {
    if (error instanceof Error && STANDALONE_ERROR.test(error.message)) {
      throw new TransactionUnavailableError();
    }
    throw error;
  }
}

/**
 * Best-effort transaction for administrative writes that tolerate a standalone
 * local MongoDB. Never use this for checkout, use limits, or other operations
 * that require atomicity: the standalone fallback runs without a session.
 */
export async function withOptionalTransaction<T>(work: (session?: ClientSession) => Promise<T>): Promise<T> {
  try {
    return await mongoose.connection.transaction((session) => work(session));
  } catch (error) {
    if (error instanceof Error && STANDALONE_ERROR.test(error.message)) {
      return work(undefined);
    }
    throw error;
  }
}

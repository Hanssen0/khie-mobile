import { ClientCacheMemory, Transaction, type Client } from "@ckb-ccc/core";

// Keep locally sent transactions and their cell-selection marks independent
// of RPC query results. A dApp session change does not invalidate a send.
export class KhieClientCache extends ClientCacheMemory {
  private readonly sent = new ClientCacheMemory();

  clearQueries(): Promise<void> {
    return super.clear();
  }

  override async clear(): Promise<void> {
    await Promise.all([this.clearQueries(), this.sent.clear()]);
  }

  override async markTransactions(
    ...args: Parameters<ClientCacheMemory["markTransactions"]>
  ): Promise<void> {
    const transactions = args.flat().map(Transaction.from);
    await this.sent.markTransactions(transactions);
    await super.recordTransactionResponses(
      transactions.map((transaction) => ({ transaction, status: "sent" })),
    );
  }

  override markUsableNoCache(
    ...args: Parameters<ClientCacheMemory["markUsableNoCache"]>
  ) {
    return this.sent.markUsableNoCache(...args);
  }

  override markUnusable(...args: Parameters<ClientCacheMemory["markUnusable"]>) {
    return this.sent.markUnusable(...args);
  }

  override findCells(...args: Parameters<ClientCacheMemory["findCells"]>) {
    return this.sent.findCells(...args);
  }

  override isUnusable(...args: Parameters<ClientCacheMemory["isUnusable"]>) {
    return this.sent.isUnusable(...args);
  }

  override async getCell(...args: Parameters<ClientCacheMemory["getCell"]>) {
    return (await this.sent.getCell(...args)) ?? super.getCell(...args);
  }

  override async recordTransactionResponses(
    ...args: Parameters<ClientCacheMemory["recordTransactionResponses"]>
  ): Promise<void> {
    await super.recordTransactionResponses(...args);
    // Keep the latest known status for locally sent transactions, but do not
    // let unrelated query responses enter the send cache.
    for (const response of args.flat()) {
      if (await this.sent.getTransactionResponse(Transaction.from(response.transaction).hash())) {
        await this.sent.recordTransactionResponses(response);
      }
    }
  }

  override async getTransactionResponse(
    ...args: Parameters<ClientCacheMemory["getTransactionResponse"]>
  ) {
    return (
      (await super.getTransactionResponse(...args)) ??
      this.sent.getTransactionResponse(...args)
    );
  }
}

export async function clearKhieClientQueries({ cache }: Client): Promise<void> {
  if (!(cache instanceof KhieClientCache)) {
    throw new Error("Expected a Khie client cache");
  }
  await cache.clearQueries();
}

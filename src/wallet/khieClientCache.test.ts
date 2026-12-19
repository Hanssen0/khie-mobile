import { Cell, ClientTransactionResponse, Script, Transaction } from "@ckb-ccc/core";
import { describe, expect, it, vi } from "vitest";

import { clearKhieClientQueries } from "./khieClientCache";
import { clientForNetwork } from "./network";

describe("Khie client cache", () => {
  it("refreshes lookups without selecting stale inputs or losing pending change", async () => {
    const client = clientForNetwork("testnet", "https://127.0.0.1:1");
    const lock = Script.from({ codeHash: "0x" + "11".repeat(32), hashType: "type", args: "0x" });
    const original = Transaction.from({
      outputs: [{ capacity: 120_00000000n, lock }],
      outputsData: ["0x"],
    });
    const input = Cell.from({
      cellOutput: original.outputs[0]!,
      outputData: "0x",
      outPoint: { txHash: original.hash(), index: 0 },
    });
    const spent = Transaction.from({
      inputs: [{ previousOutput: input.outPoint, since: 0n }],
      outputs: [{ capacity: 119_99990000n, lock }],
      outputsData: ["0x"],
    });
    const pendingOutput = { txHash: spent.hash(), index: 0 };
    const broadcast = vi.spyOn(client, "sendTransactionNoCache").mockResolvedValue(spent.hash());
    const readTransaction = vi.spyOn(client, "getTransactionNoCache").mockResolvedValue(undefined);
    const indexer = vi.spyOn(client, "findCellsPagedNoCache").mockResolvedValue({
      cells: [input],
      lastCursor: "0x",
    });

    await client.cache.recordCells(input);
    await client.cache.recordTransactionResponses({ transaction: original, status: "committed" });
    await expect(client.sendTransaction(spent)).resolves.toBe(spent.hash());
    expect(broadcast).toHaveBeenCalledOnce();

    // One RPC server has seen the transaction; a subsequent server has not.
    readTransaction.mockResolvedValueOnce(
      ClientTransactionResponse.from({ transaction: spent, status: "pending" }),
    );
    expect((await client.getTransaction(spent.hash()))?.status).toBe("pending");

    await clearKhieClientQueries(client);

    expect(await client.cache.getCell(input.outPoint)).toBeUndefined();
    expect(await client.getTransaction(original.hash())).toBeUndefined();
    expect((await client.getTransaction(spent.hash()))?.status).toBe("pending");
    expect((await client.getCell(pendingOutput))?.outPoint.eq(pendingOutput)).toBe(true);
    const cells: Cell[] = [];
    for await (const cell of client.findCellsByLock(lock)) cells.push(cell);
    expect(indexer).toHaveBeenCalledOnce();
    expect(cells.map((cell) => cell.outPoint.txHash)).toEqual([spent.hash()]);

    // A full caller-requested reset still clears both stores.
    await client.cache.clear();
    expect(await client.cache.isUnusable(input.outPoint)).toBe(false);
    expect(await client.cache.getCell(pendingOutput)).toBeUndefined();
    expect(await client.cache.getTransactionResponse(spent.hash())).toBeUndefined();
  });
});

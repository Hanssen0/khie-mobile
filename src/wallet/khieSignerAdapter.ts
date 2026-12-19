import {
  Signer,
  type Address,
  type BytesLike,
  type SignerSignType,
  type SignerType,
  type Transaction,
  type TransactionLike,
} from "@ckb-ccc/core";

import { clearKhieClientQueries } from "./khieClientCache";
import { SPHINCS_ALGORITHM, type SigningBackend } from "./types";

export class KhieSignerAdapter extends Signer {
  private readonly reader: Signer;

  constructor(
    client: Signer["client"],
    private readonly backend: SigningBackend,
  ) {
    super(client);
    this.reader = backend.getReadOnlySigner(client);
  }

  static async forConnection(
    client: Signer["client"],
    backend: SigningBackend,
  ): Promise<KhieSignerAdapter> {
    await clearKhieClientQueries(client);
    return new KhieSignerAdapter(client, backend);
  }

  override get type(): SignerType {
    return this.reader.type;
  }

  override get signType(): SignerSignType {
    return this.reader.signType;
  }

  override connect(): Promise<void> {
    return Promise.resolve();
  }

  override isConnected(): Promise<boolean> {
    return Promise.resolve(true);
  }

  override getInternalAddress(): Promise<string> {
    return this.reader.getInternalAddress();
  }

  override getIdentity(): Promise<string> {
    return this.reader.getIdentity();
  }

  override getAddressObjs(): Promise<Address[]> {
    return this.reader.getAddressObjs();
  }

  override getRecommendedAddressObj(preference?: unknown): Promise<Address> {
    return this.reader.getRecommendedAddressObj(preference);
  }

  override prepareTransaction(tx: TransactionLike): Promise<Transaction> {
    return this.reader.prepareTransaction(tx);
  }

  override signMessageRaw(message: string | BytesLike): Promise<string> {
    return this.backend.withSigner(this.client, "message", (signer) =>
      signer.signMessageRaw(message),
    );
  }

  override async sendTransaction(tx: TransactionLike) {
    if (this.backend.account.algorithm !== SPHINCS_ALGORITHM) {
      return super.sendTransaction(tx);
    }
    // CKB's standard output policy can reject SPHINCS+ change. Do not change
    // the default for other accounts. This continues to apply CCC's fee check
    // and CKB consensus validation on the selected network.
    return this.client.sendTransaction(await this.signTransaction(tx), "passthrough");
  }

  override signOnlyTransaction(tx: TransactionLike): Promise<Transaction> {
    return this.backend.withSigner(this.client, "transaction", (signer) =>
      signer.signOnlyTransaction(tx),
    );
  }
}

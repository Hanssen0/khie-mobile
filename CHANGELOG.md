# khie-wallet

## 0.9.3

### Patch Changes

- 589ae89: Update Android wallet dependencies, including Expo, peer-to-peer connectivity, and cryptography libraries.

## 0.9.2

### Patch Changes

- bb4f380: Clear Khie's cached cell and transaction data when connecting to or disconnecting from an app. This also clears local tracking of pending transfers and unconfirmed change; transactions already submitted to the network are not canceled.
- 237fd09: Keep Android responsive during post-quantum wallet creation, restoration, and transaction signing. Existing wallets and addresses are unchanged.
- 77fe3ec: Use stable CCC packages for CKB transactions and post-quantum wallet support.

## 0.9.1

### Patch Changes

- 8a8478e: Fix signed Android releases so they start when a Changesets version pull request is merged into `dev`.

## 0.9.0

### Minor Changes

- 3f834a2: Add the option to create or restore a post-quantum SPHINCS+ wallet on CKB mainnet and testnet. Standard CKB wallets remain the default.

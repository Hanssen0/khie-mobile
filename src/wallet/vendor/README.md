# Temporary CCC adapter snapshot

`ccc-sphincs-lock.ts` is sourced byte for byte from [CCC PR #667](https://github.com/ckb-devrel/ccc/pull/667), exact commit `e596b109e2175dcd0490188be0ab39df60cc3f58`, path `packages/sphincs-lock/src/index.ts`. The package declares MIT and the source is attributed to the CKB DevRel CCC project. Its SHA-256 is `552f7ef0f00915876d75fa34c6e9c178cf661329e783aedf309b54aa2747e5cd`.

With the upstream commit fetched, verify parity from the Khie repository root:

```sh
git -C /path/to/ccc show e596b109e2175dcd0490188be0ab39df60cc3f58:packages/sphincs-lock/src/index.ts |
  cmp - src/wallet/vendor/ccc-sphincs-lock.ts
```

This draft includes source only so that it installs and builds without an unpublished npm dependency. Before merging, remove the snapshot, pin the released package and repeat the integration tests.

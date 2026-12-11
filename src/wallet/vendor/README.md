# Temporary CCC adapter snapshot

`ccc-sphincs-lock.ts` is sourced from [CCC PR #667](https://github.com/ckb-devrel/ccc/pull/667), exact commit `31369978967a04eaac5c0d5cbc5f8850ae5d0918`, path `packages/sphincs-lock/src/index.ts`. The package declares MIT and the source is attributed to the CKB DevRel CCC project. The upstream file's SHA-256 is `73fdbc32cdb3f874508f8f744d406f52bb0b8650777fb23dee3ec91734310dc8`.

The only local adjustment is two TypeScript `override` modifiers required by Khie's compiler configuration. With the upstream commit fetched, verify parity from the Khie repository root:

```sh
git -C /path/to/ccc show 31369978967a04eaac5c0d5cbc5f8850ae5d0918:packages/sphincs-lock/src/index.ts |
  diff -u - <(sed -e 's/override async prepareTransaction/async prepareTransaction/' -e 's/override async signOnlyTransaction/async signOnlyTransaction/' src/wallet/vendor/ccc-sphincs-lock.ts)
```

This draft includes source only so that it installs and builds without an unpublished npm dependency. Before merging, remove the snapshot, pin the released package and repeat the integration tests.

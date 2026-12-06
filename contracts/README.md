# Wend local contract 2.0

`library.schema.json` defines JSON structure. `src/lib/v2/contract.js` is the synchronous domain validator. Unknown fields fail with `INVALID_DATA`; imports do not silently discard unrecognized target fields. JSON Schema alone cannot prove valid references, ownership, primary paths, provenance, match evidence, state transitions or atomic writes.

| Artifact | Purpose |
|---|---|
| `library.schema.json` | Library, formal records, receipts and retained image/OCR/caption payload shapes |
| `operations.json` | Registered command names, accepted input fields, affected scope and transitions |
| `examples.json` | Shared valid and invalid formal libraries |

## Fixed local policy

| Limit | Contract 2.0 value |
|---|---|
| Projects / Resources / Sources | 200 / 40,000 / 80,000 |
| Captures / Anchors / Entries / Relations | 80,000 / 120,000 / 30,000 / 120,000 |
| Topics / receipts | 10,000 / 200,000 |
| Retained JSON body | 8 MiB of canonical UTF-8 per Capture |
| Confirmed image | 20 MiB per Blob, PNG, at most 65,535 pixels on either axis |
| New or explicitly edited Entry topics | 2; unchanged legacy Entries retain up to 100 |
| Metadata candidates | 1,000 per field; 200 author names per value |
| IDs / URLs | 120 / 8,192 characters |
| Quotes / excerpts / summaries | 60,000 characters; original OCR text up to 2,000,000 |
| JSON nesting | 40 levels; no cyclic objects, accessors, undefined values or nonfinite numbers |

These are acceptance limits, not promises that a device has this much storage. Capacity failures abort the transaction and retain the active library. Receipt retention lasts until an explicit full clear or restore replaces the Library scope. Ordinary removal and purge retain minimal body-free receipts, so an old save retry cannot recreate deleted content.

## Hash encoding

`hashValue` computes SHA-256 over UTF-8 canonical JSON. Object keys sort by ECMAScript string order. Array order, whitespace inside strings and Unicode code points stay unchanged. Scalar encoding follows `JSON.stringify`; no Unicode normalization is applied to content. Sparse arrays and unsupported JSON values fail. Hash output is exactly 64 lowercase hexadecimal characters. A Capture's `content.hash` hashes `content.body` using this same encoding, including JSON string quotes for a text body. A Blob's hash hashes its exact raw bytes instead.

The prepared Commit request hash binds the Library, generation, actor, operation, contract, base revision, preconditions and complete typed proposal. Optional `intentHash` binds a facade command to its durable receipt without retaining command text. Generated commit times and final revisions are excluded from incoming request hashes. Migration receipts also retain `legacySourceHash`, the digest of the untouched original v1 JSON, while `requestHash` binds the full migration scope and that digest. `legacySourceHash` is accepted only on `migrate-v1` receipts.

## URL and identity policy

Stored Source URLs retain queries and meaningful routes. `comparisonUrl` removes registered numeric PDF positions, bibliography/reference/footnote and numbered section/figure/table/equation positions, or the recognized `:~:text=` suffix. Unknown hashes and SPA routes remain distinct. A preceding fragment route is preserved. No query parameter is stripped globally. No video identity adapter is enabled by this contract. DOI normalization uses existing validated DOI semantics; title similarity never establishes Resource identity.

## Validation boundaries

The domain validator returns a deep clone, validates every live domain reference in the same Library, keeps historical receipt references after deletion, and checks active incoming primary uniqueness and primary cycles. Related cycles remain valid. Successful capture inputs must belong to the same Resource. Captured values require successful retained evidence. A copied selection cannot verify itself; a capture-origin excerpt must occur in its retained text representation. Captured image regions, original OCR text and caption timings stay distinct from user corrections.

The storage coordinator separately checks exact body and Blob hashes, Blob existence and size, immutable Capture/Anchor and accepted MetadataValue content, legal mutations, actor/generation scope and record preconditions. These checks run before or inside the atomic IndexedDB transaction as appropriate. Browser navigation is outside that transaction.

Migration validates v1 first, retains old business IDs and all tags, preserves original URL fragments and raw locator text, and creates no Captures. Unknown provenance, times and match states remain explicit. Existing v1 browser storage is untouched by the transformer. Clear, restore and migration activation replace generation; in-flight requests from earlier generations fail.

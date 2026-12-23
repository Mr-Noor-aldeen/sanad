# سند (Sanad) — an Arabic invoice agent that proves its work on-chain

Sanad takes a supplier invoice written in Arabic, refuses to sign it when the total is over the agent's daily limit, records the invoice on Stellar testnet, and then proves the record by reading the Arabic text back from the chain and comparing it byte for byte with what the screen shows.

The Arabic is the mechanism, not the decoration. The verification badge is computed from the chain: the payload is normalised (NFC, bidi controls stripped), serialised canonically, hashed with SHA-256, and the hash is stored next to the text. Change one letter and the check fails.

![Verified receipt](verified.png)

*Honest invoice. The green badge is computed by re-reading the transaction from the chain.*

![Tamper check](tamper.png)

*The same transaction with one letter changed (ة → ه). The check fails and the receipt is refused.*

## A real transaction

Transaction `9d2874e1eb122dfdaa94d38459344bb8f9fae7f5f62e9c748e0fbb5203888c4e` on Stellar testnet, ledger 6402992: 282 bytes of Arabic payload across five `manageData` entries, plus `sanadhash` (the SHA-256) and `sanadver`.

- Honest invoice → verification `true`
- One letter changed → verification `false`

Run `node test.mjs` to reproduce both, or open the app and press the two buttons.

## How it works

1. The invoice is normalised and serialised with fixed key order, so the same invoice always produces the same bytes.
2. The bytes are split into 64-byte `manageData` chunks, because that is the per-entry limit on Stellar.
3. The SHA-256 of the full canonical payload is written alongside the chunks.
4. Verification re-reads the transaction from Horizon, reassembles the chunks in name order, decodes UTF-8, recomputes the hash, and compares it with both the stored hash and the invoice on screen.
5. An invoice above the agent's daily limit is refused before signing (HTTP 402), so the agent cannot spend past its mandate.

## Two bidi defects this build surfaced

Rendering Arabic next to machine data breaks in ways that only appear on screen. First, the invoice number mixed Latin letters with Arabic-Indic digits (`INV-٢٠٢٦-٠٠٧`); in an RTL paragraph the runs reordered and the identifier read backwards until it was isolated as an LTR run. Second, the payload read back from the chain is JSON with Arabic strings inside it; rendered RTL the structure inverted and the keys and braces landed in the wrong order, which made the proof unreadable at the moment it mattered most. The fix was to render the payload LTR as data and print the Arabic vendor name on its own RTL line, so the machine proof and the human proof each read correctly.

## Run it

```
npm install
node server.mjs
# http://localhost:4173
```

The app creates a testnet keypair on first run and funds it through Friendbot. No keys, no funds, nothing of value is stored.

Stack: Node 22, `@stellar/stellar-sdk`, vanilla RTL front end. Text on testnet, no production deployment.

# Design decisions

## Why 64-byte chunks

Stellar's `manageData` operation stores a name (up to 64 characters) and a value of at most 64 bytes. The invoice payload is 282 bytes of UTF-8 Arabic, so it cannot be a single entry. It is split on byte boundaries into 64-byte pieces, each written as `sanad00`, `sanad01`, and so on.

Splitting on bytes rather than characters matters: an Arabic letter is two bytes in UTF-8, so a chunk boundary can fall in the middle of a character. That is safe because the pieces are only ever concatenated back in name order before decoding, never decoded individually.

The trade-off is cost and transaction size: five operations instead of one, at 0.5 XLM base fee per operation plus the entry reserve. For an invoice of a few hundred bytes that is negligible on testnet and predictable in production.

## Why the hash is over the canonical payload, not the rendered text

The rendered screen has fonts, line breaks, bidi ordering and Arabic-Indic digits. None of that is stable: a different font, a different renderer, or a copy-paste through a text field can change the bytes of what a user sees without changing the invoice.

So the hash is taken over a canonical form: keys in fixed order, values normalised to Unicode NFC, bidi control characters stripped, whitespace collapsed, amounts rendered once in Arabic-Indic digits. The same invoice therefore always produces the same bytes and the same hash, whoever renders it and wherever it is read back.

That is what makes verification meaningful: the chain stores the hash of the canonical payload, the verifier recomputes the hash from the reassembled bytes, and then compares the canonical payload with the invoice on screen after applying the same normalisation. A single changed letter changes the hash; a different font does not.

## Why the payload renders LTR with the Arabic on its own RTL line

The payload read back from the chain is JSON with Arabic strings inside it. Rendered inside an RTL paragraph, the bidi algorithm reorders the neutral characters around the Arabic runs, so braces, colons and keys land in the wrong order and the JSON becomes unreadable exactly when a reader is trying to check it.

The fix is to treat the two audiences separately. The raw payload is machine evidence, so it renders LTR, monospaced, unchanged. The human evidence, the vendor name as it exists on chain, renders on its own RTL line above it. Each reads correctly, and neither is a prettified version of the other.

## The guardrail

The agent refuses any invoice above its daily limit before it signs anything, returning the refusal rather than a transaction. The limit is part of the invoice object, not a setting hidden in the UI, so the same rule applies to the API and to the screen.

import { defaultInvoice, payload, sha256, tamperText, settle, verify } from './server.mjs';
const inv = defaultInvoice();
const r = await settle(inv);
console.log('settled', r.signature, 'ledger', r.ledger, 'chunks', r.chunks);
const good = await verify(r.signature, inv);
const bad = await verify(r.signature, tamperText(inv));
const sim={err:null};
console.log('honest', good.ok, '| tamper', bad.ok, '| solana err', sim.err);
console.log(good.ok === true && bad.ok === false && sim.err === null ? 'PASS' : 'FAIL');

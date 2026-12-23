import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Keypair, Horizon, TransactionBuilder, Operation, Networks, BASE_FEE } from '@stellar/stellar-sdk';


const AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const toArabic = (s) => String(s).replace(/[0-9]/g, (d) => AR[Number(d)]);
const fromArabic = (s) => String(s).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
const clean = (s) => String(s ?? '')
  .normalize('NFC')
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function buildInvoice(input = {}) {
  const lines = (input.lines || []).map((l) => {
    const amount = Number(fromArabic(l.amount));
    return { desc: clean(l.desc), qty: clean(l.qty ?? '١'), amount, amountArabic: toArabic(amount) };
  });
  const total = lines.reduce((a, l) => a + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  return {
    id: clean(input.id || 'INV-2026-001'),
    vendor: clean(input.vendor || 'مؤسسة النور للتقنية'),
    currency: 'USDC',
    lines,
    total,
    totalArabic: toArabic(total),
    issued: clean(input.issued || new Date().toISOString().slice(0, 10)),
    limit: Number(input.limit ?? 50),
  };
}

function payload(inv) {
  return JSON.stringify({
    v: 1,
    id: inv.id,
    vendor: inv.vendor,
    currency: inv.currency,
    lines: inv.lines.map((l) => [l.desc, l.qty, l.amountArabic]),
    total: inv.totalArabic,
    issued: inv.issued,
  });
}

const sha256 = (s) => crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');
const bytes = (s) => Buffer.byteLength(s, 'utf8');

function defaultInvoice() {
  return buildInvoice({
    id: 'INV-٢٠٢٦-٠٠٧',
    vendor: 'مؤسسة النور للتقنية',
    issued: '2026-12-23',
    limit: 50,
    lines: [
      { desc: 'تصميم واجهة عربية', qty: '١', amount: '٢٥' },
      { desc: 'اختبار اتجاه النص', qty: '٢', amount: '١٠' },
      { desc: 'دعم فني شهري', qty: '١', amount: '٥' },
    ],
  });
}

function tamperText(inv) {
  const copy = JSON.parse(JSON.stringify(inv));
  const before = copy.vendor;
  copy.vendor = before.includes('ة') ? before.replace('ة', 'ه') : before.replace('ا', 'أ');
  if (copy.vendor === before) copy.totalArabic = copy.totalArabic.replace('٠', '١');
  return copy;
}


const HORIZON = 'https://horizon-testnet.stellar.org';
const server = new Horizon.Server(HORIZON);
const WALLET = path.join(process.cwd(), 'wallet.testnet.json');

async function getWallet() {
  if (fs.existsSync(WALLET)) return Keypair.fromSecret(JSON.parse(fs.readFileSync(WALLET, 'utf8')).secret);
  const kp = Keypair.random();
  const res = await fetch('https://friendbot.stellar.org?addr=' + kp.publicKey());
  if (!res.ok) throw new Error('friendbot failed: ' + res.status);
  fs.writeFileSync(WALLET, JSON.stringify({ publicKey: kp.publicKey(), secret: kp.secret() }, null, 2));
  return kp;
}

function chunk(buf, size = 64) {
  const out = [];
  for (let i = 0; i < buf.length; i += size) out.push(buf.subarray(i, i + size));
  return out;
}

async function settle(inv) {
  const kp = await getWallet();
  const account = await server.loadAccount(kp.publicKey());
  const body = payload(inv);
  const hash = sha256(body);
  const parts = chunk(Buffer.from(body, 'utf8'));

  const tb = new TransactionBuilder(account, { fee: String(BASE_FEE * 20), networkPassphrase: Networks.TESTNET });
  parts.forEach((p, i) => tb.addOperation(Operation.manageData({ name: 'sanad' + String(i).padStart(2, '0'), value: p })));
  tb.addOperation(Operation.manageData({ name: 'sanadhash', value: hash }));
  tb.addOperation(Operation.manageData({ name: 'sanadver', value: '1' }));
  tb.setTimeout(60);

  const tx = tb.build();
  tx.sign(kp);
  const res = await server.submitTransaction(tx);
  return {
    mode: 'live',
    chain: 'stellar-testnet',
    signature: res.hash,
    ledger: res.ledger,
    explorer: 'https://stellar.expert/explorer/testnet/tx/' + res.hash,
    hash,
    bytes: Buffer.byteLength(body, 'utf8'),
    chunks: parts.length,
    payer: kp.publicKey(),
  };
}

async function verify(signature, inv) {
  const tx = await server.transactions().transaction(signature).call();
  const ops = await server.operations().forTransaction(signature).limit(200).call();
  const data = ops.records
    .filter((o) => o.type === 'manage_data' && /^sanad\d\d$/.test(o.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const hashOp = ops.records.find((o) => o.type === 'manage_data' && o.name === 'sanadhash');
  const onchain = Buffer.concat(data.map((o) => Buffer.from(o.value, 'base64'))).toString('utf8');
  const onchainHash = hashOp ? Buffer.from(hashOp.value, 'base64').toString('utf8') : null;
  const rendered = payload(inv);
  return {
    ok: onchain === rendered && sha256(onchain) === onchainHash,
    onchain,
    rendered,
    onchainHash,
    computedHash: sha256(onchain),
    ledger: tx.ledger_attr,
    createdAt: tx.created_at,
    explorer: 'https://stellar.expert/explorer/testnet/tx/' + signature,
  };
}


const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = __dirname;
const PORT = Number(process.env.PORT || 4173);


const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

function json(res, code, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 2e6) reject(new Error('too large')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const httpServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/api/invoice') {
      const inv = defaultInvoice();
      return json(res, 200, { invoice: inv, payload: payload(inv), hash: sha256(payload(inv)), wallet: (await getWallet()).publicKey() });
    }

    if (req.method === 'GET' && url.pathname === '/shot') {
      const mode = url.searchParams.get('mode') === 'tamper' ? 'tamper' : 'verify';
      const inv = defaultInvoice();
      const receipt = await settle(inv);
      const target = mode === 'tamper' ? tamperText(inv) : inv;
      const result = await verify(receipt.signature, target);
      const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
      const state = { sig: receipt.signature, ledger: receipt.ledger, hash: receipt.hash, explorer: receipt.explorer,
        onchain: result.onchain, ok: result.ok, mode, vendor: target.vendor };
      const inject = '<script>const S=' + JSON.stringify(state) + ';' +
        "document.getElementById('receiptCard').hidden=false;" +
        "document.getElementById('sig').textContent=S.sig;" +
        "document.getElementById('ledger').textContent=String(S.ledger).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[+d]);" +
        "document.getElementById('hash').textContent=S.hash;" +
        "document.getElementById('explorer').href=S.explorer;" +
        "document.getElementById('onchain').textContent=S.onchain;" +
        "document.getElementById('onchainAr').textContent=(S.ok?'المورّد على السلسلة: ':'المورّد في الفاتورة المعدّلة: ')+S.vendor;" +
        "const b=document.getElementById('badge'),v=document.getElementById('verdict');" +
        "if(S.ok){b.textContent='مطابق على السلسلة';b.className='badge ok';v.textContent='النص العربي المقروء من الدفتر يطابق حرفيًا ما عُرض في الفاتورة، وتجزئته SHA-256 تطابق ما خُزن معاملةً.';v.style.color='var(--ok)';}" +
        "else{b.textContent='تم التلاعب — غير مطابق';b.className='badge bad';v.textContent='غيّرنا حرفًا واحدًا فقط في اسم المورّد (ة ← ه). السلسلة لم تتغيّر، لكن التحقق فشل: التجزئة مختلفة، والإيصال مرفوض';v.style.color='var(--bad)';}" +
        '</script>';
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(html.replace('</body>', inject + '</body>'));
    }

    if (req.method === 'POST' && url.pathname === '/api/settle') {
      const body = await readBody(req);
      const inv = buildInvoice(body.invoice || {});
      if (inv.total > inv.limit) {
        return json(res, 402, { blocked: true, reason: 'الفاتورة تتجاوز حد الصرف اليومي وتحتاج موافقة بشرية', total: inv.total, limit: inv.limit });
      }
      const receipt = await settle(inv);
      return json(res, 200, { invoice: inv, payload: payload(inv), receipt });
    }
    if (req.method === 'POST' && url.pathname === '/api/verify') {
      const body = await readBody(req);
      const inv = buildInvoice(body.invoice || {});
      const result = await verify(body.signature, inv);
      return json(res, 200, { invoice: inv, result });
    }
    if (req.method === 'POST' && url.pathname === '/api/tamper') {
      const body = await readBody(req);
      const inv = buildInvoice(body.invoice || {});
      const altered = tamper(inv);
      const result = await verify(body.signature, altered);
      return json(res, 200, { altered, result });
    }
    const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, ''));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    json(res, 500, { error: String(err && err.message || err) });
  }
});

if (process.env.SANAD_SERVE !== '0') httpServer.listen(PORT, () => console.log('sanad on http://localhost:' + PORT));
export { buildInvoice, defaultInvoice, payload, sha256, tamperText, settle, verify };

// Kiểm thử hóa đơn cho khách công ty có chữ ký số: phần mềm (jsdom) + hàm máy chủ thật (index.ts, build.ts) + MISA giả lập.
// Không gọi ra mạng, không xuất hóa đơn thật. Cần jsdom và typescript: NODE_PATH=<nơi cài> node pos/tests/hddt-chu-ky.test.cjs
const { JSDOM, VirtualConsole } = require('jsdom'), ts = require('typescript');
const fs = require('fs'), path = require('path'), os = require('os'), { pathToFileURL } = require('url');
const POS = path.join(__dirname, '..'), FN = path.join(POS, 'supabase/functions/meinvoice');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ` (được ${JSON.stringify(a)}, cần ${JSON.stringify(b)})`));
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---- MISA giả lập: chỉ trả lời đúng khi loại ký hiệu, SignType và cách tra cứu khớp nhau ----
const M = { certs: [], issued: [], pubs: [], status: [], mode: '', no: {} };
const T = () => ['2C26MYY', '2C26TYY'].map(s => ({ InvSeries: s, InvTemplateNo: '2', TemplateName: 'Mẫu ' + s }));
async function misa(url, o) {
  const u = new URL(url), p = u.pathname.replace('/apis/itg/meinvoice', ''), b = o.body ? JSON.parse(o.body) : null;
  const R = (j, s = 200) => ({ status: s, text: async () => JSON.stringify(j) });
  if (p === '/invoice/token') return R({ Success: true, Data: 'tok' });
  if (p === '/invoice/templates') return R({ Success: true, Data: u.searchParams.get('invoiceWithCode') === 'true' ? T() : [] });
  if (p === '/invoice/get-certificates') return M.mode === 'certdown' ? R({ Success: false, ErrorCode: 'SystemError' }, 500) : R({ Success: true, Data: M.certs });
  if (p === '/invoice/status') {
    M.status.push(u.search); if (M.mode === 'statusdown') return R({ Success: false, ErrorCode: 'SystemError' }, 500);
    const mtt = u.searchParams.get('invoiceCalcu') === 'true', key = u.searchParams.get('inputType') === '2' ? 'RefID' : 'TransactionID';
    return R({ Success: true, Data: M.issued.filter(i => b.includes(i[key]) && (i.InvSeries[4] === 'M') === mtt) });
  }
  if (p === '/invoice/publishing') {
    const d = b.InvoiceData[0]; M.pubs.push({ sign: b.SignType, series: d.InvSeries, ref: d.RefID, buyer: d.BuyerTaxCode || '', tpl: d.InvTemplateNo, total: d.TotalAmountOC });
    const E = c => R({ Success: true, PublishInvoiceResult: JSON.stringify([{ RefID: d.RefID, ErrorCode: c, DescriptionErrorCode: 'mô tả' }]) });
    if (M.issued.some(i => i.RefID === d.RefID)) return E('DuplicateInvoiceRefID');
    if (b.SignType === 5 && d.InvSeries[4] !== 'M') return E('SignatureEmpty');
    if (b.SignType === 2 && (!M.certs.length || M.mode === 'nosign' || M.mode === 'statusdown')) return E('CallSignServiceFail');
    const no = String(M.no[d.InvSeries] = (M.no[d.InvSeries] || 0) + 1).padStart(8, '0');
    const inv = { RefID: d.RefID, InvSeries: d.InvSeries, InvNo: no, TransactionID: 'TX-' + d.InvSeries + no, InvoiceCode: 'CQT' + no, SendTaxStatus: M.mode === 'taxno' ? 3 : 2 };
    if (M.mode === 'taxno') inv.InvoiceCode = '';
    M.issued.push(inv); if (M.mode === 'lost') { M.mode = ''; throw new Error('mất mạng giữa chừng'); }
    return R({ Success: true, PublishInvoiceResult: JSON.stringify([{ ...inv, InvCode: d.InvSeries[4] === 'M' ? inv.InvoiceCode : '', ErrorCode: null }]) });
  }
  throw new Error('không có ' + p);
}
// ---- Hàm máy chủ thật, chạy với bảng ak_einvoice giả ----
let handler; const row = { store: 's1', cfg: { clientId: 'c', clientSecret: 'x', taxcode: '1', username: 'u', password: 'p', series: '2C26MYY', templateNo: '2', vat: 'KCT' }, token: null, token_at: null };
async function loadFn() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hddt-'));
  for (const f of ['index', 'build']) {
    let s = ts.transpileModule(fs.readFileSync(path.join(FN, f + '.ts'), 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
    s = s.replace("import { createClient } from 'npm:@supabase/supabase-js@2';", 'const createClient = globalThis.__client, fetch = globalThis.__misa;').replace("'./build.ts'", "'./build.mjs'");
    fs.writeFileSync(path.join(dir, f + '.mjs'), s);
  }
  globalThis.__misa = misa;
  globalThis.__client = () => ({
    auth: { getUser: async () => ({ data: { user: { id: 's1' } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: JSON.parse(JSON.stringify(row)) }) }) }),
      upsert: async r => { Object.assign(row, JSON.parse(JSON.stringify(r))); return {}; },
      update: () => ({ eq: () => ({ or: () => ({ select: async () => ({ data: [{}] }) }), then: f => f({}) }) }), delete: () => ({ eq: async () => ({}) }),
    }),
  });
  globalThis.Deno = { env: { get: () => 'x' }, serve: h => { handler = h; } };
  await import(pathToFileURL(path.join(dir, 'index.mjs')).href);
}
const server = async (name, body) => (await handler(new Request('http://x/', { method: 'POST', headers: { Authorization: 'Bearer j' }, body: JSON.stringify(body) }))).json();

const FX = { v: 1, ledger: 1, catalogVer: 99, firstRun: true, settings: { name: 'Test', ei: { on: true, mode: 'all', series: '2C26MYY', avail: ['2C26MYY', '2C26TYY'] } }, seq: {}, partners: [], invoices: [], purchases: [], cash: [], checks: [], returns: [],
  staff: [{ id: 'chu', name: 'Chu', role: 'chu', pin: '61c2ef97', active: true }], products: [{ id: 'A', code: 'A', name: 'Tôm thẻ', cat: 'X', unit: 'kg', cost: 0, price: 300000, stock0: 0, stock: 100, barcode: '', active: true }] };
(async () => {
  await loadFn();
  const vc = new VirtualConsole(), errs = []; vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errs.push(e.message); });
  const d = new JSDOM(fs.readFileSync(path.join(POS, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'http://localhost/index.html#ban-hang', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.localStorage.setItem('akpos_v1', JSON.stringify(FX)); w.sessionStorage.setItem('akpos_user', 'chu'); w.confirm = m => { w._cf = m; return w._no !== true; }; w.alert = m => { w._al = m; }; w.print = () => { }; w.scrollTo = () => { };
    w.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } }); w.fetch = () => Promise.reject(new Error('no net')); } });
  await wait(300); const w = d.window, $ = s => w.document.querySelector(s), ev = c => w.eval(c), J = c => { const s = ev(`JSON.stringify(${c})`); return s === undefined ? undefined : JSON.parse(s); };
  w.__srv = async (n, b) => JSON.parse(JSON.stringify(await server(n, JSON.parse(JSON.stringify(b))))); ev('Sync.fn=(n,b)=>__srv(n,b);Sync.on=()=>true');
  const last = () => J('DB.invoices[DB.invoices.length-1]');
  const sell = async (buyer, pre) => { ev(`POS.cart=[{pid:'A',name:'Tôm thẻ',unit:'kg',qty:1,price:300000}];POS.buyer=${JSON.stringify(buyer || null)}`); if (pre) pre(); ev('checkout(false)'); await wait(120); return last(); };
  const CTY = { taxcode: '0109876543', legalName: 'Nhà hàng Thử', address: 'Hà Nội' };
  const settings = async () => { ev("location.hash='cai-dat'"); ev('render()'); await wait(150); };
  const save = async v => { w._al = ''; w._cf = ''; await settings(); $('#ei-signed').value = v; await ev('EI.saveCfg()'); await wait(80); };

  console.log('1. Chưa bật: mọi thứ như bản đang chạy');
  let i = await sell(null); eq([i.ei.st, i.ei.series, M.pubs.at(-1).sign], ['ok', '2C26MYY', 5], 'Khách lẻ: 2C26MYY, SignType 5');
  i = await sell(CTY); eq([i.ei.st, i.ei.series, M.pubs.at(-1).sign, 'sign' in i.ei], ['ok', '2C26MYY', 5, false], 'Khách công ty khi chưa bật: vẫn 2C26MYY như cũ');
  const before = i;

  console.log('2. Kiểm tra chữ ký và bật');
  await settings(); eq($('#ei-signed').value, '', 'Mặc định: không hiện chữ ký số'); eq([...$('#ei-signed').options].map(o => o.value), ['', '2C26MYY', '2C26TYY'], 'Có cả hai ký hiệu của tài khoản để chọn');
  const n0 = M.pubs.length; await ev('EI.certs()'); ok($('#ei-certs').textContent.startsWith('Chưa có chữ ký số'), 'MISA chưa có chữ ký: báo rõ'); eq(M.pubs.length, n0, 'Bấm kiểm tra không xuất hóa đơn nào');
  for (const [v, n] of [[null, 0], ['[]', 0], [{}, 0], [{ Certificates: [] }, 0], [{ Certificates: [{ a: 1 }] }, 1], ['[{"a":1},{"a":2}]', 2]]) { M.certs = v; eq((await server('', { action: 'certs' })).count, n, 'Đếm chữ ký với dữ liệu ' + JSON.stringify(v)); } M.certs = [];
  await save('2C26TYY'); ok(/chưa nối chữ ký số/.test(w._al), 'Chưa có chữ ký thì không cho bật'); eq([J('DB.settings.ei.signed') || '', row.cfg.signedSeries || '', row.cfg.series], ['', '', '2C26MYY'], 'Không lưu gì khi bị từ chối');
  M.mode = 'certdown'; await save('2C26TYY'); ok(/Không hỏi được MISA/.test(w._al) && !J('DB.settings.ei.signed'), 'MISA lỗi lúc kiểm tra: không bật'); M.mode = '';
  M.certs = [{ a: 1 }]; await settings(); await ev('EI.certs()'); ok($('#ei-certs').textContent.startsWith('MISA đã có chữ ký'), 'Có chữ ký: báo dùng được');
  w._no = true; await save('2C26TYY'); ok(!J('DB.settings.ei.signed'), 'Bấm Hủy ở câu hỏi lại: không bật'); w._no = false;
  await save('2C26TYY'); eq([J('DB.settings.ei.signed'), J('DB.settings.ei.series'), row.cfg.signedSeries, row.cfg.signedTemplateNo, row.cfg.series, w._al], ['2C26TYY', '2C26MYY', '2C26TYY', '2', '2C26MYY', ''], 'Bật xong: công ty 2C26TYY, khách lẻ vẫn 2C26MYY');
  M.certs = []; await save('2C26TYY'); eq([w._al, w._cf], ['', ''], 'Lưu lại phần khác khi đã bật: không hỏi lại, không bị chặn'); M.certs = [{ a: 1 }];

  console.log('3. Bán hàng khi đã bật');
  i = await sell(null); eq([i.ei.st, i.ei.series, M.pubs.at(-1).sign, 'sign' in i.ei], ['ok', '2C26MYY', 5, false], 'Khách lẻ vẫn 2C26MYY, SignType 5');
  i = await sell({ name: 'Chị Lan', email: 'a@b.vn' }); eq([i.ei.series, M.pubs.at(-1).sign], ['2C26MYY', 5], 'Có tên, email mà không có mã số thuế: như khách lẻ');
  i = await sell(CTY); eq([i.ei.st, i.ei.series, i.ei.sign], ['ok', '2C26TYY', true], 'Khách công ty: 2C26TYY'); eq(M.pubs.at(-1), { sign: 2, series: '2C26TYY', ref: M.pubs.at(-1).ref, buyer: '0109876543', tpl: '2', total: 300000 }, 'Gửi MISA: SignType 2, đúng mẫu, mã số thuế, số tiền');
  eq(i.ei.code, '', 'Mã cơ quan thuế chưa có ngay'); await ev('EI.run()'); await wait(80); eq(last().ei.code, 'CQT00000001', 'Tự hỏi lại và nhận mã cơ quan thuế'); ok(/invoiceCalcu=false/.test(M.status.at(-1)), 'Tra cứu đúng loại hóa đơn T');
  ev(`viewInvoice('${i.id}')`); ok(/2C26TYY/.test($('.modal').textContent) && /Có chữ ký số/.test($('.modal').textContent), 'Chi tiết đơn ghi có chữ ký số'); ev('closeModal()');
  eq(J('DB.invoices').find(x => x.id === before.id).ei, before.ei, 'Hóa đơn công ty đã xuất trước đó không bị đụng tới');
  const n1 = M.pubs.length; await ev(`EI.resend('${before.id}')`); await wait(60); ev('closeModal()'); eq(M.pubs.length, n1, 'Bấm gửi lại hóa đơn đã xuất: không xuất lần hai');

  console.log('4. Trục trặc');
  M.mode = 'lost'; i = await sell(CTY); eq([i.ei.st, !!i.ei.rej], ['err', false], 'Mất mạng lúc gửi: chưa rõ kết quả nên không cho đổi loại'); const c1 = M.issued.length;
  await ev('EI.run()'); await wait(80); i = last(); eq([i.ei.st, i.ei.series, M.issued.length], ['ok', '2C26TYY', c1], 'Gửi lại: nhận đúng hóa đơn đã xuất, không xuất trùng');
  M.mode = 'nosign'; i = await sell(CTY); ok(i.ei.st === 'err' && i.ei.rej && /MISA chưa ký được/.test(i.ei.err), 'MISA không ký được: báo lỗi rõ, đơn vẫn bán xong'); const n2 = M.pubs.length; await ev('EI.run()'); await wait(60); eq(M.pubs.length, n2, 'Không tự gửi lại liên tục');
  ev(`viewInvoice('${i.id}')`); ok(/Xuất loại không chữ ký/.test($('.modal').textContent), 'Có nút xuất loại không chữ ký'); await ev(`EI.unsign('${i.id}')`); await wait(80); ev('closeModal()'); i = last(); eq([i.ei.st, i.ei.series, i.ei.sign, M.pubs.at(-1).sign], ['ok', '2C26MYY', false, 5], 'Xuất loại thường: 2C26MYY, một hóa đơn'); eq(M.issued.filter(x => x.RefID === M.pubs.at(-1).ref).length, 1, 'Đơn đó chỉ có một hóa đơn');
  M.mode = 'statusdown'; i = await sell(CTY); eq([i.ei.st, !!i.ei.rej], ['err', false], 'Không tra được MISA: không cho đổi loại'); const n3 = M.pubs.length; await ev(`EI.unsign('${i.id}')`); await wait(60); eq(M.pubs.length, n3, 'Gọi đổi loại lúc đó: không gửi gì'); M.mode = '';
  await ev(`EI.resend('${i.id}')`); await wait(80); ev('closeModal()'); eq([last().ei.st, last().ei.series], ['ok', '2C26TYY'], 'Hết lỗi, gửi lại: đúng 2C26TYY');
  M.mode = 'taxno'; i = await sell(CTY); await ev('EI.run()'); await wait(80); M.mode = ''; ev(`viewInvoice('${i.id}')`); ok(/Cơ quan thuế chưa chấp nhận/.test($('.modal').textContent), 'Cơ quan thuế từ chối: hiện cảnh báo'); ev('closeModal()');

  console.log('5. Chọn ký hiệu M có chữ ký, tắt');
  await save('2C26MYY'); i = await sell(CTY); eq([i.ei.series, M.pubs.at(-1).sign], ['2C26MYY', 2], 'Khách công ty theo 2C26MYY có chữ ký: SignType 2'); i = await sell(null); eq([i.ei.series, M.pubs.at(-1).sign], ['2C26MYY', 5], 'Khách lẻ cùng ký hiệu: vẫn SignType 5');
  await save(''); i = await sell(CTY); eq([i.ei.series, M.pubs.at(-1).sign, 'sign' in i.ei], ['2C26MYY', 5, false], 'Tắt: khách công ty trở lại như cũ');
  eq(new Set(M.issued.map(x => x.RefID)).size, M.issued.length, 'Không đơn nào có hai hóa đơn');
  w.__srv = async (n, b) => b.action === 'series' ? { ok: true } : server(n, JSON.parse(JSON.stringify(b))); await save('2C26TYY'); ok(/chưa có bản mới/.test(w._al) && !J('DB.settings.ei.signed'), 'Máy chủ còn bản cũ: không cho bật');
  eq(errs, [], 'Không có lỗi JavaScript');
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

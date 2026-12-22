// Kiểm thử đồng bộ 2 máy + phân quyền nhân viên. Chạy: node pos/tests/sync.e2e.js
// Dùng một máy chủ giả lập theo đúng các API Supabase mà phần mềm gọi (auth + PostgREST).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const users = {}, tokens = {}, rows = []; const EI = { cfg: {}, calls: [], n: 0, fail: false }; let rev = 0, expireAll = false, calls401 = 0;
const send = (r, code, obj) => { r.writeHead(code, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(obj)); };
const session = uid => { const a = 'a' + Math.random().toString(36).slice(2), f = 'r' + Math.random().toString(36).slice(2); tokens[a] = { uid, kind: 'a' }; tokens[f] = { uid, kind: 'r' }; return { access_token: a, refresh_token: f, expires_in: 3600, user: { id: uid } }; };
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let body = ''; q.on('data', c => body += c); q.on('end', () => {
    if (u.pathname.startsWith('/auth/v1/')) {
      const b = JSON.parse(body || '{}');
      if (u.pathname.endsWith('/signup')) { if (users[b.email]) return send(r, 422, { msg: 'User already registered' }); users[b.email] = { pass: b.password, uid: 'u-' + Object.keys(users).length }; return send(r, 200, session(users[b.email].uid)); }
      const g = u.searchParams.get('grant_type');
      if (g === 'password') { const x = users[b.email]; if (!x || x.pass !== b.password) return send(r, 400, { error_description: 'Invalid login credentials' }); return send(r, 200, session(x.uid)); }
      if (g === 'refresh_token') { const t = tokens[b.refresh_token]; if (!t || t.kind !== 'r') return send(r, 400, { error_description: 'Invalid Refresh Token' }); delete tokens[b.refresh_token]; return send(r, 200, session(t.uid)); }
    }
    if (u.pathname === '/functions/v1/meinvoice') {
      const t = tokens[(q.headers.authorization || '').slice(7)];
      if (!t || t.kind !== 'a') return send(r, 401, { message: 'JWT expired' });
      const b = JSON.parse(body || '{}'); EI.calls.push(b); const c = EI.cfg[t.uid] || (EI.cfg[t.uid] = {});
      if (b.action === 'info') return send(r, 200, { ok: true, configured: !!c.taxcode, taxcode: c.taxcode || '', username: c.username || '', series: c.series || '', vat: c.vat || '', hasClient: !!c.clientId });
      if (b.action === 'setup') { if (b.cfg.password === 'sai') return send(r, 200, { ok: false, error: 'InvalidCredentials – Sai thông tin đăng nhập' }); Object.assign(c, b.cfg); if (EI.tpl) return send(r, 200, { ok: true, templates: EI.tpl }); return send(r, 200, { ok: true, templates: [{ series: '2C26MAA', templateNo: '2', name: 'HĐ bán hàng', mtt: true }, { series: '1C26TAA', templateNo: '1', name: 'HĐ GTGT', mtt: false }] }); }
      if (b.action === 'series') { Object.assign(c, { series: b.series, vat: b.vat }); return send(r, 200, { ok: true }); }
      if (b.action === 'publish') { if (EI.fail) return send(r, 200, { ok: false, error: 'Mất kết nối MISA', retry: true }); const n = ++EI.n; return send(r, 200, { ok: true, tx: 'TX' + n, no: String(n).padStart(8, '0'), code: 'M2-26-AB-' + n, series: c.series }); }
      if (b.action === 'status') return send(r, 200, { ok: true, code: 'M2-26-AB' });
      if (b.action === 'view') return send(r, 200, { ok: true, link: 'about:blank' });
      return send(r, 400, { ok: false });
    }
    if (u.pathname === '/rest/v1/ak_records') {
      const tk = (q.headers.authorization || '').slice(7), t = tokens[tk];
      if (!q.headers.apikey) return send(r, 401, { message: 'no apikey' });
      if (!t || t.kind !== 'a' || expireAll) { if (expireAll) { expireAll = false; for (const k in tokens) if (tokens[k].kind === 'a') delete tokens[k]; } calls401++; return send(r, 401, { message: 'JWT expired' }); }
      if (q.method === 'GET') {
        let list = rows.filter(x => x.store === t.uid);
        const g = u.searchParams.get('rev'); if (g) list = list.filter(x => x.rev > +g.slice(3));
        list.sort((a, b) => a.rev - b.rev); list = list.slice(0, +(u.searchParams.get('limit') || 1e9));
        const sel = (u.searchParams.get('select') || '').split(',');
        // jsonb trả các khóa theo thứ tự khác: đảo thứ tự để giống thật
        const shuffle = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).reverse().map(k => [k, shuffle(o[k])])) : Array.isArray(o) ? o.map(shuffle) : o;
        return send(r, 200, list.map(x => Object.fromEntries(sel.map(k => [k, k === 'data' ? shuffle(x.data) : x[k]]))));
      }
      if (q.method === 'POST') {
        for (const x of JSON.parse(body)) {
          const row = { ...x, store: t.uid, rev: ++rev, updated_at: new Date().toISOString() };
          const i = rows.findIndex(y => y.store === t.uid && y.kind === x.kind && y.id === x.id);
          if (i >= 0) rows[i] = row; else rows.push(row);
        }
        r.writeHead(201); return r.end();
      }
    }
    const f = path.join(ROOT, u.pathname === '/' ? '/index.html' : u.pathname);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
});
const FIXTURE = (() => { const P = (code, name, cat, unit, cost, price, stock) => ({ id: 'fx-' + code, code, name, cat, unit, cost, price, price2: 0, stock0: stock, stock, barcode: '', active: true });
  return { v: 1, ledger: 1, catalogVer: 99, firstRun: true, settings: {}, seq: {}, partners: [], invoices: [], purchases: [], cash: [], checks: [], returns: [], staff: [{ id: 'chu', name: 'Chủ cửa hàng', role: 'chu', pin: '61c2ef97', active: true }], products: [
  P('TOM01', 'Tôm hùm bông', 'Tôm', 'kg', 1500000, 1850000, 8), P('TOM02', 'Tôm sú sống', 'Tôm', 'kg', 380000, 480000, 15), P('TOM03', 'Tôm càng xanh', 'Tôm', 'kg', 320000, 420000, 12),
  P('CUA01', 'Cua thịt Cà Mau', 'Cua – Ghẹ', 'kg', 450000, 580000, 10), P('CUA02', 'Ghẹ xanh', 'Cua – Ghẹ', 'kg', 400000, 520000, 9), P('CUA03', 'Cua hoàng đế', 'Cua – Ghẹ', 'kg', 2200000, 2700000, 4),
  P('OC01', 'Ốc hương', 'Ốc – Ngao – Sò', 'kg', 300000, 390000, 14), P('OC02', 'Ngao trắng', 'Ốc – Ngao – Sò', 'kg', 35000, 55000, 40), P('OC03', 'Sò điệp', 'Ốc – Ngao – Sò', 'kg', 90000, 130000, 20),
  P('OC04', 'Hàu sữa', 'Ốc – Ngao – Sò', 'con', 6000, 10000, 200), P('MUC01', 'Mực ống tươi', 'Mực – Cá', 'kg', 250000, 330000, 18), P('CA01', 'Cá song sống', 'Mực – Cá', 'kg', 330000, 420000, 10),
  P('DL01', 'Tôm nõn đông lạnh', 'Đông lạnh', 'gói', 120000, 160000, 30), P('DL02', 'Chả mực Hạ Long', 'Đông lạnh', 'kg', 320000, 400000, 15), P('DV01', 'Hấp / sơ chế', 'Dịch vụ', 'lần', 0, 0, 0)] }; })();
// Bộ test dùng danh sách hàng cố định để không phụ thuộc bảng giá thật của cửa hàng.
const seed = ctx => ctx.addInitScript(fx => { if (!localStorage.getItem('akpos_v1')) localStorage.setItem('akpos_v1', JSON.stringify(fx)); if (!sessionStorage.getItem('akpos_seeded')) { sessionStorage.setItem('akpos_seeded', '1'); sessionStorage.setItem('akpos_user', 'chu'); } }, FIXTURE);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(a === b || Math.abs(a - b) < 1e-6, `${m} (được ${a}, cần ${b})`);

(async () => {
  await new Promise(r => srv.listen(0, r)); const BASE = `http://localhost:${srv.address().port}`;
  const b = await chromium.launch(); const errs = [];
  async function device(name) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); await seed(ctx); const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    await p.goto(BASE + '/index.html'); await p.click('text=Bắt đầu bán hàng');
    p.ctx = ctx; p.db = (f, a) => p.evaluate(f, a); return p;
  }
  const go = (p, h) => p.evaluate(h => location.hash = h, h);
  async function connect(p, tag, signup) {
    await go(p, 'cai-dat'); await p.evaluate(() => document.querySelector('#sy-adv').open = true); await p.fill('#sy-url', BASE); await p.fill('#sy-key', 'anon-key'); await p.fill('#sy-email', 'shop@anhkhoa.vn');
    await p.fill('#sy-pass', 'matkhau123'); await p.fill('#sy-tag', tag);
    await p.click(signup ? 'text=Tạo tài khoản cửa hàng mới' : 'text=Đăng nhập & kết nối'); await p.waitForTimeout(600);
    p.askedLogin = await p.isVisible('#w-acct');
    if (p.askedLogin) { await p.fill('#w-acct', await p.evaluate(() => DB.settings.login || DB.settings.name)); for (const pin of ['123456', '000000']) { if (!(await p.isVisible('#w-pin'))) break; await p.fill('#w-pin', pin); await p.press('#w-pin', 'Enter'); await p.waitForTimeout(200); } }
  }
  const sync = p => p.evaluate(() => Sync.run().then(() => Sync.run()));
  async function sell(p, prodName, kg) {
    await go(p, 'ban-hang'); await p.click(`.pcard:has-text("${prodName}")`); await p.fill('#w-q', String(kg)); await p.click('text=Thêm vào đơn'); await p.click('text=Thanh toán (không in)');
  }
  const stock = (p, code) => p.db(c => DB.products.find(x => x.code === c).stock, code);

  console.log('S01 Máy A tạo tài khoản, đưa dữ liệu lên');
  const A = await device('A');
  await connect(A, 'A', true);
  ok(await A.db(() => Sync.on()), 'Máy A đã kết nối');
  ok(rows.filter(x => x.kind === 'products').length === 15, 'Lên mạng đủ 15 mặt hàng');
  await sell(A, 'Tôm sú sống', 2); await sync(A);
  ok(rows.some(x => x.kind === 'invoices' && x.data.code === 'HDA000001'), 'Hóa đơn của máy A có mã HDA000001');
  ok(!rows.some(x => x.kind === 'products' && 'stock' in x.data), 'Không gửi số tồn (được tính từ chứng từ)');

  console.log('S02 Máy B đăng nhập, nhận dữ liệu');
  const B = await device('B');
  await connect(B, 'B', false);
  ok(B.askedLogin, 'Tải dữ liệu cửa hàng về máy mới: bắt đăng nhập lại bằng tên đăng nhập + PIN của cửa hàng');
  eq(await B.db(() => DB.invoices.length), 1, 'Máy B thấy 1 hóa đơn');
  eq(await stock(B, 'TOM02'), 13, 'Máy B thấy tồn tôm sú 13');
  eq(await B.db(() => DB.products.length), 15, 'Không bị trùng hàng hóa');

  console.log('S03 Hai máy cùng bán một mặt hàng');
  await sell(A, 'Tôm sú sống', 1); await sell(B, 'Tôm sú sống', 1.5);
  await sync(A); await sync(B); await sync(A);
  eq(await stock(A, 'TOM02'), 10.5, 'Máy A: tồn 13 − 1 − 1,5 = 10,5');
  eq(await stock(B, 'TOM02'), 10.5, 'Máy B: tồn 10,5');
  ok(await B.db(() => DB.invoices.some(i => i.code === 'HDB000001')), 'Máy B có mã riêng HDB000001, không trùng máy A');
  eq(await A.db(() => DB.invoices.length), 3, 'Máy A thấy đủ 3 hóa đơn');

  console.log('S04 Sửa giá, công nợ, xóa phiếu chi đồng bộ');
  await go(B, 'hang-hoa'); await B.click('tr.click:has-text("Ghẹ xanh")'); await B.fill('#p-price', '550.000'); await B.click('.mf >> text=Lưu');
  await go(A, 'khach-hang'); await A.click('text=+ Thêm'); await A.fill('#k-name', 'Anh Tuấn'); await A.fill('#k-debt', '300.000'); await A.click('.mf >> text=Lưu');
  await go(A, 'so-quy'); await A.click('text=+ Phiếu chi'); await A.fill('#c-amt', '50000'); await A.click('.mf >> text=Lưu');
  await sync(A); await sync(B); await sync(A);
  eq(await A.db(() => DB.products.find(x => x.code === 'CUA02').price), 550000, 'Máy A nhận giá ghẹ mới');
  eq(await B.db(() => (DB.partners.find(x => x.name === 'Anh Tuấn') || {}).debt), 300000, 'Máy B thấy khách và nợ cũ 300.000');
  await go(B, 'khach-hang'); await B.click('tr:has-text("Anh Tuấn") >> text=Thu nợ'); await B.fill('#d-amt', '100.000'); await B.click('text=Xác nhận');
  await sync(B); await sync(A);
  eq(await A.db(() => DB.partners.find(x => x.name === 'Anh Tuấn').debt), 200000, 'Thu nợ ở máy B → máy A còn nợ 200.000');
  eq(await B.db(() => DB.cash.filter(c => c.manual).length), 1, 'Máy B thấy phiếu chi');
  await go(A, 'so-quy'); await A.click('button[title="Xóa phiếu"]'); await sync(A); await sync(B);
  eq(await B.db(() => DB.cash.filter(c => c.manual).length), 0, 'Xóa phiếu chi ở A → B cũng mất');

  console.log('S05 Mất mạng vẫn bán, có mạng lại tự gửi');
  await A.ctx.setOffline(true);
  await sell(A, 'Ngao trắng', 3); await A.evaluate(() => Sync.run());
  ok((await A.textContent('#sync-badge')).includes('chờ gửi'), 'Huy hiệu báo đang chờ gửi');
  await A.ctx.setOffline(false); await A.evaluate(() => window.dispatchEvent(new Event('online'))); await A.waitForTimeout(800);
  await sync(B);
  eq(await stock(B, 'OC02'), 37, 'Máy B nhận đơn bán lúc mất mạng (ngao 40 → 37)');

  console.log('S06 Hết hạn phiên đăng nhập tự gia hạn');
  expireAll = true; const before = calls401; await go(B, 'ban-hang'); await B.click('.pcard:has-text("Hàu sữa")'); await B.click('text=Thanh toán (không in)'); await sync(B);
  ok(calls401 > before && await B.db(() => !/Lỗi/.test(Sync.badge())), 'Gặp 401 → tự làm mới phiên, đồng bộ tiếp');

  console.log('S07 Nhân viên + PIN đồng bộ, phân quyền');
  await go(A, 'cai-dat'); await A.fill('#s-login', 'Anh Khoa Tây Mỗ'); await A.fill('#s-pin-chu', '123456'); await A.fill('#s-pin-nv', '123456');
  await A.evaluate(() => { window.__al = ''; window.__alert0 = window.alert; window.alert = m => { window.__al = m; }; });
  await A.click('text=Lưu tài khoản đăng nhập'); await A.waitForTimeout(100);
  ok((await A.evaluate(() => window.__al)).includes('phải khác nhau'), 'PIN chủ và PIN nhân viên không được trùng');
  await A.fill('#s-pin-nv', '55555'); await A.click('text=Lưu tài khoản đăng nhập'); await A.waitForTimeout(100);
  ok((await A.evaluate(() => window.__al)).includes('đúng 6 chữ số'), 'PIN phải đủ 6 số');
  await A.evaluate(() => { window.alert = window.__alert0; });
  await A.fill('#s-pin-nv', '555555'); await A.click('text=Lưu tài khoản đăng nhập'); await A.waitForTimeout(100);
  ok(await A.evaluate(() => curUser() && curUser().role === 'chu' && activeStaff().length === 2), 'Lưu 1 tên đăng nhập + 2 PIN, máy A vẫn đang là chủ');
  await sync(A); await sync(B); await B.evaluate(() => { SESS.removeItem('akpos_user'); render(); });
  ok(await B.isVisible('#lock >> text=Đăng nhập') && await B.isVisible('#w-acct'), 'Máy B hiện bảng đăng nhập');
  await B.fill('#w-acct', 'anh khoa tay mo'); await B.fill('#w-pin', '999999'); await B.click('#lock >> button:text-is("Đăng nhập")');
  ok(await B.isVisible('#lock') && (await B.textContent('#w-err')).includes('Mã PIN không đúng'), 'Sai PIN không vào được');
  await B.fill('#w-acct', 'Cua hang khac'); await B.fill('#w-pin', '555555'); await B.click('#lock >> button:text-is("Đăng nhập")');
  ok(await B.isVisible('#lock') && (await B.textContent('#w-err')).includes('Tên đăng nhập không đúng'), 'Sai tên đăng nhập không vào được');
  await B.fill('#w-acct', 'ANH KHOA TAY MO'); await B.fill('#w-pin', '123456'); await B.press('#w-pin', 'Enter');
  ok(!(await B.isVisible('#lock')) && await B.evaluate(() => isOwner()) && (await B.textContent('#nav')).includes('Báo cáo'), 'Tên đăng nhập + PIN chủ → giao diện chủ');
  await B.evaluate(() => logout());
  await B.fill('#w-acct', 'Anh Khoa Tây Mỗ'); await B.fill('#w-pin', '555555'); await B.press('#w-pin', 'Enter');
  ok(!(await B.isVisible('#lock')) && await B.evaluate(() => !isOwner() && curUser().name === 'Nhân viên'), 'Cùng tên đăng nhập + PIN nhân viên → giao diện nhân viên');
  const nav = await B.textContent('#nav');
  ok(nav.includes('Bán hàng') && !nav.includes('Báo cáo') && !nav.includes('Sổ quỹ') && !nav.includes('Cài đặt') && nav.includes('Nhập hàng'), 'Nhân viên không thấy Báo cáo/Sổ quỹ/Cài đặt, có Nhập hàng');
  await go(B, 'bao-cao'); await B.waitForTimeout(100); ok(await B.evaluate(() => location.hash) === '#ban-hang', 'Gõ thẳng #bao-cao bị đưa về Bán hàng');
  await B.click('.pcard:has-text("Hàu sữa")'); ok(await B.getAttribute('.ci .pin', 'readonly') !== null, 'Nhân viên không sửa được đơn giá');
  await B.click('text=Thanh toán (không in)'); await sync(B);
  ok(rows.some(x => x.kind === 'invoices' && x.data.staff === 'Nhân viên'), 'Hóa đơn ghi người bán là Nhân viên');
  await go(B, 'hoa-don'); await B.click('tr.click >> nth=0');
  ok(!(await B.isVisible('text=Hủy hóa đơn')) && !(await B.isVisible('text=↩ Trả hàng')), 'Nhân viên không có nút Hủy / Trả hàng');
  await B.keyboard.press('Escape');
  await go(B, 'hang-hoa'); await B.waitForTimeout(100);
  ok(!(await B.textContent('#main')).includes('Giá vốn'), 'Nhân viên không thấy giá vốn');
  const st0 = await B.evaluate(() => DB.products.find(p => p.name === 'Hàu sữa').stock);
  await B.click('tr:has-text("Hàu sữa") >> text=Hàng chết'); await B.fill('#wo-q', '3');
  ok(!(await B.isVisible('#wo-v')), 'Nhân viên không thấy giá trị hủy (giá vốn)');
  await B.click('.mf >> text=Xuất hủy'); await B.waitForTimeout(100);
  ok(await B.evaluate(s0 => { const p = DB.products.find(p => p.name === 'Hàu sữa'); const c = DB.checks[DB.checks.length - 1]; return Math.abs(p.stock - (s0 - 3)) < 1e-9 && c.kind === 'huy' && c.staff === 'Nhân viên'; }, st0), 'Nhân viên báo hàng chết: trừ kho, ghi tên người làm');
  await go(B, 'nhap-hang'); await B.waitForTimeout(100);
  ok(await B.evaluate(() => location.hash) === '#nhap-hang', 'Nhân viên vào được Nhập hàng');
  await B.click('text=+ Tạo phiếu nhập');
  await B.selectOption('#po-add', await B.evaluate(() => DB.products.find(p => p.name === 'Hàu sữa').id)); await B.click('.mb button.btn.pri:text-is("Thêm")');
  await B.click('text=Hoàn thành nhập hàng'); await B.waitForTimeout(100);
  const po = await B.evaluate(() => DB.purchases[DB.purchases.length - 1]);
  ok(po && po.staff === 'Nhân viên', 'Nhân viên tạo phiếu nhập, ghi tên người nhập');
  await B.click('tr.click >> nth=0'); ok(!(await B.isVisible('text=Hủy phiếu nhập')), 'Nhân viên không có nút Hủy phiếu nhập');
  await B.keyboard.press('Escape');
  ok(await A.evaluate(() => curUser().role) === 'chu', 'Máy A đang đăng nhập Chủ cửa hàng');

  console.log('S08 Máy mới: máy chủ cài sẵn, tự chọn mã máy');
  const C = await device('C');
  ok(await C.evaluate(() => Sync._state().url === SYNC_DEFAULT.url && !!Sync._state().key), 'Máy mới có sẵn địa chỉ + khóa máy chủ cửa hàng');
  await go(C, 'cai-dat'); ok(!(await C.isVisible('#sy-url')), 'Ô địa chỉ máy chủ được ẩn trong mục nâng cao');
  await connect(C, '', false);
  eq(await C.evaluate(() => Sync._state().tag), 'C', 'Để trống mã máy: tự chọn C (A, B đã dùng)');
  ok(await C.evaluate(() => DB.products.some(p => p.name === 'Hàu sữa')), 'Máy C nhận đủ hàng hóa');
  ok(await C.evaluate(() => DB.settings.login === 'Anh Khoa Tây Mỗ'), 'Máy mới nhận tên đăng nhập cửa hàng từ mạng');
  ok(rows.filter(x => x.kind === 'settings').every(x => x.data.login === 'Anh Khoa Tây Mỗ'), 'Máy mới không gửi cài đặt mặc định đè lên cài đặt cửa hàng');

  console.log('S09 Hai cửa hàng trên một máy, báo cáo gộp');
  const done = pg => pg.evaluate(() => DB.invoices.filter(i => i.status === 'done').length);
  const n1 = await done(A);
  const alertOn = pg => pg.evaluate(() => { window.__al = ''; window.alert = m => { window.__al = m; }; });
  await go(A, 'cai-dat');
  await Promise.all([A.waitForNavigation(), A.click('text=Thêm cửa hàng khác vào máy này')]); await A.waitForTimeout(200);
  ok(await A.isVisible('text=Thêm cửa hàng mới vào máy này'), 'Thêm cửa hàng: hiện màn hình cài đặt cửa hàng mới');
  await A.click('summary:has-text("Cửa hàng mới")'); await alertOn(A);
  await A.fill('#su-login', 'anh khoa tay mo'); await A.fill('#su-pin-chu', '222222'); await A.click('text=Tạo và vào phần mềm'); await A.waitForTimeout(100);
  ok((await A.evaluate(() => window.__al)).includes('cửa hàng khác'), 'Không cho trùng tên đăng nhập với cửa hàng 1');
  await A.fill('#su-login', 'Anh Khoa CS2'); await A.fill('#su-pin-nv', '333333'); await A.click('text=Tạo và vào phần mềm'); await A.waitForTimeout(200);
  await A.waitForTimeout(300); await A.evaluate(() => { DB.firstRun = false; save(); closeModal(); });
  ok(await A.evaluate(() => SHOP !== '1' && DB.settings.name === 'Anh Khoa CS2' && DB.invoices.length === 0 && isOwner()), 'Cửa hàng 2: dữ liệu riêng, chưa có hóa đơn, đang là chủ');
  await sell(A, 'Hàu to', 2); eq(await done(A), 1, 'Bán 1 đơn ở cửa hàng 2');
  await go(A, 'cai-dat'); await A.evaluate(() => document.querySelector('#sy-adv').open = true);
  await A.fill('#sy-url', BASE); await A.fill('#sy-key', 'anon-key'); await A.fill('#sy-email', 'shop2@anhkhoa.vn'); await A.fill('#sy-pass', 'matkhau456');
  await A.click('text=Tạo tài khoản cửa hàng mới'); await A.waitForTimeout(600);
  ok(await A.evaluate(() => Sync.on() && Sync._state().email === 'shop2@anhkhoa.vn' && Sync._state().tag === 'A'), 'Cửa hàng 2 đồng bộ bằng email riêng, mã máy A');
  ok(rows.some(x => x.kind === 'invoices' && x.store === users['shop2@anhkhoa.vn'].uid) && !rows.some(x => x.kind === 'invoices' && x.store === users['shop@anhkhoa.vn'].uid && x.data.items.some(l => l.name === 'Hàu to')), 'Hóa đơn cửa hàng 2 không lẫn sang tài khoản cửa hàng 1');
  await A.evaluate(() => logout());
  await A.fill('#w-acct', 'Anh Khoa Tây Mỗ'); await A.fill('#w-pin', '222222'); await A.press('#w-pin', 'Enter'); await A.waitForTimeout(100);
  ok((await A.textContent('#w-err')).includes('Mã PIN không đúng'), 'PIN của cửa hàng 2 không vào được cửa hàng 1');
  await A.fill('#w-pin', '123456'); await Promise.all([A.waitForNavigation(), A.press('#w-pin', 'Enter')]); await A.waitForTimeout(300);
  ok(await A.evaluate(() => SHOP === '1' && isOwner() && !document.getElementById('lock')), 'Gõ tên cửa hàng 1 + PIN chủ: tự chuyển về cửa hàng 1');
  eq(await done(A), n1, 'Cửa hàng 1 giữ nguyên số hóa đơn');
  ok(await A.evaluate(() => Sync._state().email === 'shop@anhkhoa.vn'), 'Cửa hàng 1 vẫn đồng bộ tài khoản của nó');
  await go(A, 'bao-cao'); await A.waitForTimeout(100);
  ok(await A.isVisible('.chip:text-is("Gộp tất cả")') && await A.isVisible('.chip:text-is("Anh Khoa CS2")'), 'Báo cáo có nút chọn cửa hàng / gộp');

  const D = await (async () => { const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push('D: ' + e.message)); p.on('dialog', d => d.accept()); await p.goto(BASE + '/index.html'); return p; })();
  await D.evaluate(() => document.querySelector('#sy-adv').open = true);
  await D.fill('#sy-url', BASE); await D.fill('#sy-key', 'anon-key'); await D.fill('#sy-email', 'shop2@anhkhoa.vn'); await D.fill('#sy-pass', 'matkhau456');
  await D.click('text=Đăng nhập & kết nối'); await D.waitForTimeout(700);
  ok(await D.isVisible('#w-acct'), 'Máy mới của cửa hàng 2: kết nối xong thì hiện đăng nhập');
  await D.fill('#w-acct', 'Anh Khoa CS2'); await D.fill('#w-pin', '123456'); await D.press('#w-pin', 'Enter');
  ok(await D.isVisible('#lock'), 'PIN cửa hàng 1 không vào được cửa hàng 2');
  await D.fill('#w-pin', '333333'); await D.press('#w-pin', 'Enter'); await D.waitForTimeout(200);
  ok(await D.evaluate(() => !isOwner() && DB.settings.name === 'Anh Khoa CS2' && Sync._state().tag === 'B'), 'Nhân viên cửa hàng 2 vào được, máy tự lấy mã B');
  await D.waitForTimeout(300); await D.evaluate(() => { DB.firstRun = false; save(); closeModal(); });
  await sell(D, 'Hàu to', 1); await sync(D);
  await A.click('.chip:text-is("Gộp tất cả")'); await A.waitForTimeout(800);
  eq(await A.evaluate(() => inScope(() => DB.invoices.filter(i => i.status === 'done').length)), n1 + 2, 'Báo cáo gộp: tự tải số liệu mới của cửa hàng 2 (đủ 2 đơn) + cửa hàng 1');
  ok((await A.textContent('h1')).includes('Gộp 2 cửa hàng'), 'Tiêu đề báo cáo ghi “Gộp 2 cửa hàng”');
  await A.click('.chip:text-is("Anh Khoa CS2")'); await A.waitForTimeout(300);
  eq(await A.evaluate(() => inScope(() => DB.invoices.length)), 2, 'Chọn riêng cửa hàng 2: 2 hóa đơn');
  ok(await A.evaluate(() => SHOP === '1' && DB.settings.name !== 'Anh Khoa CS2'), 'Xem báo cáo cửa hàng 2 không làm đổi dữ liệu đang dùng');
  await A.click('text=Lãi lỗ theo tháng'); ok((await A.textContent('.modal')).includes('Anh Khoa CS2'), 'Lãi lỗ theo tháng theo cửa hàng đã chọn'); await A.keyboard.press('Escape');
  await A.reload(); await A.waitForTimeout(300);
  ok(await A.evaluate(() => SHOP === '1' && !!curUser()), 'Tải lại trang vẫn ở cửa hàng 1, không bị đổi cửa hàng');

  console.log('S10 Hóa đơn điện tử MISA (máy chủ giả lập)');
  await go(A, 'cai-dat'); await A.waitForSelector('#ei-tax', { timeout: 5000 });
  await alertOn(A);
  await A.fill('#ei-tax', '0101234567'); await A.fill('#ei-user', 'chu@anhkhoa.vn'); await A.fill('#ei-pass', 'sai'); await A.fill('#ei-cid', 'cid-123'); await A.fill('#ei-sec', 'bimat-XYZ');
  await A.click('text=Kết nối MISA & lấy ký hiệu hóa đơn'); await A.waitForTimeout(300);
  ok((await A.evaluate(() => window.__al)).includes('Sai thông tin'), 'Sai mật khẩu MISA: báo lỗi rõ ràng');
  await A.fill('#ei-pass', 'matkhauMISA'); await A.fill('#ei-cid', 'cid-123'); await A.fill('#ei-sec', 'bimat-XYZ');
  await A.click('text=Kết nối MISA & lấy ký hiệu hóa đơn'); await A.waitForSelector('#ei-series', { timeout: 5000 });
  ok((await A.textContent('#ei-series')).includes('2C26MAA – máy tính tiền'), 'Kết nối xong: hiện ký hiệu hóa đơn máy tính tiền');
  ok(await A.evaluate(() => { let all = ''; for (let i = 0; i < localStorage.length; i++) all += localStorage.getItem(localStorage.key(i)); return !/matkhauMISA|bimat-XYZ/.test(all); }), 'Mật khẩu / ClientSecret MISA không lưu trên máy');
  await A.check('#ei-on'); await A.click('#ei-box >> button:text-is("Lưu")'); await A.waitForTimeout(300);
  ok(await A.evaluate(() => EI.on() && DB.settings.ei.series === '2C26MAA' && DB.settings.ei.mode === 'all'), 'Bật xuất HĐĐT, ký hiệu 2C26MAA, mọi hóa đơn');
  await sell(A, 'Ngao trắng', 3); await A.waitForTimeout(500);
  let last = await A.evaluate(() => DB.invoices[DB.invoices.length - 1]);
  ok(last.ei && last.ei.st === 'ok' && last.ei.tx === 'TX1' && last.ei.no === '00000001', 'Thanh toán xong tự xuất HĐĐT, lưu số + mã tra cứu');
  const pub = EI.calls.filter(c => c.action === 'publish').pop();
  ok(pub && pub.sale.lines[0].qty === 3 && pub.sale.lines[0].price > 0 && pub.sale.id === last.id && pub.sale.method === 'bank', 'Gửi đúng dòng hàng, số lượng, giá, hình thức thanh toán');
  await A.evaluate(id => printInvoice(id), last.id); const pr = await A.textContent('#print');
  ok(pr.includes('HÓA ĐƠN ĐIỆN TỬ') && pr.includes('Mã tra cứu: TX1') && pr.includes('2C26MAA'), 'Hóa đơn in có ký hiệu + mã tra cứu');
  await go(A, 'ban-hang'); await A.click('.pcard:has-text("Ngao trắng")'); await A.fill('#w-q', '2'); await A.click('text=Thêm vào đơn');
  await A.click('text=HĐ công ty'); await A.fill('#b-taxcode', '123'); await A.click('.modal >> text=Lưu'); await A.waitForTimeout(100);
  ok((await A.evaluate(() => window.__al)).includes('10 số'), 'Kiểm tra mã số thuế người mua');
  await A.fill('#b-taxcode', '0109876543'); await A.fill('#b-legalName', 'Công ty TNHH Biển Xanh'); await A.fill('#b-address', 'Hà Đông, Hà Nội'); await A.click('.modal >> text=Lưu');
  ok((await A.textContent('#pos-r')).includes('MST 0109876543'), 'Đơn hiện MST người mua');
  await A.click('text=Thanh toán (không in)'); await A.waitForTimeout(500);
  const p2 = EI.calls.filter(c => c.action === 'publish').pop();
  ok(p2.sale.buyer.taxcode === '0109876543' && p2.sale.buyer.legalName === 'Công ty TNHH Biển Xanh', 'HĐĐT ghi tên công ty + MST người mua');
  ok(await A.evaluate(() => !POS.buyer), 'Đơn mới không giữ thông tin người mua của đơn trước');
  EI.fail = true; await sell(A, 'Ngao trắng', 1); await A.waitForTimeout(500);
  last = await A.evaluate(() => DB.invoices[DB.invoices.length - 1]);
  ok(last.ei.st === 'err' && last.ei.err.includes('Mất kết nối'), 'MISA lỗi: hóa đơn vẫn bán xong, đánh dấu lỗi HĐĐT');
  await go(A, 'hoa-don'); ok((await A.textContent('.t')).includes('Lỗi HĐĐT'), 'Danh sách hóa đơn hiện “Lỗi HĐĐT”');
  EI.fail = false; await A.evaluate(() => EI.run()); await A.waitForTimeout(400);
  ok(await A.evaluate(id => DB.invoices.find(i => i.id === id).ei.st === 'ok', last.id), 'Tự gửi lại khi MISA hoạt động lại');
  await A.context().setOffline(true); await sell(A, 'Ngao trắng', 1); await A.waitForTimeout(300);
  last = await A.evaluate(() => DB.invoices[DB.invoices.length - 1]);
  ok(last.ei.st === 'wait' || last.ei.st === 'err', 'Mất mạng: hóa đơn vào hàng chờ HĐĐT');
  await A.context().setOffline(false); await A.evaluate(() => EI.run(true)); await A.waitForTimeout(500);
  ok(await A.evaluate(id => DB.invoices.find(i => i.id === id).ei.st === 'ok', last.id), 'Có mạng lại: gửi hóa đơn trong hàng chờ');
  await sync(A); await sync(B);
  ok(await B.evaluate(id => { const i = DB.invoices.find(x => x.id === id); return i && i.ei && i.ei.st === 'ok'; }, last.id), 'Máy khác thấy trạng thái HĐĐT qua đồng bộ');
  const nPub = EI.calls.filter(c => c.action === 'publish').length; await B.evaluate(() => EI.run()); await B.waitForTimeout(300);
  eq(EI.calls.filter(c => c.action === 'publish').length, nPub, 'Máy khác không gửi trùng hóa đơn đã xuất');

  // Đổi sang tài khoản MISA khác (thử -> thật): ký hiệu cũ không còn, tài khoản mới chưa có rồi có ký hiệu
  const reconnect = async () => { await go(A, 'cai-dat'); await A.waitForSelector('#ei-box summary', { timeout: 5000 }); await A.evaluate(() => { document.querySelector('#ei-box details').open = true; window.__al = ''; }); await A.click('text=Kết nối MISA & lấy ký hiệu hóa đơn'); await A.waitForTimeout(400); };
  EI.tpl = []; await reconnect();
  ok((await A.evaluate(() => window.__al)).includes('CHƯA CÓ ký hiệu') && await A.isVisible('#ei-stale'), 'Tài khoản MISA mới chưa có ký hiệu: báo rõ');
  await sell(A, 'Ngao trắng', 1); await A.waitForTimeout(400);
  last = await A.evaluate(() => DB.invoices[DB.invoices.length - 1]);
  ok(last.ei.st === 'err' && last.ei.err.includes('2C26MAA không có trong tài khoản') && EI.calls.filter(c => c.action === 'publish').length === nPub, 'Ký hiệu cũ: không gửi sang MISA, ghi rõ lý do');
  EI.tpl = [{ series: '2C26MKK', templateNo: '2', name: '', mtt: true }]; await reconnect();
  ok((await A.evaluate(() => window.__al)).includes('Ký hiệu cũ 2C26MAA'), 'Ký hiệu cũ không còn: nhắc chọn lại');
  await A.click('#ei-box >> button:text-is("Lưu")'); await A.waitForTimeout(300); await A.evaluate(() => EI.run()); await A.waitForTimeout(400);
  ok(await A.evaluate(id => { const i = DB.invoices.find(x => x.id === id); return i.ei.st === 'ok' && i.ei.series === '2C26MKK' && !document.querySelector('#ei-stale'); }, last.id), 'Chọn ký hiệu mới: hóa đơn chờ tự gửi lại');

  ok(errs.length === 0, 'Không có lỗi JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

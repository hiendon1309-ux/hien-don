// Kiểm thử tự động toàn bộ quy trình. Chạy: node pos/tests/e2e.js  (cần Playwright)
// Tự mở một máy chủ tĩnh tạm thời cho thư mục pos/.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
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
const eq = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} (được ${a}, cần ${b})`);

(async () => {
  await new Promise(r => srv.listen(0, r)); const U = `http://localhost:${srv.address().port}/index.html`;
  const b = await chromium.launch(); const errs = [];
  const c0 = await b.newContext({ viewport: { width: 1280, height: 800 } }); await seed(c0); const p = await c0.newPage();
  p.on('pageerror', e => errs.push(e.message));
  let lastDialog = ''; p.on('dialog', d => { lastDialog = d.message(); d.type() === 'prompt' ? d.accept('XOA') : d.accept(); });
  const db = (f, a) => p.evaluate(f, a);
  const go = async h => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(50); };
  await p.goto(U); await p.click('text=Bắt đầu bán hàng');
  const pid = code => db(c => DB.products.find(x => x.code === c).id, code);
  const stock = code => db(c => DB.products.find(x => x.code === c).stock, code);

  console.log('F01 Bán hàng tính theo kg, ghi nợ khách');
  await go('khach-hang'); await p.click('text=+ Thêm'); await p.fill('#k-name', 'Chị Lan'); await p.click('.mf >> text=Lưu');
  await go('ban-hang');
  await p.click('.pcard:has-text("Tôm sú sống")'); await p.fill('#w-q', '1,5'); await p.click('text=Thêm vào đơn');
  await p.click('.pcard:has-text("Hàu sữa")'); await p.click('.pcard:has-text("Hàu sữa")');
  ok((await p.textContent('.tot')).trim() === '740.000', 'Tổng = 1,5×480.000 + 2×10.000 = 740.000');
  const lan = await db(() => DB.partners[0].id); await p.selectOption('#pos-r select', lan);
  await p.fill('.sum .l:has-text("Khách đưa") input', '500000'); await p.press('.sum .l:has-text("Khách đưa") input', 'Tab');
  await p.selectOption('.sum .l:has-text("Thanh toán") select', 'cash'); await p.click('text=Thanh toán (không in)');
  eq(await db(() => DB.partners[0].debt), 240000, 'Khách nợ 240.000');
  eq(await stock('TOM02'), 13.5, 'Tồn tôm sú 15 → 13,5');
  eq(await db(() => DB.cash.reduce((s, c) => s + c.amount, 0)), 500000, 'Sổ quỹ thu 500.000');

  console.log('F02 Khách lẻ trả thiếu bị chặn');
  await p.click('.pcard:has-text("Hàu sữa")'); await p.fill('.sum .l:has-text("Khách đưa") input', '5000'); await p.press('.sum .l:has-text("Khách đưa") input', 'Tab');
  await p.click('text=Thanh toán (không in)');
  ok(lastDialog.includes('trả thiếu'), 'Hiện cảnh báo chọn khách để ghi nợ');
  eq(await db(() => DB.invoices.length), 1, 'Không tạo hóa đơn');
  await p.click('text=Xóa đơn');

  console.log('F03 Nhiều đơn cùng lúc + giữ đơn khi tải lại trang');
  await p.click('.pcard:has-text("Ngao trắng")'); await p.fill('#w-q', '2'); await p.click('text=Thêm vào đơn');
  await p.click('text=+ Đơn mới');
  await p.click('.pcard:has-text("Hàu sữa")');
  eq(await db(() => POS.tabs.length), 2, 'Có 2 đơn');
  await p.reload(); await p.waitForTimeout(200);
  eq(await db(() => POS.tabs.length), 2, 'Sau tải lại vẫn còn 2 đơn');
  eq(await db(() => POS.tabs[0].cart[0].qty), 2, 'Đơn 1 vẫn còn 2 kg ngao');
  await p.click('#pos-r .chip >> nth=0');
  ok((await p.textContent('.tot')).trim() === '110.000', 'Chuyển về đơn 1 đúng tổng 110.000');
  await p.selectOption('.sum .l:has-text("Thanh toán") select', 'cash'); await p.click('text=Thanh toán (không in)');
  eq(await db(() => POS.tabs.length), 1, 'Thanh toán xong đơn 1 thì đóng tab, còn đơn hàu');
  eq(await db(() => POS.cart.length), 1, 'Đơn còn lại đang mở');
  await p.selectOption('.sum .l:has-text("Thanh toán") select', 'cash'); await p.click('text=Thanh toán (không in)');

  console.log('F04 Giá sỉ theo khách');
  await go('hang-hoa'); await p.click('tr.click:has-text("Cua thịt")'); await p.fill('#p-price2', '540.000'); await p.click('.mf >> text=Lưu');
  await go('khach-hang'); await p.click('text=+ Thêm'); await p.fill('#k-name', 'Nhà hàng Biển Xanh'); await p.selectOption('#k-group', 'si'); await p.click('.mf >> text=Lưu');
  await go('ban-hang'); await p.click('.pcard:has-text("Cua thịt")'); await p.fill('#w-q', '1'); await p.click('text=Thêm vào đơn');
  eq(await db(() => POS.cart[0].price), 580000, 'Khách lẻ: giá lẻ 580.000');
  const bx = await db(() => DB.partners.find(x => x.name === 'Nhà hàng Biển Xanh').id); await p.selectOption('#pos-r select', bx);
  eq(await db(() => POS.cart[0].price), 540000, 'Chọn khách sỉ: tự đổi sang giá sỉ 540.000');
  await p.selectOption('#pos-r select', ''); eq(await db(() => POS.cart[0].price), 580000, 'Bỏ khách sỉ: về giá lẻ');
  await p.click('text=Xóa đơn');

  console.log('F05 Trả hàng một phần (có giảm giá)');
  await p.click('.pcard:has-text("Mực ống")'); await p.fill('#w-q', '2'); await p.click('text=Thêm vào đơn'); // 660.000
  await p.fill('.sum .l:has-text("Giảm giá") input', '66.000'); await p.press('.sum .l:has-text("Giảm giá") input', 'Tab'); // -10%
  await p.selectOption('.sum .l:has-text("Thanh toán") select', 'cash'); await p.click('text=Thanh toán (không in)');
  const s0 = await stock('MUC01');
  await go('hoa-don'); await p.click('tr.click:has-text("Khách lẻ") >> nth=0'); await p.click('text=↩ Trả hàng');
  await p.fill('.rq', '3'); await p.click('text=Xác nhận trả hàng');
  ok(lastDialog.includes('vượt quá'), 'Chặn trả nhiều hơn số đã mua');
  await p.fill('.rq', '0,5'); await p.click('text=Xác nhận trả hàng');
  eq(await db(() => DB.returns[0].total), 148500, 'Hoàn 0,5 kg × 330.000 × 90% = 148.500');
  eq(await stock('MUC01'), s0 + 0.5, 'Tồn mực cộng lại 0,5');
  await go('hoa-don'); await p.click('tr.click:has-text("Có trả hàng")');
  ok(!(await p.isVisible('text=Hủy hóa đơn')), 'Hóa đơn đã trả hàng không cho hủy');
  await p.keyboard.press('Escape');

  console.log('F06 Hủy hóa đơn ghi nợ hoàn kho + công nợ');
  await p.click('tr.click:has-text("Chị Lan")'); await p.click('text=Hủy hóa đơn');
  eq(await db(() => DB.partners[0].debt), 0, 'Nợ Chị Lan về 0');
  eq(await stock('TOM02'), 15, 'Tồn tôm sú về 15');

  console.log('F07 Nhập hàng, giá vốn bình quân, hủy phiếu nhập');
  await go('nha-cung-cap'); await p.click('text=+ Thêm'); await p.fill('#k-name', 'Vựa Hải Phòng'); await p.click('.mf >> text=Lưu');
  await go('nhap-hang'); await p.click('text=+ Tạo phiếu nhập');
  await p.selectOption('.mb select >> nth=0', await db(() => DB.partners.find(x => x.type === 'ncc').id));
  await p.selectOption('#po-add', await pid('TOM02')); await p.click('.mb button.btn.pri:text-is("Thêm")');
  await p.fill('.mb tr:nth-child(2) td:nth-child(2) input', '5'); await p.press('.mb tr:nth-child(2) td:nth-child(2) input', 'Tab');
  await p.fill('.mb tr:nth-child(2) td:nth-child(3) input', '400.000'); await p.press('.mb tr:nth-child(2) td:nth-child(3) input', 'Tab');
  await p.fill('.mb label:has-text("Đã trả") input', '1.000.000'); await p.press('.mb label:has-text("Đã trả") input', 'Tab');
  await p.click('text=Hoàn thành nhập hàng');
  eq(await stock('TOM02'), 20, 'Tồn 15 + 5 = 20');
  eq(await db(() => DB.products.find(x => x.code === 'TOM02').cost), 385000, 'Giá vốn BQ (15×380k+5×400k)/20 = 385.000');
  eq(await db(() => DB.partners.find(x => x.type === 'ncc').debt), 1000000, 'Nợ NCC 1.000.000');
  await p.click('tr.click:has-text("PN")'); await p.click('text=Hủy phiếu nhập');
  eq(await stock('TOM02'), 15, 'Hủy phiếu: tồn về 15');
  eq(await db(() => DB.partners.find(x => x.type === 'ncc').debt), 0, 'Hủy phiếu: nợ NCC về 0');

  console.log('F08 Xuất hủy hàng chết');
  await go('hang-hoa'); await p.click('tr:has-text("Ghẹ xanh") >> text=Xuất hủy'); await p.fill('#wo-q', '1,2'); await p.click('.mf >> text=Xuất hủy');
  eq(await stock('CUA02'), 7.8, 'Tồn ghẹ 9 → 7,8');

  console.log('F09 Thu nợ');
  await go('ban-hang'); await p.selectOption('#pos-r select', bx);
  await p.click('.pcard:has-text("Ốc hương")'); await p.fill('#w-q', '1'); await p.click('text=Thêm vào đơn');
  await p.fill('.sum .l:has-text("Khách đưa") input', '0'); await p.press('.sum .l:has-text("Khách đưa") input', 'Tab');
  await p.selectOption('.sum .l:has-text("Thanh toán") select', 'cash'); await p.click('text=Thanh toán (không in)');
  eq(await db(() => DB.partners.find(x => x.name === 'Nhà hàng Biển Xanh').debt), 390000, 'Khách sỉ nợ 390.000');
  await go('khach-hang'); await p.click('tr:has-text("Biển Xanh") >> text=Thu nợ'); await p.fill('#d-amt', '200.000'); await p.click('text=Xác nhận');
  eq(await db(() => DB.partners.find(x => x.name === 'Nhà hàng Biển Xanh').debt), 190000, 'Còn nợ 190.000');

  console.log('F10 Báo cáo cuối ngày');
  const d = await db(() => { const d = eodData(isoDay(Date.now())); return { sales: d.sales, ret: d.retTotal, n: d.inv.length, cash: d.thu.cash - d.chi.cash, debtIn: d.debtIn }; });
  eq(d.n, 4, '4 hóa đơn còn hiệu lực');
  eq(d.sales, 110000 + 10000 + 594000 + 390000, 'Doanh thu bán = 1.104.000');
  eq(d.ret, 148500, 'Trả hàng 148.500');
  eq(d.debtIn, 200000, 'Thu nợ 200.000');
  eq(d.cash, 110000 + 10000 + 594000 + 200000 - 148500, 'Tiền mặt thực thu = 765.500');
  await go('bao-cao'); await p.click('text=Báo cáo cuối ngày'); ok(await p.isVisible('text=Doanh thu thuần'), 'Mở được báo cáo cuối ngày');
  await p.keyboard.press('Escape');

  console.log('F15 Lãi lỗ theo tháng');
  await go('so-quy'); await p.click('text=+ Phiếu chi'); await p.selectOption('#c-cat', 'Tiền thuê mặt bằng'); await p.fill('#c-amt', '5.000.000');
  const lastM = await db(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); d.setDate(15); return isoDay(d); });
  await p.fill('#c-date', lastM); await p.fill('#c-doc', 'HD thue 2026'); await p.click('.mf >> text=Lưu');
  await p.click('text=+ Phiếu chi'); await p.selectOption('#c-cat', 'Tiền điện'); await p.fill('#c-amt', '800.000'); await p.click('.mf >> text=Lưu');
  await p.click('text=+ Phiếu chi'); await p.selectOption('#c-cat', 'Chủ rút tiền'); await p.fill('#c-amt', '1.000.000'); await p.click('.mf >> text=Lưu');
  await p.click('text=+ Phiếu chi'); await p.selectOption('#c-cat', '__x'); await p.fill('#c-cat-x', 'Tiền mua cây cảnh'); await p.fill('#c-amt', '100.000'); await p.click('.mf >> text=Lưu');
  await p.click('text=+ Phiếu chi');
  ok((await p.$$('#c-cat option')).length > 30 && await p.isVisible('#c-cat') && (await p.textContent('#c-cat')).includes('Tiền mua cây cảnh'), 'Danh sách loại chi đầy đủ, nhớ loại tự thêm');
  await p.click('.mf >> text=Hủy');
  const pl = await db(() => { const n = new Date(); const a = +new Date(n.getFullYear(), n.getMonth(), 1), b = +new Date(n.getFullYear(), n.getMonth() + 1, 1);
    const pa = +new Date(n.getFullYear(), n.getMonth() - 1, 1); const cur = plData(a, b), prev = plData(pa, a), e = eodData(isoDay(Date.now()));
    return { cur, prev, eodNet: e.sales - e.retTotal }; });
  eq(pl.cur.net, pl.eodNet, 'Lãi lỗ tháng này: doanh thu thuần khớp báo cáo cuối ngày');
  eq(pl.cur.exp['Tiền điện'] || 0, 800000, 'Chi tiền điện 800.000 vào tháng này');
  ok(!pl.cur.exp['Chủ rút tiền'], 'Chủ rút tiền không tính vào chi phí');
  eq(pl.cur.exp['Tiền mua cây cảnh'] || 0, 100000, 'Loại chi tự gõ có trong lãi lỗ');
  eq(pl.prev.exp['Tiền thuê mặt bằng'] || 0, 5000000, 'Phiếu chi ghi lùi ngày: tiền thuê vào tháng trước');
  ok(pl.cur.dead > 0, 'Hàng chết (xuất hủy) có trong lãi lỗ');
  eq(pl.cur.profit, pl.cur.gross - pl.cur.dead - pl.cur.adj - pl.cur.expT + pl.cur.other, 'Lợi nhuận ròng = gộp − hàng chết − kiểm kho − chi phí + thu khác');
  await go('bao-cao'); await p.click('text=📈 Lãi lỗ theo tháng');
  ok(await p.isVisible('table.pl >> text=LỢI NHUẬN RÒNG') && (await p.$$('table.pl tr:first-child th')).length === 14, 'Bảng lãi lỗ hiện đủ 12 tháng + cả năm');
  const sumOk = await db(() => { const { cols, tot } = plTable(PL.year); return Math.abs(cols.reduce((s, d) => s + d.profit, 0) - tot.profit) < 1; });
  ok(sumOk, 'Cộng 12 tháng = cả năm');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.mf >> text=Xuất Excel')]);
  ok(/lai-lo-\d{4}\.csv/.test(dl.suggestedFilename()), 'Xuất Excel lãi lỗ');
  await p.click('.mf >> text=Đóng');

  console.log('F16 Bản dự phòng tự động + nhắc sao lưu');
  await p.waitForTimeout(300);
  const snaps = await db(() => new Promise(ok => { const r = indexedDB.open('akpos_snap', 1); r.onsuccess = () => { const q = r.result.transaction('snaps').objectStore('snaps').getAll(); q.onsuccess = () => ok(q.result.map(x => ({ day: x.day, n: x.n }))); }; }));
  ok(snaps.length === 1 && snaps[0].day === await db(() => isoDay(Date.now())), 'Tự tạo 1 bản dự phòng trong ngày');
  // giả lập: có bản dự phòng hôm qua với 1 hóa đơn ít hơn
  const nInv = await db(() => DB.invoices.length);
  await db(() => new Promise(ok => { const r = indexedDB.open('akpos_snap', 1); r.onsuccess = () => { const d = JSON.parse(JSON.stringify(DB)); d.invoices.pop(); const y = isoDay(Date.now() - 864e5);
    const t = r.result.transaction('snaps', 'readwrite'); t.objectStore('snaps').put({ day: y, at: Date.now() - 864e5, n: { products: d.products.length, invoices: d.invoices.length }, data: JSON.stringify(d) }); t.oncomplete = ok; }; }));
  await go('cai-dat'); await p.waitForTimeout(300);
  ok((await p.$$('#snap-list tr')).length === 3, 'Cài đặt liệt kê 2 bản dự phòng');
  await p.click('#snap-list tr:nth-child(3) >> button:has-text("Khôi phục")'); await p.waitForTimeout(200);
  eq(await db(() => DB.invoices.length), nInv - 1, 'Khôi phục bản dự phòng hôm qua');
  await p.waitForTimeout(200); ok(await p.isVisible('#snap-list >> text=Trước lần khôi phục gần nhất'), 'Tự giữ dữ liệu trước khi khôi phục');
  await p.click('#snap-list tr:has-text("Trước lần khôi phục") >> button:has-text("Khôi phục")'); await p.waitForTimeout(300);
  eq(await db(() => DB.invoices.length), nInv, 'Hoàn tác khôi phục: đủ hóa đơn như cũ');
  await db(() => { DB.lastBackup = Date.now() - 5 * 864e5; save(); render(); });
  ok(await p.isVisible('#bkbar >> text=5 ngày chưa sao lưu'), 'Quá 3 ngày chưa sao lưu: hiện nhắc');
  const [bk] = await Promise.all([p.waitForEvent('download'), p.click('#bkbar >> text=Tải file sao lưu')]);
  ok(/saoluu-/.test(bk.suggestedFilename()) && !(await p.isVisible('#bkbar')), 'Bấm tải sao lưu: tải file, tắt nhắc');

  console.log('F11 Nhập hàng hóa từ file Excel (CSV)');
  await go('hang-hoa');
  const csv = '﻿Mã;Tên;Nhóm;ĐVT;Giá vốn;Giá bán;Giá sỉ;Tồn kho\nTOM02;Tôm sú sống;Tôm;kg;380000;500000;460000;15\n;"Bề bề; loại 1";Tôm;kg;200000;280000;;6\n';
  await p.setInputFiles('label:has-text("Nhập từ Excel") input', { name: 'hang.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForTimeout(200);
  eq(await db(() => DB.products.find(x => x.code === 'TOM02').price), 500000, 'Cập nhật giá hàng có sẵn theo mã');
  ok(await db(() => !!DB.products.find(x => x.name === 'Bề bề; loại 1' && x.stock === 6)), 'Thêm hàng mới, đọc đúng ô có dấu ; trong ngoặc kép');

  console.log('F12 Điện thoại: giỏ hàng mở/đóng');
  const mc = await b.newContext({ ...devices['iPhone 13'] }); await seed(mc); const m = await mc.newPage(); m.on('pageerror', e => errs.push('mobile: ' + e.message));
  await m.goto(U); await m.click('text=Bắt đầu bán hàng'); await m.click('.pcard:has-text("Hàu sữa")');
  await m.click('#cart-toggle'); ok(await m.isVisible('text=← Chọn thêm hàng'), 'Mở giỏ có nút quay lại');
  await m.click('text=← Chọn thêm hàng'); ok(await m.isVisible('.pcard >> nth=0'), 'Quay lại lưới hàng');

  console.log('F13 Nâng cấp từ bản cũ giữ nguyên tồn kho và công nợ');
  const old = { v: 1, settings: { name: 'Cửa hàng cũ' }, seq: { HD: 1 }, partners: [{ id: 'k1', type: 'kh', code: 'KH1', name: 'Cô Mai', debt: 150000 }],
    products: [{ id: 'x1', code: 'T1', name: 'Tôm', cat: 'Tôm', unit: 'kg', cost: 100, price: 200, stock: 7.5, active: true }],
    invoices: [{ id: 'i1', code: 'HD000001', date: Date.now(), cust: 'k1', items: [{ pid: 'x1', name: 'Tôm', unit: 'kg', qty: 2.5, price: 200, cost: 100 }], sub: 500, disc: 0, total: 500, paid: 0, given: 0, method: 'cash', debt: 500, status: 'done' }],
    purchases: [], cash: [], checks: [] };
  const o = await b.newPage(); o.on('pageerror', e => errs.push('old: ' + e.message)); o.on('dialog', d => d.accept());
  await o.goto(U); await o.evaluate(d => { localStorage.clear(); localStorage.setItem('akpos_v1', JSON.stringify(d)); }, old); await o.reload();
  eq(await o.evaluate(() => DB.products[0].stock), 7.5, 'Tồn vẫn 7,5 sau nâng cấp');
  eq(await o.evaluate(() => DB.partners[0].debt), 150000, 'Công nợ vẫn 150.000');
  ok(await o.isVisible('#lock >> text=Máy này chưa có tài khoản đăng nhập') && (await o.textContent('#nav')) === '', 'Chưa có tài khoản: bắt buộc cài đặt, không vào thẳng');
  await o.click('summary:has-text("Cửa hàng mới")'); await o.fill('#su-pin-chu', '123456'); await o.fill('#su-pin-nv', '654321'); await o.click('text=Tạo và vào phần mềm');
  ok(!(await o.isVisible('#lock')) && await o.evaluate(() => isOwner()), 'Tạo tài khoản xong vào giao diện chủ');
  await o.evaluate(() => { location.hash = 'hoa-don'; }); await o.click('tr.click'); await o.click('text=Hủy hóa đơn');
  eq(await o.evaluate(() => DB.products[0].stock), 10, 'Hủy hóa đơn cũ: tồn cộng lại 2,5 → 10');
  eq(await o.evaluate(() => DB.partners[0].debt), 149500, 'Hủy hóa đơn cũ: nợ trừ 500');

  console.log('F14 Bảng giá thật của cửa hàng');
  const n = await b.newPage(); n.on('pageerror', e => errs.push('catalog: ' + e.message)); n.on('dialog', d => d.accept());
  await n.goto(U); await n.evaluate(() => { localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('akpos_seeded', '1'); }); await n.reload();
  await n.click('summary:has-text("Cửa hàng mới")'); await n.fill('#su-pin-chu', '123456'); await n.click('text=Tạo và vào phần mềm'); await n.click('text=Bắt đầu bán hàng');
  eq(await n.evaluate(() => DB.products.length), 56, 'Máy mới: nạp đủ 56 mặt hàng');
  eq(await n.evaluate(() => DB.products.find(x => x.name === 'Mực khô VIP').price), 1450000, 'Mực khô VIP 145k/lạng → 1.450.000/kg');
  eq(await n.evaluate(() => DB.products.find(x => x.name === 'Cá bò').price), 250000, 'Cá bò 25k/lạng → 250.000/kg');
  eq(await n.evaluate(() => DB.products.find(x => x.name === 'Nõn tôm khô').price), 950000, 'Nõn tôm khô 95k/lạng → 950.000/kg');
  ok(await n.evaluate(() => !DB.products.some(x => x.unit === 'lạng')), 'Không còn hàng nào tính theo lạng');
  await n.click('.pcard:has-text("Mực khô VIP")'); await n.fill('#w-q', '0,1'); await n.click('text=Thêm vào đơn');
  ok((await n.textContent('.tot')).trim() === '145.000', 'Bán 1 lạng (0,1 kg) mực khô = 145.000');
  // máy đang dùng bản cũ có hàng mẫu, 1 mặt hàng mẫu đã bán
  const legacy = { v: 1, ledger: 1, settings: {}, seq: { HD: 1 }, partners: [], purchases: [], cash: [], checks: [], returns: [],
    products: [{ id: 'o1', code: 'TOM02', name: 'Tôm sú sống', cat: 'Tôm', unit: 'kg', cost: 1, price: 480000, stock0: 5, stock: 5, active: true },
      { id: 'o2', code: 'OC04', name: 'Hàu sữa', cat: 'Ốc', unit: 'con', cost: 1, price: 10000, stock0: 0, stock: 0, active: true },
      { id: 'o3', code: 'RIENG1', name: 'Hàng tự thêm', cat: 'Khác', unit: 'kg', cost: 1, price: 1000, stock0: 0, stock: 0, active: true }],
    invoices: [{ id: 'i1', code: 'HD000001', date: Date.now(), cust: '', items: [{ pid: 'o1', name: 'Tôm sú sống', unit: 'kg', qty: 1, price: 480000, cost: 1 }], sub: 480000, disc: 0, total: 480000, paid: 480000, given: 480000, method: 'cash', debt: 0, status: 'done' }] };
  await n.evaluate(d => { localStorage.clear(); localStorage.setItem('akpos_v1', JSON.stringify(d)); }, legacy); await n.reload();
  const r = await n.evaluate(() => ({ len: DB.products.length, hau: DB.products.some(x => x.id === 'o2'), old: DB.products.find(x => x.id === 'o1'), own: DB.products.some(x => x.code === 'RIENG1'), su: DB.products.find(x => x.code === 'TOM03') }));
  ok(!r.hau, 'Hàng mẫu chưa bán (Hàu sữa) bị xóa');
  ok(r.old && r.old.active === false && r.old.code === 'TOM02-CU' && r.old.stock === 4, 'Hàng mẫu đã bán giữ lại, ngừng bán, tồn vẫn đúng (5 − 1 = 4)');
  ok(r.own, 'Hàng chủ cửa hàng tự thêm được giữ nguyên');
  ok(r.su && r.su.name === 'Tôm sú' && r.su.price === 450000, 'Có Tôm sú 450.000 mới');
  eq(r.len, 58, '56 mặt hàng mới + 1 hàng cũ đã bán + 1 hàng tự thêm');
  await n.reload(); eq(await n.evaluate(() => DB.products.length), 58, 'Mở lại không bị thêm trùng');

  const v2 = { v: 1, ledger: 1, catalogVer: 2, settings: {}, seq: {}, partners: [], purchases: [], cash: [], checks: [], returns: [], invoices: [],
    products: [{ id: 'seed-TOM03', code: 'TOM03', name: 'Tôm sú', cat: 'Tôm bơi', unit: 'kg', cost: 0, price: 460000, stock0: 0, stock: 0, active: true }] };
  await n.evaluate(d => { localStorage.clear(); localStorage.setItem('akpos_v1', JSON.stringify(d)); }, v2); await n.reload();
  const t4 = await n.evaluate(() => ({ len: DB.products.length, the: DB.products.find(x => x.code === 'TOM04'), su: DB.products.find(x => x.code === 'TOM03').price }));
  ok(t4.len === 2 && t4.the && t4.the.name === 'Tôm thẻ' && t4.the.price === 300000 && t4.the.cat === 'Tôm bơi', 'Máy đang dùng: tự thêm Tôm thẻ 300.000/kg vào nhóm Tôm bơi');
  eq(t4.su, 460000, 'Không đụng tới giá chủ cửa hàng đã sửa');

  console.log('F17 Bán hàng bằng giọng nói');
  const vc = await b.newContext({ viewport: { width: 1280, height: 800 } }); await seed(vc);
  await vc.addInitScript(() => {
    window.__say = '';
    window.webkitSpeechRecognition = class { start() { setTimeout(() => { const said = window.__say; if (said) this.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: true })] }); else this.onerror({ error: 'no-speech' }); this.onend(); }, 30); } stop() { } abort() { } };
    window.SpeechRecognition = window.webkitSpeechRecognition;
  });
  const v = await vc.newPage(); v.on('pageerror', e => errs.push('voice: ' + e.message));
  await v.goto(U); await v.click('text=Bắt đầu bán hàng');
  const vp = await v.evaluate(() => { const r = VoiceParse.parse('cho anh tôm sú hai cân rưỡi, 5 lạng ngao trắng và mười con hàu sữa', DB.products, UNITS_WEIGHT); return r.lines.map(l => [l.cands[0].name, VoiceParse.toUnit(l.q, l.cands[0].unit, UNITS_WEIGHT)]); });
  ok(JSON.stringify(vp) === JSON.stringify([['Tôm sú sống', 2.5], ['Ngao trắng', 0.5], ['Hàu sữa', 10]]), 'Hiểu câu: tôm sú 2,5 kg; 5 lạng ngao = 0,5 kg; 10 con hàu (' + JSON.stringify(vp) + ')');
  eq(await v.evaluate(() => VoiceParse.toUnit(VoiceParse.parse('cua thịt 1 cân 2', DB.products).lines[0].q, 'kg', UNITS_WEIGHT)), 1.2, '“1 cân 2” = 1,2 kg');
  await v.evaluate(() => window.__say = 'tôm sú hai cân rưỡi ngao trắng 3 cân');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300);
  ok((await v.textContent('#vc-go')).includes('(3)') && await v.evaluate(() => POS.cart.length === 0), 'Nghe rõ: hiện kết quả và đếm ngược 3 giây, chưa thêm ngay');
  await v.waitForTimeout(3300);
  const c1 = await v.evaluate(() => POS.cart.map(l => [l.name, l.qty]));
  ok(JSON.stringify(c1) === JSON.stringify([['Tôm sú sống', 2.5], ['Ngao trắng', 3]]), 'Hết đếm ngược: tự cho vào đơn (' + JSON.stringify(c1) + ')');
  await v.evaluate(() => window.__say = 'tôm sú 1 cân');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300); await v.click('#vc-rows input'); await v.waitForTimeout(3300);
  ok(await v.isVisible('#vc-go') && await v.evaluate(() => POS.cart.length === 2), 'Bấm vào bảng để sửa: dừng đếm ngược, không tự thêm');
  await v.click('text=Hủy');
  await v.evaluate(() => window.__say = 'ốc hương với 2 con tôm càng xanh');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300);
  ok(await v.isVisible('#vc-rows'), 'Thiếu số cân: hiện bảng để kiểm tra trước khi thêm');
  await v.click('text=Thêm vào đơn'); eq(await v.evaluate(() => POS.cart.length), 2, 'Chưa nhập số cân thì chưa thêm');
  const qi = v.locator('#vc-rows input'); await qi.nth(0).fill('1,2'); await qi.nth(1).fill('0,8');
  await v.click('text=Thêm vào đơn'); await v.waitForTimeout(100);
  const c2 = await v.evaluate(() => POS.cart.slice(2).map(l => [l.name, l.qty]));
  ok(JSON.stringify(c2) === JSON.stringify([['Ốc hương', 1.2], ['Tôm càng xanh', 0.8]]), 'Sửa số cân trong bảng rồi thêm vào đơn (' + JSON.stringify(c2) + ')');
  console.log('    — nhiều đơn bằng giọng nói');
  await v.evaluate(() => { POS.cart = []; POS.tabs = [blankOrder(1)]; POS.cur = 0; POS.no = 1; drawCart(); window.__say = 'đơn 1 ngao trắng nửa cân, đơn 2 1 cân, đơn mới hai con hàu sữa'; });
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300);
  ok((await v.textContent('#vc-rows')).includes('Đơn 2') && (await v.textContent('#vc-rows')).includes('Đơn 3'), 'Bảng chia theo Đơn 1 / Đơn 2 / Đơn 3');
  await v.click('#vc-go'); await v.waitForTimeout(200);
  const ords = await v.evaluate(() => { persistDrafts(); return POS.tabs.map(t => [t.no, t.cart.map(l => l.name + ' ' + l.qty).join(',')]); });
  ok(JSON.stringify(ords) === JSON.stringify([[1, 'Ngao trắng 0.5'], [2, 'Ngao trắng 1'], [3, 'Hàu sữa 2']]), '“đơn 2 1 cân” = cùng món vừa nói; “đơn mới” mở Đơn 3 (' + JSON.stringify(ords) + ')');
  const vInv = await v.evaluate(() => DB.invoices.length);
  await v.evaluate(() => window.__say = 'thanh toán đơn 1');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300);
  ok((await v.textContent('#vc-rows')).includes('Thanh toán đơn 1') && (await v.textContent('#vc-go')).includes('Làm ngay'), 'Lệnh “thanh toán đơn 1”: hiện để xác nhận');
  await v.waitForTimeout(3300);
  const af = await v.evaluate(() => ({ n: DB.invoices.length, last: DB.invoices[DB.invoices.length - 1].items.map(l => l.name + ' ' + l.qty).join(','), tabs: POS.tabs.map((t, i) => tabNo(i)) }));
  ok(af.n === vInv + 1 && af.last === 'Ngao trắng 0.5' && JSON.stringify(af.tabs) === '[2,3]', 'Thanh toán đúng đơn 1; Đơn 2, Đơn 3 giữ nguyên số (' + JSON.stringify(af) + ')');
  await v.evaluate(() => window.__say = 'thanh toán đơn 7');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300); await v.click('#vc-go'); await v.waitForTimeout(200);
  ok(await v.evaluate(() => !POS.tabs.some((x, i) => tabNo(i) === 7)) && (await v.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|'))).includes('đơn 7 không có'), 'Thanh toán đơn không tồn tại: báo rõ, không mở đơn trống');
  await v.evaluate(() => window.__say = 'thanh toán đơn hàng số ba chuyển khoản');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300); await v.click('#vc-go'); await v.waitForTimeout(300);
  const b3 = await v.evaluate(() => DB.invoices[DB.invoices.length - 1]);
  ok(b3.items[0].name === 'Hàu sữa' && b3.method === 'bank', 'Thanh toán đơn 3 bằng chuyển khoản');
  await v.evaluate(() => closeModal());
  ok(await v.evaluate(() => { resetPOS(); return POS.method === 'bank' && blankOrder().method === 'bank'; }), 'Đơn mới mặc định Chuyển khoản');
  ok(await v.evaluate(() => { const d = DB.drafts; DB.drafts = { cur: 0, tabs: [{ ...blankOrder(1), method: 'cash' }] }; loadDrafts(); const r = POS.method; DB.drafts = d; return r === 'bank'; }), 'Đơn trống lưu từ bản cũ cũng chuyển sang mặc định mới');
  await v.evaluate(() => { const x = DB.products.find(q => q.name === 'Ngao trắng'); addToCart(x.id, 1); drawCart(); window.__say = 'thanh toán tiền mặt'; });
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300); await v.click('#vc-go'); await v.waitForTimeout(300);
  ok(await v.evaluate(() => DB.invoices[DB.invoices.length - 1].method === 'cash' && POS.method === 'bank'), 'Nói “thanh toán tiền mặt”: ghi tiền mặt, đơn sau lại là chuyển khoản');
  const tn = await v.evaluate(() => { POS.tabs = [blankOrder(1)]; POS.cur = 0; Object.assign(POS, blankOrder(1)); newTab(); newTab(); const a = POS.tabs.map((t, i) => tabNo(i)).join(','); closeTab(0); closeTab(0); const b = POS.tabs.map((t, i) => tabNo(i)).join(','); newTab(); return [a, b, POS.tabs.map((t, i) => tabNo(i)).join(',')]; });
  ok(JSON.stringify(tn) === '["1,2,3","1","1,2"]', 'Đóng Đơn 1, Đơn 2: đơn còn lại (trống) thành Đơn 1, mở thêm là Đơn 2 (' + JSON.stringify(tn) + ')');
  await v.evaluate(() => window.__say = '');
  await v.click('button:has-text("🎤 Nói")'); await v.waitForTimeout(300);
  ok((await v.textContent('.modal')).includes('Không nghe rõ'), 'Không nghe thấy gì: báo nói lại');
  await vc.close();

  console.log('F18 Mã hàng 01, 02, 03…');
  await go('hang-hoa'); await p.click('text=Đánh mã 01, 02…'); await p.waitForTimeout(100);
  const rc = await db(() => { const act = DB.products.filter(x => x.active !== false); const ord = posGroups(act).flatMap(g => g[1]); return { first: ord[0].code, codes: DB.products.map(x => x.code), uniq: new Set(DB.products.map(x => x.code)).size, n: DB.products.length, nm5: ord[4].name }; });
  ok(rc.first === '01' && rc.uniq === rc.n && rc.codes.every(c => /^\d{2,}$/.test(c)), 'Đánh mã theo thứ tự màn hình bán hàng, không trùng (' + rc.codes.slice(0, 5).join(',') + '…)');
  await go('ban-hang'); await p.waitForTimeout(100);
  ok(await p.isVisible('.pcard .pcode:text-is("01")'), 'Ô hàng ở màn hình bán hiện mã 01');
  const before18 = await db(() => POS.cart.length);
  await p.fill('#pos-q', '5'); await p.press('#pos-q', 'Enter'); await p.waitForTimeout(100);
  const w18 = await p.isVisible('#w-q'); if (w18) { await p.fill('#w-q', '1'); await p.click('text=Thêm vào đơn'); }
  ok(await db(() => POS.cart.length) === before18 + 1 && (await db(() => POS.cart[POS.cart.length - 1].name)) === rc.nm5, 'Gõ 5 + Enter: thêm đúng hàng mã 05');
  const v18 = await db(() => VoiceParse.parse('mã 5 hai cân', DB.products, UNITS_WEIGHT).lines.map(l => l.cands[0].name + ' ' + l.q.v).join());
  ok(v18 === rc.nm5 + ' 2', 'Nói “mã 5 hai cân”: đúng hàng mã 05, 2 kg (' + v18 + ')');
  await db(() => { POS.cart = []; drawCart(); });
  await go('hang-hoa'); await p.click('text=+ Thêm hàng'); await p.fill('#p-name', 'Hàng thử mã'); await p.fill('#p-price', '1000'); await p.click('.mf >> text=Lưu');
  const c18 = await db(() => DB.products.find(x => x.name === 'Hàng thử mã').code);
  ok(c18 === String(rc.n + 1).padStart(2, '0'), 'Hàng mới tự lấy mã số tiếp theo (' + c18 + ')');

  ok(errs.length === 0, 'Không có lỗi JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

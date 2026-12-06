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
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} (được ${a}, cần ${b})`);

(async () => {
  await new Promise(r => srv.listen(0, r)); const U = `http://localhost:${srv.address().port}/index.html`;
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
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
  await p.click('text=Thanh toán (không in)');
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
  await p.click('text=Thanh toán (không in)');
  eq(await db(() => POS.tabs.length), 1, 'Thanh toán xong đơn 1 thì đóng tab, còn đơn hàu');
  eq(await db(() => POS.cart.length), 1, 'Đơn còn lại đang mở');
  await p.click('text=Thanh toán (không in)');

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
  await p.click('text=Thanh toán (không in)');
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
  await p.click('text=Thanh toán (không in)');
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

  console.log('F11 Nhập hàng hóa từ file Excel (CSV)');
  await go('hang-hoa');
  const csv = '﻿Mã;Tên;Nhóm;ĐVT;Giá vốn;Giá bán;Giá sỉ;Tồn kho\nTOM02;Tôm sú sống;Tôm;kg;380000;500000;460000;15\n;"Bề bề; loại 1";Tôm;kg;200000;280000;;6\n';
  await p.setInputFiles('label:has-text("Nhập từ Excel") input', { name: 'hang.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForTimeout(200);
  eq(await db(() => DB.products.find(x => x.code === 'TOM02').price), 500000, 'Cập nhật giá hàng có sẵn theo mã');
  ok(await db(() => !!DB.products.find(x => x.name === 'Bề bề; loại 1' && x.stock === 6)), 'Thêm hàng mới, đọc đúng ô có dấu ; trong ngoặc kép');

  console.log('F12 Điện thoại: giỏ hàng mở/đóng');
  const m = await b.newPage({ ...devices['iPhone 13'] }); m.on('pageerror', e => errs.push('mobile: ' + e.message));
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
  await o.evaluate(() => { location.hash = 'hoa-don'; }); await o.click('tr.click'); await o.click('text=Hủy hóa đơn');
  eq(await o.evaluate(() => DB.products[0].stock), 10, 'Hủy hóa đơn cũ: tồn cộng lại 2,5 → 10');
  eq(await o.evaluate(() => DB.partners[0].debt), 149500, 'Hủy hóa đơn cũ: nợ trừ 500');

  ok(errs.length === 0, 'Không có lỗi JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// Kiểm thử màn hình QR cho khách (KV99) bằng cổng COM giả: ảnh gửi đi được giải mã lại như điện thoại quét.
// NODE_PATH=<nơi cài jsdom, @napi-rs/canvas, jsqr, vietnam-qr-pay> node pos/tests/man-qr.test.cjs [thư mục lưu ảnh]
const { JSDOM, VirtualConsole } = require('jsdom'), fs = require('fs'), path = require('path');
const NC = require('@napi-rs/canvas'), jsQR = require('jsqr').default || require('jsqr'), { QRPay } = require('vietnam-qr-pay');
const OUT = process.argv[2], HTML = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, x) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗', m + (c ? '' : ' → ' + JSON.stringify(x))); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, { được: a, cần: b });
const wait = ms => new Promise(r => setTimeout(r, ms)), FRAME = 320 * 480 * 2;
const until = async (f, ms = 6000) => { for (let t = 0; t < ms; t += 25) { if (f()) return true; await wait(25); } return false; };
const P = (code, name, price) => ({ id: code, code, name, cat: 'X', unit: 'con', cost: 0, price, price2: 0, stock0: 0, stock: 100, barcode: '', active: true });
const ACC = '123456789';
const FX = { v: 1, ledger: 1, catalogVer: 99, firstRun: false, settings: { name: 'HẢI SẢN THỬ', bankBin: 'vpbank', bankAcc: ACC, bankName: 'HKD Chợ Hải Sản Anh Khoa' }, seq: {}, partners: [], invoices: [], purchases: [], cash: [], checks: [], returns: [],
  staff: [{ id: 'chu', name: 'Chu', role: 'chu', pin: '61c2ef97', active: true }], products: [P('A', 'Tôm', 150000), P('B', 'Hàu', 45500)] };

// Màn giả: đếm byte như màn thật, giữ ảnh cuối. mode: ok | hang (không nhận) | held (cổng bị giữ) | cham (mỗi ảnh ~1 giây)
class Dev {
  constructor(mode) { this.mode = mode; this.buf = []; this.n = 0; this.frames = []; this.opens = 0; this.writes = 0; this.isOpen = false; this.w = null; }
  getInfo() { return { usbVendorId: 0x483, usbProductId: 0x5740 }; }
  async open(o) { this.opts = o; if (this.isOpen) throw new Error('already open'); if (this.mode === 'held') throw new Error('Failed to open serial port.'); this.isOpen = true; this.opens++; this.buf = []; this.n = 0; }
  get writable() {
    if (!this.isOpen) return null; if (this.w) return this.w; const me = this;
    return this.w = new WritableStream({
      async write(c) { me.writes++; if (me.mode === 'hang') return new Promise(() => { }); if (!me.isOpen) throw Object.assign(new Error('device lost'), { name: 'NetworkError' });
        if (me.mode === 'cham') await wait(13); me.buf.push(Buffer.from(c)); me.n += c.length; if (me.n >= FRAME) { const b = Buffer.concat(me.buf); me.frames.push(b.subarray(0, FRAME)); me.buf = [b.subarray(FRAME)]; me.n -= FRAME; } },
      close() { me.w = null; }, abort() { me.w = null; } });
  }
  async close() { this.isOpen = false; this.w = null; }
  img(i = this.frames.length - 1) { const f = this.frames[i], d = new Uint8ClampedArray(320 * 480 * 4); for (let k = 0; k < 320 * 480; k++) { const o = (479 - (k / 320 | 0)) * 320 + k % 320; d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = f[o * 2]; d[k * 4 + 3] = 255; } return d; } // màn thật vẽ hàng dưới cùng trước
  // Ô vuông định vị ở bốn góc của mã: đúng chiều thì có ở trên trái, trên phải, dưới trái (jsQR đọc được cả mã bị lật nên phải xem riêng).
  corners() { const d = this.img(), k = (x, y) => !d[(y * 320 + x) * 4]; let x0 = 320, x1 = 0, y0 = 480, y1 = 0; for (let y = 0; y < 318; y++) for (let x = 0; x < 320; x++) if (k(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    let m = 0; while (k(x0 + m, y0)) m++; const at = (X, Y) => { for (let i = 0; i < m; i++) if (!k(X + i, Y) || !k(X + i, Y + m - 1) || !k(X, Y + i) || !k(X + m - 1, Y + i)) return 0; return 1; };
    return [at(x0, y0), at(x1 - m + 1, y0), at(x0, y1 - m + 1), at(x1 - m + 1, y1 - m + 1)]; }
  read(i) { if (!this.frames.length) return 'chưa có ảnh'; const r = jsQR(this.img(i), 320, 480); return r ? r.data : ''; }
  save(name) { if (!OUT) return; const c = NC.createCanvas(320, 480), g = c.getContext('2d'); g.putImageData(new NC.ImageData(this.img(), 320, 480), 0, 0); fs.writeFileSync(path.join(OUT, name), c.toBuffer('image/png')); }
}
const amountOf = q => { const m = /5303704(54)(\d\d)(\d+)5802VN/.exec(q); return m ? +m[3].slice(0, +m[2]) : q; };

async function page(mode, { paired = true, saved = true, settings = {}, giu } = {}) {
  const dev = new Dev(mode), L = {}, calls = { getPorts: 0, requestPort: 0, print: 0 }, errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errs.push(e.message); });
  const st = { present: paired };
  const w = new JSDOM(giu ? HTML.replace('HOLD = 120000', 'HOLD = ' + giu) : HTML, { runScripts: 'dangerously', url: 'http://localhost/index.html#ban-hang', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.localStorage.setItem('akpos_v1', JSON.stringify({ ...FX, settings: { ...FX.settings, ...settings } })); w.sessionStorage.setItem('akpos_user', 'chu'); if (saved) w.localStorage.setItem('akpos_manqr', '1');
    w.confirm = () => true; w.alert = m => errs.push('alert ' + m); w.print = () => { calls.print++; }; w.scrollTo = () => { }; w.matchMedia = () => ({ matches: false, addListener() { }, addEventListener() { } }); w.fetch = () => Promise.reject(new Error('no net'));
    w.Image = NC.Image; const ce = w.document.createElement.bind(w.document); w.document.createElement = (t, o) => t === 'canvas' ? NC.createCanvas(1, 1) : ce(t, o);
    w.navigator.serial = { getPorts: async () => { calls.getPorts++; return st.present ? [dev] : []; }, requestPort: async o => { calls.requestPort++; calls.filters = o.filters; st.present = true; return dev; }, addEventListener: (n, f) => { L[n] = f; } };
  } }).window;
  const ev = c => w.eval(c), add = (id, n = 1) => ev(`addToCart('${id}',${n})`);
  await wait(150);
  return { w, dev, L, calls, errs, st, ev, add, $: s => w.document.querySelector(s), J: c => JSON.parse(ev(`JSON.stringify(${c})`)) };
}

(async () => {
  const jobs = [
    async () => { const g = await page('ok', { saved: false }); console.log('Nội dung mã');
      for (const [a, i] of [[150000, 'HAI SAN THU'], [1680000, 'HDB000231'], [1000, 'X'], [98765000, 'HAI SAN ANH KHOA TAY MO HN']]) { const t = i.slice(0, 25).trim(); eq(g.ev(`QRMAN.vietqr('970432','${ACC}',${a},'${t}')`), QRPay.initVietQR({ bankBin: '970432', bankNumber: ACC, amount: String(a), purpose: t }).build(), 'trùng thư viện VietQR: ' + a); }
      eq(['VPB', 'vpbank', 'MB', 'ICB', 'Vietcombank', '970432', 'lạ'].map(c => g.ev(`QRMAN.bin('${c}')`)), ['970432', '970432', '970422', '970415', '970436', '970432', ''], 'mã ngân hàng');
      console.log('Máy không cài màn QR'); g.add('A'); await wait(900); g.ev('checkout(true)'); await wait(300);
      eq([g.calls.getPorts, g.dev.opens, g.J('DB.invoices.length'), g.$('#qrman-b').innerHTML], [0, 0, 1, ''], 'không đụng cổng COM, không hiện nút'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('ok', { paired: false, saved: false }); console.log('Nối lần đầu và bán hàng');
      g.ev("location.hash='cai-dat'"); await wait(100); ok(g.$('#qrman-box').textContent.includes('Nối màn QR'), 'Cài đặt có nút nối'); g.$('#qrman-box button').click(); await until(() => g.dev.frames.length === 1);
      eq([g.calls.requestPort, g.calls.filters, g.dev.opts.baudRate, g.dev.read()], [1, [{ usbVendorId: 0x483, usbProductId: 0x5740 }], 921600, ''], 'chọn cổng, hiện màn chào'); ok(g.$('#qrman-box').textContent.includes('Đã nối'), 'báo Đã nối'); g.dev.save('chao.png');
      g.ev("location.hash='ban-hang'"); await wait(100); g.add('A'); await wait(300); g.add('A'); await wait(900); eq([g.dev.frames.length, g.dev.read()], [1, ''], 'đang bấm món: màn để logo, không gửi gì');
      const last = () => g.J('DB.invoices[DB.invoices.length-1].code'), sell = async a => { const n = g.dev.frames.length; g.ev('checkout(true)'); await until(() => g.dev.frames.length > n); await wait(400); eq([amountOf(g.dev.read()), g.dev.read().includes(last()), g.dev.frames.length], [a, true, n + 1], 'thanh toán và in: hiện mã ' + a + ' của đơn vừa chốt'); };
      g.ev('checkout(true)'); const im = g.$('#rc-qr'); if (im) im.dispatchEvent(new g.w.Event('load')); await until(() => g.dev.frames.length === 2); await wait(700);
      eq(g.dev.read(), QRPay.initVietQR({ bankBin: '970432', bankNumber: ACC, amount: '300000', purpose: last() }).build(), 'thanh toán và in: quét ra đúng 300.000 và số hóa đơn'); g.dev.save('ma-300.png');
      eq(g.dev.corners(), [1, 1, 1, 0], 'mã đúng chiều trên màn, không lộn đầu'); eq([g.J('DB.invoices.length'), g.calls.print, g.dev.frames.length], [1, 1, 2], 'in một lần, gửi đúng một ảnh');
      g.ev('drawCart()'); await wait(800); eq(g.dev.frames.length, 2, 'chưa làm đơn mới thì mã đứng yên');
      g.add('B'); await until(() => g.dev.read() === ''); eq([g.dev.read(), g.dev.frames.length], ['', 3], 'bấm món đầu tiên cho đơn sau: về logo'); await sell(45000);
      g.add('A'); g.ev("POS.method='cash';drawCart()"); await wait(500); g.ev('checkout(true)'); await wait(700); eq([g.dev.read(), g.J('DB.invoices.length')], ['', 3], 'đơn tiền mặt: giữ logo');
      g.add('B'); g.ev('checkout(false)'); await until(() => g.dev.read().includes(last())); eq(amountOf(g.dev.read()), 45000, 'thanh toán không in: cũng hiện mã'); await wait(500); let n = g.dev.frames.length; g.ev('closeModal()'); await wait(500); eq([g.dev.frames.length, amountOf(g.dev.read())], [n, 45000], 'đóng khung QR trên máy: mã vẫn nằm lại');
      g.add('A'); g.ev('showQR(150000)'); await until(() => amountOf(g.dev.read()) === 150000); eq(amountOf(g.dev.read()), 150000, 'nút QR trong đơn: hiện mã khi khách trả trước'); g.ev('closeModal()'); await until(() => g.dev.read() === ''); eq(g.dev.read(), '', 'đóng khung: về logo');
      g.ev('resetPOS();drawCart()'); await wait(300);
      console.log('Hai đơn cùng lúc'); g.add('A'); g.ev('newTab()'); g.add('B', 2); g.ev('switchTab(0)'); await sell(150000); eq(g.J('POS.cart.length'), 1, 'đơn 2 đang mở mà khách 1 vẫn quét được'); g.add('B'); await until(() => g.dev.read() === ''); eq(g.dev.read(), '', 'bấm món cho đơn 2: về logo'); await sell(136000);
      g.ev('logout()'); await until(() => g.dev.read() === ''); eq(g.dev.read(), '', 'đăng xuất: xóa mã'); eq([g.dev.n, g.errs], [0, []], 'mọi ảnh đủ byte, không lỗi trang'); },
    async () => { const c = NC.createCanvas(384, 237), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 384, 237); x.fillStyle = '#000'; x.fillRect(100, 60, 184, 117);
      const lg = process.argv[3] ? 'data:image/png;base64,' + fs.readFileSync(process.argv[3]).toString('base64') : c.toDataURL('image/png');
      const g = await page('ok', { settings: { logo: lg } }); await until(() => g.dev.frames.length === 1); const d = g.dev.img(); let den = 0; for (let y = 90; y < 320; y++) for (let k = 0; k < 320; k++) if (!d[(y * 320 + k) * 4]) den++;
      console.log('Màn chào có logo'); ok(den > 3000, 'logo được vẽ', den); g.dev.save('chao-logo.png'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('cham'); console.log('Bấm liên tục khi màn nhận chậm'); await until(() => g.dev.frames.length === 1);
      g.add('A'); g.ev('checkout(true)'); for (let i = 0; i < 12; i++) { g.add('B'); await wait(60); } const want = g.J('cartTotals().total'); g.ev('checkout(true)'); await until(() => amountOf(g.dev.read()) === want, 9000);
      eq(amountOf(g.dev.read()), want, 'ảnh cuối đúng số tiền cuối'); ok(g.dev.frames.length <= 4, 'không gửi dồn ảnh', g.dev.frames.length);
      await wait(600); g.add('A'); await wait(200); g.dev.isOpen = false; g.st.present = false; g.L.disconnect({ target: g.dev }); await wait(100);
      console.log('Rút dây giữa chừng'); ok(g.$('#qrman-b').textContent.includes('Màn QR mất nối'), 'hiện nút nối lại'); let t = Date.now(); g.ev('checkout(true)'); t = Date.now() - t; ok(t < 400 && g.J('DB.invoices.length') === 3, 'vẫn chốt đơn ngay', t);
      g.dev.w = null; g.st.present = true; g.L.connect({}); const n = g.dev.frames.length; await until(() => g.dev.frames.length > n, 5000); eq([g.dev.read().includes(g.J('DB.invoices[2].code')), g.$('#qrman-b').innerHTML], [true, ''], 'cắm lại: tự nối, hiện mã đơn vừa chốt, nút biến mất'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('cham'); console.log('Thêm món rồi bấm in liền, hộp thoại in làm trang đứng 1,5 giây'); await until(() => g.dev.frames.length === 1);
      g.w.print = () => { g.calls.print++; for (const t = Date.now(); Date.now() - t < 1500;); }; g.add('A'); g.ev('checkout(true)'); await wait(200); g.$('#rc-qr').dispatchEvent(new g.w.Event('load'));
      await until(() => amountOf(g.dev.read()) === 150000, 9000); await wait(1500); eq([amountOf(g.dev.read()), g.dev.read().includes(g.J('DB.invoices[0].code')), g.calls.print, g.dev.n], [150000, true, 1, 0], 'mã hiện đủ và nằm lại'); eq(g.ev('QRMAN.state'), 'on', 'không bị coi là lỗi'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('cham'); console.log('Bán nhanh: thêm một món, 1 giây sau bấm in'); await until(() => g.dev.frames.length === 1); await wait(400);
      g.add('A'); await wait(500); let t = Date.now(); g.ev('checkout(true)'); await until(() => g.dev.writes > 75); t = Date.now() - t; ok(t < 400, 'bấm in là gửi mã ngay', t); await wait(3000);
      eq([amountOf(g.dev.read()), g.dev.frames.map((f, i) => amountOf(g.dev.read(i)) || 'logo')], [150000, ['logo', 150000]], 'không có tấm logo nào chen vào sau khi in');
      g.add('B'); await wait(300); g.ev('checkout(true)'); await until(() => amountOf(g.dev.read()) === 45000, 9000); eq(amountOf(g.dev.read()), 45000, 'đơn sau bấm in khi logo còn đang gửi: vẫn ra mã'); ok(g.J('QRMAN.log').length > 3, 'có nhật ký'); },
    async () => { const g = await page('ok', { giu: 2500 }); console.log('Hết giờ giữ mã (thử với 2,5 giây thay cho 2 phút)'); ok(/HOLD = 120000,/.test(HTML), 'trong app là 120 giây'); await until(() => g.dev.frames.length === 1);
      g.add('A'); g.ev('checkout(true)'); await until(() => g.dev.frames.length === 2); await wait(1500); eq(amountOf(g.dev.read()), 150000, 'chưa hết giờ: còn mã'); g.add('B'); g.ev('checkout(true)'); await wait(1600); eq(amountOf(g.dev.read()), 45000, 'đơn sau chốt: mã mới, tính lại giờ'); await wait(1500); eq(g.dev.read(), '', 'hết giờ: tự về logo'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('hang'); console.log('Màn treo'); g.add('A'); await wait(1500); let t = Date.now(); g.ev('checkout(true)'); t = Date.now() - t; g.$('#rc-qr').dispatchEvent(new g.w.Event('load')); await wait(600);
      ok(t < 400, 'chốt đơn không chờ màn', t); eq([g.J('DB.invoices.length'), g.calls.print], [1, 1], 'hóa đơn và in bình thường'); await until(() => g.ev('QRMAN.state') === 'err', 20000); eq(g.ev('QRMAN.state'), 'err', 'sau 15 giây báo lỗi màn'); eq(g.errs, [], 'không lỗi trang'); },
    async () => { const g = await page('held'); console.log('Cổng bị cửa sổ khác giữ'); await wait(300); ok(g.$('#qrman-b').textContent.includes('mất nối'), 'hiện nút nối lại'); g.add('A'); g.ev('checkout(true)'); await wait(300); eq([g.J('DB.invoices.length'), g.errs], [1, []], 'vẫn bán được');
      g.dev.mode = 'ok'; g.$('#qrman-b button').click(); await until(() => g.dev.frames.length === 1); eq([g.calls.requestPort, g.dev.frames.length], [0, 1], 'bấm nối lại: không phải chọn cổng lần nữa'); },
  ];
  await Promise.all(jobs.map(j => j().catch(e => ok(false, 'hỏng giữa chừng', e.stack))));
  console.log(`\n${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
})();

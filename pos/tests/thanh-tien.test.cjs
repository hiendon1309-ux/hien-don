// Kiểm thử ô "Thành tiền" (khung nhập cân và dòng trong đơn): gõ bàn phím, bộ gõ tiếng Việt, phím trên màn hình, tính theo nghìn.
// Chạy trong jsdom với dữ liệu giả, không gọi ra mạng. NODE_PATH=<nơi cài jsdom> node pos/tests/thanh-tien.test.cjs [đường dẫn index.html khác]
const { JSDOM, VirtualConsole } = require('jsdom'), fs = require('fs'), path = require('path');
const FILE = process.argv[2] || path.join(__dirname, '../index.html');
let pass = 0, fail = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? pass++ : fail++; console.log(ok ? '  ✓' : '  ✗', m + (ok ? '' : ` (được ${JSON.stringify(a)}, cần ${JSON.stringify(b)})`)); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const P = (code, name, unit, price, price2 = 0) => ({ id: code, code, name, cat: 'X', unit, cost: 0, price, price2, stock0: 0, stock: 100, barcode: '', active: true });
const FX = { v: 1, ledger: 1, catalogVer: 99, firstRun: false, settings: { name: 'Test' }, seq: {}, partners: [], invoices: [], purchases: [], cash: [], checks: [], returns: [],
  staff: [{ id: 'chu', name: 'Chu', role: 'chu', pin: '61c2ef97', active: true }, { id: 'nv', name: 'Nhân viên', role: 'nv', pin: 'x', active: true }], products: [P('A', 'Tôm thẻ', 'kg', 300000), P('B', 'Ghẹ to', 'kg', 580000), P('D', 'Hàu', 'con', 10000), P('N', 'Ngao trắng', 'kg', 30000)] };

(async () => {
  const errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errs.push(e.message); });
  const w = new JSDOM(fs.readFileSync(FILE, 'utf8'), { runScripts: 'dangerously', url: 'http://localhost/index.html#ban-hang', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.localStorage.setItem('akpos_v1', JSON.stringify(FX)); w.sessionStorage.setItem('akpos_user', 'chu');
    w.confirm = () => true; w.alert = () => {}; w.print = () => {}; w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} }); w.fetch = () => Promise.reject(new Error('no net'));
  } }).window;
  await wait(200);
  const d = w.document, $ = s => d.querySelector(s), ev = c => w.eval(c), J = c => JSON.parse(ev(`JSON.stringify(${c})`));
  // Bộ gõ giả: đang ghép chữ mà trang ghi lại đúng ô đó thì bộ gõ bị ngắt, các phím sau không vào nữa (đúng triệu chứng cửa hàng gặp).
  const desc = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value'); let ime = null, rewrites = 0;
  Object.defineProperty(w.HTMLInputElement.prototype, 'value', { configurable: true, get: desc.get, set(v) { if (ime && ime.el === this) { rewrites++; ime.dead = true; } desc.set.call(this, v); } });
  const put = (el, t, a, b) => { const v = desc.get.call(el); desc.set.call(el, v.slice(0, a) + t + v.slice(b)); el.setSelectionRange(a + t.length, a + t.length); el._ed = true; el.dispatchEvent(new w.InputEvent('input', { bubbles: true, isComposing: !!ime })); };
  // Một phím trên bàn phím thật: đi vào chỗ đang có con trỏ.
  const key = k => {
    const el = d.activeElement, e = new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e);
    if (e.defaultPrevented) return;
    if (el.tagName === 'BUTTON') { if (k === 'Enter' || k === ' ') el.click(); return; }
    if (el.tagName !== 'INPUT' || (ime && ime.dead)) return;
    if (k === 'Enter') { if (el._ed && el.isConnected) { el._ed = false; el.dispatchEvent(new w.Event('change', { bubbles: true })); } return; }
    const a = el.selectionStart, b = el.selectionEnd;
    if (k === 'Backspace') { if (b) put(el, '', a === b ? a - 1 : a, b); } else if (k.length === 1) put(el, k, a, b);
  };
  const keys = s => { for (const c of s) key(c); }, back = n => { while (n--) key('Backspace'); };
  const imeKeys = s => { const el = d.activeElement; el.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Process', keyCode: 229, bubbles: true })); ime = { el, dead: false }; el.dispatchEvent(new w.CompositionEvent('compositionstart', { bubbles: true })); keys(s); el.dispatchEvent(new w.CompositionEvent('compositionend', { bubbles: true })); ime = null; };
  const click = el => { el.focus(); el.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, cancelable: true })); el.click(); };
  const tap = s => { for (const k of s) click([...d.querySelectorAll('.keypad button')].find(b => b.textContent === k)); };
  const open = async (n = 'Tôm thẻ') => { ev('closeModal();resetPOS();drawCart()'); click([...d.querySelectorAll('.pcard')].find(c => c.textContent.includes(n))); await wait(70); };
  const money = async n => { await open(n); click($('#w-t')); };
  const add = () => click([...d.querySelectorAll('button')].find(b => b.textContent === 'Thêm vào đơn'));
  const seen = () => [$('#w-t').value + ($('#w-t').nextElementSibling.hidden ? '' : '.000'), $('#w-a').textContent, $('#w-q').value];
  const pay = () => { const t = J('cartTotals()'); return [t.total, J('POS.cart').map(l => l.amt || null)]; };

  if (!process.argv[2]) {
    console.log('Cách hiểu số tiền'); 
    for (const [t, v, k] of [['357', 357000, true], ['1250', 1250000, true], ['9999', 9999000, true], ['10000', 10000, false], ['357000', 357000, false], ['1250000', 1250000, false], ['15000000', 15000000, false], ['357.000', 357000, false], ['1250.000', 1250000, false],
      ['1.250.000', 1250000, false], ['1.250.00', 1250000, false], ['99,5', 99500, false], ['99.900', 99900, false], ['357000.', 357000, false], ['357.000 đ', 357000, false], ['', 0, true], ['abc', 0, true]]) eq(J(`amtOf('${t}')`), { v, k }, `"${t}" là ${v}`);
    let bad = 0; for (let v = 1; v < 3000; v++) for (const m of [v, v * 100, v * 1000, v * 13777]) if (J(`amtOf(amtText(${m})).v`) !== m) bad++;
    eq(bad, 0, 'viết lại theo cách gõ rồi đọc lại vẫn đúng số tiền');
  }

  console.log('Chỉ gõ bàn phím');
  await money(); if (!process.argv[2]) eq(seen(), ['300.000', '300.000 đ', '1'], 'mới bấm vào ô');
  keys('357'); eq(seen(), ['357.000', '357.000 đ', '1,19'], 'gõ 357'); key('Enter'); eq([!!$('#w-t'), ...pay()], [false, 357000, [357000]], 'Enter: thêm vào đơn, khách trả đúng 357.000');
  await money(); keys('1250'); eq(seen(), ['1250.000', '1.250.000 đ', '4,167'], 'gõ 1250'); add(); eq(pay(), [1250000, [1250000]], '1250 trả 1.250.000');
  await money(); keys('357000'); eq(seen(), ['357000', '357.000 đ', '1,19'], 'gõ đủ 357000 theo thói quen'); key('Enter'); eq(pay(), [357000, [357000]], '357000 không thành 357 triệu');
  await money(); keys('357.000'); eq(seen()[1], '357.000 đ', 'gõ có dấu chấm');
  await money(); keys('3579'); back(1); eq(seen()[1], '357.000 đ', 'xóa lùi'); back(3); eq(seen(), ['.000', '0 đ', ''], 'xóa hết'); key('Enter'); eq(!!$('#w-t'), true, 'ô trống thì chưa thêm'); keys('200'); eq(seen()[1], '200.000 đ', 'gõ lại');
  click($('#w-q')); click($('#w-t')); eq(seen()[0], '200.000', 'rời ô rồi quay lại'); keys('80'); eq(seen(), ['80.000', '80.000 đ', '0,267'], 'gõ đè số cũ');
  click($('#w-q')); keys('0,333'); eq([$('#w-t').value, $('#w-a').textContent], ['99.900', '99.900 đ'], 'ghi cân vẫn ra thành tiền'); click($('#w-t')); eq(seen()[0], '99.900', 'số lẻ hiện đủ, không thêm .000'); key('Enter'); eq(J('POS.cart[0].qty'), .333, 'không sửa tiền thì giữ số cân');

  console.log('Gõ qua bộ gõ tiếng Việt'); rewrites = 0;
  await money(); imeKeys('357'); eq(seen(), ['357.000', '357.000 đ', '1,19'], 'gõ 357 liền một lần ghép'); imeKeys('0'); eq(seen()[1], '3.570.000 đ', 'gõ tiếp'); imeKeys('00'); eq(seen()[1], '357.000 đ', 'đủ 357000');
  eq(rewrites, 0, 'trang không ghi lại ô đang gõ');

  console.log('Xen kẽ bàn phím và phím trên màn hình');
  await money(); keys('3'); tap('57'); eq(seen()[1], '357.000 đ', 'bàn phím rồi màn hình');
  await money(); tap('3'); keys('57'); eq(seen()[1], '357.000 đ', 'màn hình rồi bàn phím'); back(1); eq(seen()[1], '35.000 đ', 'xóa lùi sau khi bấm màn hình'); tap('8'); key('Enter'); eq(pay(), [358000, [358000]], 'Enter sau khi bấm màn hình');
  await money(); tap(['3', '5', '7', '000']); eq(seen(), ['357.000', '357.000 đ', '1,19'], 'phím 000'); tap('⌫'); eq(seen(), ['357.000', '357.000 đ', '1,19'], 'xóa lùi phím 000'); tap('⌫'); eq(seen()[1], '35.000 đ', 'xóa lùi tiếp');
  await money(); tap(['1', '000', '000']); eq(seen()[1], '1.000.000 đ', '1 000 000'); await money(); tap(['1', '2', '5', '0', '000']); eq(seen()[1], '1.250.000 đ', '1250 000'); await money(); tap('357000'); eq(seen()[1], '357.000 đ', 'bấm từng số 357000');
  await money(); tap(['1', '5', '0', '0', '0', '000']); eq(seen()[1], '15.000.000 đ', '15 triệu');
  await open(); tap('1'); keys(',2'); eq([$('#w-q').value, $('#w-t').value], ['1,2', '360.000'], 'ô cân: màn hình rồi bàn phím'); click($('#w-q')); keys('0,5'); tap('5'); eq($('#w-q').value, '0,55', 'ô cân: bàn phím rồi màn hình'); key('Enter'); eq(J('POS.cart[0].qty'), .55, 'ô cân: Enter');

  console.log('Bôi đen rồi bấm số mới');
  // Bôi đen mà ô không mất con trỏ (bấm đúp, kéo chuột, màn hình cảm ứng): không có sự kiện focus nào.
  const mark = (el, a, b) => el.setSelectionRange(a, b), caret = (el, p) => { key('ArrowRight'); mark(el, p, p); }, T = () => $('#w-t'), Q = () => $('#w-q'), N = el => desc.get.call(el).length;
  await money(); keys('357'); mark(T(), 0, 3); tap('300'); eq(seen(), ['300.000', '300.000 đ', '1'], 'gõ 357, bôi đen, bấm màn hình 300');
  await money(); tap('357'); mark(T(), 0, 3); tap('300'); eq(seen()[1], '300.000 đ', 'bấm 357, bôi đen, bấm màn hình 300'); mark(T(), 0, 3); keys('300'); eq(seen()[1], '300.000 đ', 'bôi đen rồi gõ bàn phím sau khi bấm màn hình');
  await money(); keys('357'); mark(T(), 0, 3); keys('300'); eq(seen()[1], '300.000 đ', 'bôi đen, gõ bàn phím'); mark(T(), 0, 3); rewrites = 0; imeKeys('450'); eq([seen()[1], rewrites], ['450.000 đ', 0], 'bôi đen, gõ qua bộ gõ');
  await money(); keys('357'); mark(T(), 1, 2); tap('2'); eq(seen()[1], '327.000 đ', 'bôi đen một số ở giữa'); tap('4'); eq(seen()[1], '3.247.000 đ', 'số sau vào ngay sau đó'); mark(T(), 0, 2); tap('⌫'); eq(seen()[1], '47.000 đ', 'bôi đen rồi xóa');
  await money(); keys('357'); mark(T(), 1, 3); tap('9'); eq(seen()[1], '39.000 đ', 'bôi đen phần cuối'); mark(T(), 0, 2); tap('⌫'); eq(seen()[1], '0 đ', 'bôi đen hết rồi xóa'); tap('300'); eq(seen()[1], '300.000 đ', 'bấm lại');
  await money(); tap(['1', '2', '5', '0', '000']); mark(T(), 0, N(T())); tap(['3', '0', '0', '000']); eq(seen()[1], '300.000 đ', 'bôi đen 1.250.000, bấm 300 000');
  await open(); tap('1,25'); mark(Q(), 0, N(Q())); tap('2,5'); eq([Q().value, T().value], ['2,5', '750.000'], 'ô cân: bôi đen hết'); key('ArrowLeft'); mark(Q(), 0, 1); tap('3'); eq(Q().value, '3,5', 'ô cân: bôi đen một phần'); mark(Q(), 0, 3); keys('0,4'); eq(Q().value, '0,4', 'ô cân: bôi đen, gõ bàn phím');
  // Trình duyệt đặt con trỏ xuống ngay khi nhấn chuột, nhả chuột thì vẫn phải còn bôi đen.
  const press = el => { el.focus(); mark(el, N(el), N(el)); const e = new w.MouseEvent('mouseup', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return [e.defaultPrevented, el.selectionStart, el.selectionEnd]; };
  await open(); eq(press(T()), [true, 0, 7], 'nhả chuột vẫn còn bôi đen'); tap('300'); eq(seen()[1], '300.000 đ', 'bấm vào ô rồi bấm 300'); await money(); keys('3005'); eq(press(T()), [true, 0, 4], 'đang gõ dở mà bấm vào ô thì bôi đen cả số');
await open(); press(T()); caret(T(), 7); tap('5'); eq(seen()[1], '3.005.000 đ', 'dùng phím mũi tên bỏ bôi đen thì mới nối thêm');

  const box = () => d.querySelectorAll('.ci input')[2]; const duoi = () => { const o = d.querySelector('.ci .amtr').nextElementSibling; return o.hidden ? '' : o.textContent; };
  console.log('Không có số thừa ở phía trước');
  const dong = () => d.querySelector('.ci .amtr').textContent.trim() + '|' + box().value + (box().nextElementSibling.hidden ? '' : '.000') + '|' + duoi();
  for (const [ten, go] of [['bàn phím', keys], ['bộ gõ', imeKeys]]) { await open('Ghẹ to'); keys('1'); key('Enter'); click(box()); go('599'); eq(dong(), 'Thành tiền.000|599.000|', `trong đơn, ${ten}: gõ 599 chỉ thấy 599.000`); key('Enter'); eq([dong(), pay()[0]], ['Thành tiền.000|599.000|', 599000], 'Enter xong cũng vậy'); }
  click(box()); keys('357000'); eq(dong(), 'Thành tiền.000|357000|= 357.000 đ', 'gõ đủ số: số đọc được nằm dưới ô');
  await money(); keys('000599'); eq([seen()[0], seen()[1]], ['599.000', '599.000 đ'], 'số 0 đứng đầu không vào ô (bàn phím)'); await money(); tap('000599'); eq([seen()[0], seen()[1]], ['599.000', '599.000 đ'], 'số 0 đứng đầu không vào ô (màn hình)');
  await money(); tap(['000']); tap('599'); eq(seen()[0], '599.000', 'phím 000 rồi 599'); await money(); key('Backspace'); keys('0599'); eq(seen()[0], '599.000', 'xóa hết, gõ 0599'); await money(); keys('500'); eq(seen()[1], '500.000 đ', 'số 0 ở giữa và cuối vẫn gõ được');
  await open(); keys('0,5'); eq(Q().value, '0,5', 'ô cân vẫn gõ được 0,5'); await open(); tap('0,5'); eq(Q().value, '0,5', 'ô cân, phím màn hình 0,5');
  if ($('#w-p')) { click($('#w-p')); keys('25'); const r = $('#w-p').closest('.amtr'); eq([r.textContent.trim(), $('#w-p').value, r.nextElementSibling.hidden], ['Giá bán (đ/kg)\n    .000', '25', true], 'ô giá bán: chữ phía trước giữ nguyên'); }

  console.log('Bấm vào vẫn đủ số 0, sửa từng số');
  const own = v => { ev(`setAmt(0,'${v}')`); };
  await money(); eq([T().value, T().selectionStart, T().selectionEnd, seen()[1]], ['300.000', 0, 7, '300.000 đ'], 'khung cân: bấm vào vẫn đủ 300.000, bôi đen hết'); keys('3'); eq(seen()[0], '3.000', 'gõ số đầu thấy ngay .000'); 
  // Từ số cũ, đặt con trỏ ở cuối rồi xóa lùi từng số: không bước nào được nhảy sang số tiền khác hẳn.
  for (const [cu, buoc] of [['357000', [35000, 3000, 0]], ['1250000', [125000, 12000, 1000, 0]], ['99900', [99900, 99900, 99000, 99000, 9000]], ['35000', [3000, 0]], ['12500000', [12500000, 12500000, 12500000]]]) {
    for (const cach of ['bàn phím', 'màn hình']) { await money(); keys(cu); click(Q()); click(T()); const full = T().value; caret(T(), full.length);
      if (cach === 'màn hình' && +cu >= 1e7) continue; const dung = cach === 'màn hình' && cu === '99900' ? [99900, 99900, 99000, 9000, 0] : buoc, ra = []; for (const _ of buoc) { cach === 'bàn phím' ? key('Backspace') : tap('⌫'); ra.push(J('WGH.amt')); } eq(ra, dung, `${full}: xóa lùi bằng ${cach}`); }
  }
  await money(); keys('1250'); click(Q()); click(T()); caret(T(), 3); keys('9'); eq(seen()[1], '12.950.000 đ'.replace('12.950.000', '12.950'), 'chèn thành 5 số thì hiểu là đủ số tiền'); 
  await money(); keys('15'); click(Q()); click(T()); mark(T(), 0, 1); key('Backspace'); eq(seen()[1], '5.000 đ', '15.000 xóa số 1 còn 5.000, không thành 5 triệu');
  await money(); keys('357'); click(Q()); click(T()); caret(T(), 7); rewrites = 0; imeKeys('5'); eq([seen()[1], rewrites], ['3.575.000 đ', 0], 'gõ nối qua bộ gõ, không ghi lại lúc đang ghép');
  await open(); click(Q()); keys('0,01'); click(T()); eq(seen().slice(0, 2), ['3.000', '3.000 đ'], 'tiền nhỏ hiện đúng'); caret(T(), 5); keys('5'); eq(seen()[1], '35.000 đ', 'tiền nhỏ gõ nối');

  console.log('App mở ở hai cửa sổ: bên kia lưu dữ liệu lúc đang gõ');
  await money(); keys('35'); ev('persistDrafts()'); w.dispatchEvent(new w.StorageEvent('storage', { key: 'akpos_v1' })); await wait(20); keys('7'); eq([d.activeElement.id, seen()[1]], ['w-t', '357.000 đ'], 'con trỏ không nhảy sang ô tìm hàng');

  console.log('Sửa thành tiền trong đơn');
  await open(); keys('1'); key('Enter'); const lab = () => d.querySelector('.ci .amtk').previousElementSibling.textContent;
  eq([box().value, lab()], ['300.000', 'Thành tiền'], 'bình thường hiện đủ'); click(box()); eq([box().value, box().nextElementSibling.hidden, box().selectionStart, box().selectionEnd], ['300.000', true, 0, 7], 'bấm vào: vẫn đủ 300.000, bôi đen hết'); rewrites = 0;
  imeKeys('1250'); eq([lab(), duoi(), rewrites], ['Thành tiền', '= 1.250.000 đ', 0], 'đang gõ thấy đủ số tiền ở dưới ô, không thêm số ở phía trước'); key('Enter'); eq([box().value, ...pay()], ['1.250.000', 1250000, [1250000]], 'gõ 1250');
  click(box()); keys('357'); key('Enter'); eq([box().value, J('POS.cart[0].qty'), ...pay()], ['357.000', 1.19, 357000, [357000]], 'gõ 357');
  click(box()); keys('357000'); key('Enter'); eq(pay()[0], 357000, 'gõ 357000'); click(box()); back(1); keys('220'); key('Enter'); eq(pay()[0], 220000, 'xóa rồi gõ lại');
  eq(press(box()), [true, 0, 7], 'dòng trong đơn: nhả chuột vẫn còn bôi đen'); keys('357'); mark(box(), 0, 3); keys('300'); key('Enter'); eq([box().value, pay()[0]], ['300.000', 300000], 'dòng trong đơn: bôi đen rồi gõ 300');
  click(box()); keys('357'); mark(box(), 0, 3); imeKeys('220'); key('Enter'); eq(pay()[0], 220000, 'dòng trong đơn: bôi đen, gõ qua bộ gõ'); d.querySelector('.ci .amtk i').click(); eq(d.activeElement === box(), true, 'dòng trong đơn: bấm vào phần bên cạnh cũng vào ô'); box().blur();
  click(box()); box().blur(); eq([box().value, lab(), box().nextElementSibling.hidden, pay()[0]], ['220.000', 'Thành tiền', true, 220000], 'bấm vào rồi đi ra, không đổi gì');
  click(box()); back(1); key('Enter'); eq([box().value, pay()[0]], ['220.000', 220000], 'để trống thì giữ số cũ');
  ev('setQty(0,"0,333")'); eq(box().value, '99.900', 'số lẻ'); click(box()); box().blur(); eq([box().value, 'amt' in J('POS.cart[0]')], ['99.900', false], 'số lẻ không bị đổi');

  for (const v of ['357000', '1250000', '99900', '12500000']) { own(v); const cu = box().value, n = J('POS.cart[0].amt'); click(box()); eq(box().value, cu, `trong đơn: bấm vào vẫn thấy ${cu}`); caret(box(), 2); key('ArrowRight'); box().blur(); eq([box().value, J('POS.cart[0].amt')], [cu, n], `trong đơn: bỏ bôi đen rồi đi ra, vẫn ${cu}`); }
  own('1250000'); click(box()); caret(box(), 9); back(2); keys('60'); key('Enter'); eq(pay()[0], 1260000, 'trong đơn: 1.250.000 xóa hai số, gõ 60 ra 1.260.000');

  // Đúng ví dụ ở cửa hàng: đang 580.000, bấm vào ô rồi gõ 599. Bấm một hay hai lần, có hay mất bôi đen, đều phải ra 599.000.
  const upc = (el, giu) => { el.focus(); if (giu !== 'full') mark(el, N(el), N(el)); el.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, cancelable: true })); };
  for (const lan of [1, 2, 3]) for (const kieu of ['còn bôi đen', 'mất bôi đen', 'bấm đúp trúng ba số 0']) {
    const vao = el => { for (let i = 0; i < lan; i++) upc(el, i % 2 ? 'full' : ''); if (kieu === 'mất bôi đen') mark(el, N(el), N(el)); if (kieu.startsWith('bấm đúp')) { mark(el, N(el) - 3, N(el)); if (lan > 1) el.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 2 })); } };
    for (const [ten, go] of [['bàn phím', keys], ['bộ gõ', imeKeys], ['màn hình', tap]]) { await open('Ghẹ to'); vao(T()); go('599'); eq(seen()[1], '599.000 đ', `khung cân, bấm ${lan} lần, ${kieu}, ${ten}: 580.000 thành 599.000`); }
    for (const [ten, go] of [['bàn phím', keys], ['bộ gõ', imeKeys]]) { await open('Ghẹ to'); keys('1'); key('Enter'); vao(box()); go('599'); key('Enter'); eq([box().value, pay()[0]], ['599.000', 599000], `trong đơn, bấm ${lan} lần, ${kieu}, ${ten}: 580.000 thành 599.000`); }
  }
  // Sửa số cân rồi bấm thẳng sang ô thành tiền: đơn vẽ lại ngay lúc nhấn chuột.
  await open('Ghẹ to'); keys('1'); key('Enter'); { const q = d.querySelectorAll('.ci input')[0], b = box(); q.focus(); q.select(); keys('2'); b.dispatchEvent(new w.Event('pointerdown', { bubbles: true })); q._ed = false; q.dispatchEvent(new w.Event('change', { bubbles: true })); eq(b.isConnected, false, 'đơn vẽ lại giữa lúc bấm'); await wait(10); eq(d.activeElement === box(), true, 'con trỏ vẫn vào ô thành tiền'); d.dispatchEvent(new w.Event('pointerup', { bubbles: true })); upc(box()); keys('599'); key('Enter'); eq([box().value, pay()[0]], ['599.000', 599000], 'gõ 599 ra 599.000'); }

  for (const [u, ten] of [['chu', 'chủ'], ['nv', 'nhân viên']]) {
    w.sessionStorage.setItem('akpos_user', u); await open(); keys('2'); key('Enter'); eq([d.querySelectorAll('.ci input')[1].readOnly, box().readOnly, box().disabled], [u === 'nv', false, false], ten + ': ô thành tiền trong đơn sửa được');
    press(box()); keys('350'); key('Enter'); eq([box().value, pay()[0]], ['350.000', 350000], ten + ': bấm vào ô, gõ 350'); d.querySelector('.ci .amtk').click(); keys('1250'); key('Enter'); eq([box().value, pay()[0]], ['1.250.000', 1250000], ten + ': bấm cạnh ô, gõ 1250');
  }
  w.sessionStorage.setItem('akpos_user', 'chu');

  console.log('Ô giá trong khung nhập cân (chỉ chủ cửa hàng)');
  { const G = () => $('#w-p'), dong = () => J('POS.cart').map(l => [l.qty, l.price, l.amt || null]), gia = v => { click(G()); keys(v); }, het = () => [G().value + (G().nextElementSibling.hidden ? '' : '.000'), Q().value, T().value, $('#w-a').textContent];
    await open('Ngao trắng'); eq([het(), d.activeElement.id], [['30.000', '1', '30.000', '30.000 đ'], 'w-q'], 'mở khung: giá chung, con trỏ ở ô cân'); gia('25'); eq(het(), ['25.000', '1', '25.000', '25.000 đ'], 'gõ 25');
    key('Enter'); eq([d.activeElement.id, dong()], ['w-q', []], 'Enter ở ô giá sang ô cân, chưa thêm'); keys('2'); key('Enter'); eq([dong(), pay()[0]], [[[2, 25000, null]], 50000], 'ghi 2 cân: tính giá 25.000'); eq(J("prod('N').price"), 30000, 'giá chung không đổi');
    await open('Ngao trắng'); gia('25000'); eq(het()[3], '25.000 đ', 'gõ đủ 25000'); click(T()); keys('100'); key('Enter'); eq([dong(), pay()[0]], [[[4, 25000, 100000]], 100000], 'sửa giá rồi ghi thành tiền');
    await money('Ngao trắng'); keys('100'); gia('24'); eq(het(), ['24.000', '4,167', '100', '100.000 đ'], 'đổi giá sau khi ghi thành tiền: giữ tiền, tính lại cân'); add(); eq(pay(), [100000, [100000]], 'khách trả đúng 100.000');
    await open('Ngao trắng'); keys('3'); gia('25'); eq(het(), ['25.000', '3', '75.000', '75.000 đ'], 'đổi giá sau khi ghi cân: giữ cân'); add(); eq(dong(), [[3, 25000, null]], 'vào đơn');
    await open('Ngao trắng'); click(G()); tap(['2', '5', '000']); eq(het()[0], '25.000', 'phím trên màn hình'); keys('0'); eq(het()[3], '250.000 đ', 'bàn phím nối tiếp'); rewrites = 0; click(G()); imeKeys('26'); eq([het()[3], rewrites], ['26.000 đ', 0], 'bộ gõ tiếng Việt, không ghi lại ô đang gõ');
    back(2); add(); eq([!!G(), d.activeElement.id, dong()], [true, 'w-p', []], 'xóa trống giá thì chưa vào đơn');
    await open('Ngao trắng'); click(G()); click(Q()); keys('2'); key('Enter'); eq(dong(), [[2, 30000, null]], 'bấm vào ô giá mà không sửa: giữ giá chung');
    w.sessionStorage.setItem('akpos_user', 'nv'); await open('Ngao trắng'); eq([!!G(), /Giá: 30\.000 \/ kg/.test($('.modal .mb').textContent)], [false, true], 'nhân viên chỉ xem giá'); ev('WGH.sua=true;WGH.price=1000'); keys('2'); key('Enter'); eq(dong(), [[2, 30000, null]], 'nhân viên không đổi được giá'); w.sessionStorage.setItem('akpos_user', 'chu');
  }

  console.log('Đơn và dữ liệu hóa đơn');
  await money(); keys('357'); key('Enter'); ev("POS.method='cash';checkout(false)"); await wait(50); const inv = J('DB.invoices[DB.invoices.length-1]');
  eq([inv.total, inv.paid, inv.sub - inv.disc, inv.items[0].qty, inv.items[0].price], [357000, 357000, 357000, 1.19, 300000], 'đơn lưu đúng số đã ghi');
  eq(errs, [], 'trang không báo lỗi');
  console.log(`${pass} đạt, ${fail} hỏng`); process.exit(fail ? 1 : 0);
})();

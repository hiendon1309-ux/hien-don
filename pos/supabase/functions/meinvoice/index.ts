// Cầu nối phần mềm bán hàng <-> MISA meInvoice (hóa đơn điện tử khởi tạo từ máy tính tiền).
// Thông tin đăng nhập MISA chỉ nằm ở máy chủ (bảng ak_einvoice, chỉ service role đọc được),
// phần mềm trên trình duyệt không bao giờ nhìn thấy.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildInvoice, signType, isMTT, pick, parseList, type Sale } from './build.ts';

const BASE = 'https://developer.misa.vn/apis/itg/meinvoice';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

type Cfg = { base?: string; clientId?: string; clientSecret?: string; taxcode?: string; username?: string; password?: string; deviceId?: string; userId?: string; hasAuth?: boolean; series?: string; templateNo?: string; vat?: string; signedSeries?: string; signedTemplateNo?: string };
type Row = { store: string; cfg: Cfg; token: string | null; token_at: string | null };

async function loadRow(store: string): Promise<Row> {
  const { data, error } = await admin.from('ak_einvoice').select('store,cfg,token,token_at').eq('store', store).maybeSingle();
  if (error) throw new Error('Lỗi đọc cấu hình: ' + error.message);
  return (data as Row) || { store, cfg: {}, token: null, token_at: null };
}
async function saveRow(row: Partial<Row> & { store: string }) {
  const { error } = await admin.from('ak_einvoice').upsert({ ...row, updated_at: new Date().toISOString() });
  if (error) throw new Error('Lỗi lưu cấu hình: ' + error.message);
}

// Gọi API MISA. Trả về JSON (đã đọc) + mã HTTP.
async function misa(cfg: Cfg, path: string, opt: { method?: string; body?: unknown; token?: string | null; secret?: boolean } = {}) {
  const h: Record<string, string> = { 'Content-Type': 'application/json', ClientID: cfg.clientId || '', ClientSecret: cfg.clientSecret || '' };
  if (opt.token) h.Authorization = 'Bearer ' + opt.token;
  const res = await fetch((cfg.base || BASE) + path, { method: opt.method || 'POST', headers: h, body: opt.body === undefined ? undefined : JSON.stringify(opt.body) });
  const text = await res.text(); let j: any = null; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 500) }; }
  return { status: res.status, j };
}
const errText = (j: any, status?: number) => {
  const c = pick(j, 'ErrorCode'), d = pick(j, 'DescriptionErrorCode'), e = pick(j, 'Errors');
  return [c, d, Array.isArray(e) ? e.join('; ') : e, j && j.raw, !c && !d && status ? 'HTTP ' + status : ''].filter(Boolean).join(' – ') || 'Lỗi không rõ từ MISA';
};
// Token dạng chuỗi, hoặc nằm trong Data.AccessToken tùy phiên bản API.
const tokenOf = (j: any) => { const d = pick(j, 'Data'); return typeof d === 'string' ? d : pick(d, 'AccessToken') || pick(d, 'Token') || ''; };

async function login(row: Row): Promise<{ token?: string; need2fa?: boolean; msg?: string }> {
  const c = row.cfg;
  if (!c.clientId || !c.clientSecret || !c.taxcode || !c.username || !c.password) throw new Error('Chưa nhập đủ ClientID, ClientSecret, mã số thuế, tài khoản và mật khẩu meInvoice');
  const { status, j } = await misa(c, '/invoice/token', { body: { taxcode: c.taxcode, username: c.username, password: c.password, ...(c.deviceId ? { deviceId: c.deviceId } : {}) } });
  if (pick(j, 'ErrorCode') === 'TwoFactorAuthen') {
    const cd = parseList(pick(j, 'CustomData'))[0] || {}; const d = pick(cd, 'Data') || cd;
    row.cfg.userId = pick(pick(d, 'User'), 'Id') || row.cfg.userId; row.cfg.hasAuth = !!pick(pick(d, 'Default'), 'AppAuthenticator');
    row.cfg.deviceId = row.cfg.deviceId || crypto.randomUUID();
    await saveRow({ store: row.store, cfg: row.cfg });
    return { need2fa: true, msg: pick(pick(cd, 'Status'), 'Message') || 'Tài khoản bật xác thực 2 lớp: nhập mã xác thực' };
  }
  const t = tokenOf(j);
  if (!pick(j, 'Success') || !t) throw new Error('Đăng nhập MISA không được: ' + errText(j, status));
  row.token = t; row.token_at = new Date().toISOString(); await saveRow({ store: row.store, token: t, token_at: row.token_at });
  return { token: t };
}
// Token MISA sống 14 ngày: dùng lại, gần hết hạn thì lấy mới.
async function token(row: Row, force = false): Promise<string> {
  if (!force && row.token && row.token_at && Date.now() - Date.parse(row.token_at) < 12 * 864e5) return row.token;
  const r = await login(row);
  if (r.need2fa) throw new Error('Cần xác thực 2 lớp: vào Cài đặt → Hóa đơn điện tử để nhập mã');
  return r.token!;
}
async function call(row: Row, path: string, opt: { method?: string; body?: unknown } = {}) {
  let r = await misa(row.cfg, path, { ...opt, token: await token(row) });
  if (r.status === 401) r = await misa(row.cfg, path, { ...opt, token: await token(row, true) });
  return r;
}

// Khóa theo cửa hàng: MISA yêu cầu gửi tuần tự từng hóa đơn trên mỗi ký hiệu.
async function withLock<T>(store: string, fn: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 40; i++) {
    const now = new Date().toISOString(), until = new Date(Date.now() + 30e3).toISOString();
    const { data } = await admin.from('ak_einvoice').update({ lock_until: until }).eq('store', store).or(`lock_until.is.null,lock_until.lt.${now}`).select('store');
    if (data && data.length) { try { return await fn(); } finally { await admin.from('ak_einvoice').update({ lock_until: null }).eq('store', store); } }
    await sleep(500);
  }
  throw new Error('Máy chủ đang bận gửi hóa đơn khác, thử lại sau ít giây');
}

async function templates(row: Row) {
  const y = new Date(Date.now() + 7 * 3600e3).getUTCFullYear(), list: any[] = [];
  for (const withCode of [true, false]) {
    const { status, j } = await call(row, `/invoice/templates?invoiceWithCode=${withCode}&ticket=false&year=${y}`, { method: 'GET' });
    if (!pick(j, 'Success')) { if (withCode) throw new Error('Không lấy được mẫu hóa đơn: ' + errText(j, status)); continue; }
    for (const t of parseList(pick(j, 'Data'))) {
      const s = pick(t, 'InvSeries'); if (!s || pick(t, 'Inactive') || list.some(x => x.series === s)) continue;
      list.push({ series: s, templateNo: pick(t, 'InvTemplateNo') || '', name: pick(t, 'TemplateName') || '', mtt: isMTT(s) });
    }
  }
  return list.sort((a, b) => Number(b.mtt) - Number(a.mtt));
}
// Mỗi loại ký hiệu (M / T, có mã / không mã) phải tra riêng, nên dùng ký hiệu của chính hóa đơn đó.
async function statusOf(row: Row, ids: string[], byRef: boolean, series = row.cfg.series || '') {
  const q = `/invoice/status?inputType=${byRef ? 2 : 1}&invoiceWithCode=${series.charAt(1) !== 'K'}&invoiceCalcu=${isMTT(series)}`;
  const { status, j } = await call(row, q, { body: ids });
  if (!pick(j, 'Success')) throw Object.assign(new Error(errText(j, status)), { http: status });
  return parseList(pick(j, 'Data'));
}
const fromStatus = (s: any) => ({ ok: true, tx: pick(s, 'TransactionID'), series: pick(s, 'InvSeries'), no: pick(s, 'InvNo') || '', code: pick(s, 'InvoiceCode') || '', tax: pick(s, 'SendTaxStatus') });

// Chứng thư số ký từ xa (HSM / MISA eSign nâng cao) đang nối với tài khoản meInvoice. Trống = chưa ký được hóa đơn gửi từ app.
async function certCount(row: Row): Promise<number> {
  const { status, j } = await call(row, '/invoice/get-certificates', { method: 'GET' });
  if (!pick(j, 'Success')) throw new Error('Không hỏi được MISA về chữ ký số: ' + errText(j, status));
  // Tài liệu MISA không ghi rõ dạng trả về: nếu Data là một đối tượng bọc danh sách thì đếm danh sách bên trong.
  const l = parseList(pick(j, 'Data')), inner = l.length === 1 && l[0] && typeof l[0] === 'object' ? Object.values(l[0]).find(Array.isArray) as any[] | undefined : undefined;
  return inner && Object.keys(l[0]).length <= 3 ? inner.length : l.filter(x => x && typeof x === 'object' && Object.keys(x).length).length;
}
// MISA từ chối vì chữ ký, tờ khai hoặc mẫu: chắc chắn chưa phát hành, nên được phép xuất lại bằng ký hiệu khác.
const NOT_ISSUED = /^(CallSignServiceFail|SignEsignHSMError|SignSoftDream78Exception|SignatureEmpty|InvalidSignature|CertRevocation|InvalidCertByRegistration|HasRegistrationStopUseCert|SigningTimeNotInRegistration|DeclarationNotExist|InvalidDeclaration|ExistDeclarationNotReceive|InvoiceTemplateNotValidInDeclaration|InvoiceTemplateNotExist|TemplateNotExist|X509\w+)$/;

async function publish(row: Row, sale: Sale) {
  const c = row.cfg; if (!c.series) throw new Error('Chưa chọn ký hiệu hóa đơn');
  const sign = !!sale.sign;
  if (sign && !c.signedSeries) return { ok: false, error: 'Chưa chọn ký hiệu có chữ ký số cho khách công ty. Vào Cài đặt → Hóa đơn điện tử để chọn' };
  const series = sign ? c.signedSeries! : c.series;
  const inv = await buildInvoice(row.store, sale, { series, templateNo: sign ? c.signedTemplateNo : c.templateNo, vat: c.vat });
  for (let attempt = 0; attempt < 3; attempt++) {
    const { status, j } = await call(row, '/invoice/publishing', { body: { SignType: signType(series, sign), InvoiceData: [inv], PublishInvoiceData: null } });
    const res = parseList(pick(j, 'PublishInvoiceResult'))[0];
    const code = (res && pick(res, 'ErrorCode')) || (!pick(j, 'Success') ? pick(j, 'ErrorCode') : null);
    if (pick(j, 'Success') && res && !pick(res, 'ErrorCode'))
      return { ok: true, tx: pick(res, 'TransactionID'), series: pick(res, 'InvSeries') || series, no: pick(res, 'InvNo') || '', code: pick(res, 'InvCode') || '', ref: inv.RefID };
    // Đã phát hành trước đó (gửi lại sau khi mất mạng) hoặc trùng số: tra theo RefID trước khi gửi lại.
    let asked = true; // MISA có trả lời câu tra cứu (không phải lỗi mạng hay quá tải)
    const found = await statusOf(row, [inv.RefID as string], true, series).catch(e => { asked = !!e.http && e.http < 500 && e.http !== 429; return []; });
    if (found.length && pick(found[0], 'TransactionID')) return { ...fromStatus(found[0]), ref: inv.RefID };
    if (code === 'InvoiceDuplicated' || code === 'InvoiceNumberNotCotinuous' || status === 429) { await sleep(1500 * (attempt + 1)); continue; }
    return { ok: false, error: res ? [pick(res, 'ErrorCode'), pick(res, 'DescriptionErrorCode')].filter(Boolean).join(' – ') : errText(j, status), retry: status >= 500 || status === 429, ...(sign && asked && NOT_ISSUED.test(String(code || '')) ? { rejected: true } : {}) };
  }
  return { ok: false, error: 'MISA báo trùng số hóa đơn nhiều lần, thử gửi lại sau', retry: true };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u, error } = await admin.auth.getUser(jwt);
    if (error || !u?.user) return out({ ok: false, error: 'Phiên đăng nhập đồng bộ đã hết hạn. Bấm Đồng bộ ngay rồi thử lại.' }, 401);
    const store = u.user.id, body = await req.json().catch(() => ({}));
    const row = await loadRow(store);
    switch (body.action) {
      case 'info': {
        const c = row.cfg;
        return out({ ok: true, configured: !!(c.clientId && c.taxcode && c.username && c.password), taxcode: c.taxcode || '', username: c.username || '', series: c.series || '', templateNo: c.templateNo || '', vat: c.vat || '', hasClient: !!(c.clientId && c.clientSecret) });
      }
      case 'setup': {
        const f = body.cfg || {}, c = row.cfg;
        for (const k of ['clientId', 'clientSecret', 'taxcode', 'username', 'password'] as const) if (typeof f[k] === 'string' && f[k].trim()) c[k] = f[k].trim();
        if (f.base && /^https:\/\/[\w.-]+(\/[\w./-]*)?$/.test(f.base)) c.base = f.base.replace(/\/+$/, ''); else if (f.base === '') delete c.base;
        if (f.taxcode || f.username || f.password) { row.token = null; row.token_at = null; }
        await saveRow({ store, cfg: c, token: row.token, token_at: row.token_at });
        const r = await login(row); if (r.need2fa) return out({ ok: false, need2fa: true, error: r.msg });
        return out({ ok: true, templates: await templates(row) });
      }
      case 'twofa': {
        const c = row.cfg; if (!c.userId) return out({ ok: false, error: 'Hãy bấm Kết nối MISA trước' });
        const { status, j } = await misa(c, '/invoice/token/2fa', { body: { UserID: c.userId, DeviceID: c.deviceId, Remember: true, Code: String(body.code || '').trim(), TaxCode: c.taxcode, HasAuthenticator: !!c.hasAuth, UserName: c.username } });
        const t = tokenOf(j); if (!pick(j, 'Success') || !t) return out({ ok: false, error: 'Mã xác thực không đúng: ' + errText(j, status) });
        await saveRow({ store, token: t, token_at: new Date().toISOString() }); row.token = t; row.token_at = new Date().toISOString();
        return out({ ok: true, templates: await templates(row) });
      }
      case 'templates': return out({ ok: true, templates: await templates(row) });
      case 'series': {
        const okSeries = (x: string) => /^[1-6][CK]\d{2}[TM][A-Z0-9]{2}$/i.test(x);
        const s = String(body.series || ''); if (!okSeries(s)) return out({ ok: false, error: 'Ký hiệu hóa đơn không hợp lệ' });
        // Ký hiệu có chữ ký số cho khách công ty. App tự tắt bằng cách không gửi ký hiệu; máy chủ vẫn nhớ ký hiệu cũ để gửi nốt hóa đơn đang chờ.
        const g = String(body.signedSeries || '').toUpperCase();
        if (g) {
          if (!okSeries(g)) return out({ ok: false, error: 'Ký hiệu có chữ ký số không hợp lệ' });
          // Chỉ bật khi ký hiệu có thật trong tài khoản và MISA báo đã có chữ ký ký được từ app.
          const t = (await templates(row)).find(x => x.series === g);
          if (!t) return out({ ok: false, error: `Ký hiệu ${g} không có trong tài khoản MISA. Chưa lưu thay đổi nào.` });
          if (!(await certCount(row))) return out({ ok: false, error: 'MISA báo tài khoản này chưa nối chữ ký số dùng được cho hóa đơn gửi từ app (cần MISA eSign nâng cao hoặc HSM). Chưa lưu thay đổi nào.' });
          row.cfg.signedSeries = g; row.cfg.signedTemplateNo = t.templateNo;
        }
        Object.assign(row.cfg, { series: s.toUpperCase(), templateNo: String(body.templateNo || ''), vat: String(body.vat || '') }); await saveRow({ store, cfg: row.cfg });
        return out({ ok: true, signedSeries: g });
      }
      case 'certs': return out({ ok: true, count: await certCount(row) });
      case 'publish': return out(await withLock(store, () => publish(row, body.sale as Sale)));
      case 'status': { const l = await statusOf(row, [String(body.tx)], false, String(body.series || '') || undefined); return out(l.length ? fromStatus(l[0]) : { ok: false, error: 'Không tìm thấy hóa đơn' }); }
      case 'view': {
        const { status, j } = await call(row, '/invoice/publishview', { body: [String(body.tx)] });
        const l = parseList(pick(j, 'Data'))[0]; return out(l && pick(l, 'Link') ? { ok: true, link: pick(l, 'Link') } : { ok: false, error: errText(j, status) });
      }
      case 'forget': await admin.from('ak_einvoice').delete().eq('store', store); return out({ ok: true });
      default: return out({ ok: false, error: 'Thao tác không hợp lệ' }, 400);
    }
  } catch (e) {
    return out({ ok: false, error: String((e as Error)?.message || e), retry: true }, 200);
  }
});

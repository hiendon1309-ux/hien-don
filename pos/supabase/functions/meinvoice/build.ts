// Dựng dữ liệu hóa đơn MISA meInvoice (InvoiceData) từ hóa đơn bán hàng của phần mềm.
// Tài liệu: developer.misa.vn → Hóa đơn điện tử → POST /invoice/publishing.

export type SaleLine = { code?: string; name: string; unit?: string; qty: number; price: number };
export type Sale = {
  id: string; code: string; date: number; method?: string; disc?: number;
  lines: SaleLine[];
  buyer?: { name?: string; legalName?: string; taxcode?: string; address?: string; email?: string; phone?: string };
  shopName?: string;
  sign?: boolean; // hóa đơn cho công ty: xuất theo ký hiệu có hiển thị chữ ký số
};
export type Cfg = { series: string; templateNo?: string; vat?: string };

const r0 = (n: number) => Math.round(n);
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// "5%" -> 0.05, "KHAC:3.5%" -> 0.035, KCT/KKKNT/… -> 0
export function vatRate(name?: string): number {
  const m = String(name || '').match(/^(?:KHAC:)?(\d+(?:\.\d+)?)%$/i);
  return m ? +m[1] / 100 : 0;
}
// Hóa đơn bán hàng (ký hiệu bắt đầu bằng 2) không có thuế suất GTGT.
export const isSalesInvoice = (series: string) => String(series).startsWith('2');
// SignType của MISA (developer.misa.vn → Lưu ý khi bắt đầu): 5 = hóa đơn máy tính tiền, không hiển thị chữ ký số;
// 2 = ký bằng HSM / MISA eSign nâng cao, có hiển thị chữ ký số. Ký tự thứ 5 = M: hóa đơn khởi tạo từ máy tính tiền.
export const isMTT = (series: string) => String(series).charAt(4).toUpperCase() === 'M';
export const signType = (series: string, sign = false) => (isMTT(series) && !sign ? 5 : 2);

// Ngày theo giờ Việt Nam, định dạng yyyy-MM-dd
export const vnDate = (ms: number) => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);

// RefID cố định theo (cửa hàng, hóa đơn): gửi lại nhiều lần MISA vẫn nhận ra là cùng một hóa đơn.
export async function refId(store: string, id: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode('akpos|' + store + '|' + id)));
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

// Đọc số tiền bằng chữ tiếng Việt: 1250000 -> "Một triệu hai trăm năm mươi nghìn đồng."
const DIG = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n: number, full: boolean): string {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10, o: string[] = [];
  if (full || h) o.push(DIG[h] + ' trăm');
  if (t > 1) { o.push(DIG[t] + ' mươi'); if (u === 1) o.push('mốt'); else if (u === 5) o.push('lăm'); else if (u === 4) o.push('tư'); else if (u) o.push(DIG[u]); }
  else if (t === 1) { o.push('mười'); if (u === 5) o.push('lăm'); else if (u) o.push(DIG[u]); }
  else if (u) { if (full || h) o.push('lẻ'); o.push(DIG[u]); }
  return o.join(' ');
}
export function vnWords(amount: number): string {
  let n = Math.round(Math.abs(amount)); if (!n) return 'Không đồng.';
  const units = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'], parts: number[] = [];
  while (n > 0) { parts.push(n % 1000); n = Math.floor(n / 1000); }
  const out: string[] = [];
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i]) continue;
    out.push(read3(parts[i], i < parts.length - 1) + units[i]);
  }
  const s = out.join(' ').replace(/\s+/g, ' ').trim() + ' đồng.';
  return (amount < 0 ? 'Âm ' : '') + s.charAt(0).toUpperCase() + s.slice(1);
}

export function payName(method?: string) { return method === 'cash' ? 'TM' : method === 'bank' ? 'CK' : 'TM/CK'; }

export async function buildInvoice(store: string, sale: Sale, cfg: Cfg) {
  const sales = isSalesInvoice(cfg.series);
  const vatName = sales ? null : (cfg.vat || 'KCT');
  const r = sales ? 0 : vatRate(vatName || '');
  const lines = sale.lines.filter(l => +l.qty > 0);
  if (!lines.length) throw new Error('Hóa đơn không có dòng hàng');
  const gross = lines.map(l => r0(r3(+l.qty) * +l.price));
  const sub = gross.reduce((s, v) => s + v, 0);
  const disc = Math.max(0, Math.min(sub, r0(+(sale.disc || 0))));
  // Chia giảm giá của cả đơn cho từng dòng theo tỉ lệ tiền hàng (dòng cuối nhận phần làm tròn).
  const dl = gross.map(g => (sub ? r0(disc * g / sub) : 0));
  if (lines.length) dl[dl.length - 1] += disc - dl.reduce((s, v) => s + v, 0);
  const det = lines.map((l, i) => {
    const q = r3(+l.qty);
    const unitPrice = r ? r2(+l.price / (1 + r)) : +l.price;
    const amount = r ? r0(q * unitPrice) : gross[i];
    const dAmt = r ? r0(dl[i] / (1 + r)) : dl[i];
    const awv = amount - dAmt;
    const vat = r ? r0(awv * r) : 0;
    const d: Record<string, unknown> = {
      ItemType: 1, SortOrder: i + 1, LineNumber: i + 1, ItemCode: l.code || '', ItemName: l.name, UnitName: l.unit || '',
      Quantity: q, UnitPrice: unitPrice, AmountOC: amount, Amount: amount,
      DiscountRate: amount ? r2(dAmt / amount * 100) : 0, DiscountAmountOC: dAmt, DiscountAmount: dAmt,
      AmountWithoutVATOC: awv, AmountWithoutVAT: awv,
    };
    if (vatName) Object.assign(d, { VATRateName: vatName, VATAmountOC: vat, VATAmount: vat });
    return d;
  });
  const sum = (k: string) => det.reduce((s, d) => s + (d[k] as number || 0), 0);
  const tSale = sum('AmountOC'), tDisc = sum('DiscountAmountOC'), tAwv = sum('AmountWithoutVATOC'), tVat = sum('VATAmountOC');
  const total = tAwv + tVat;
  const b = sale.buyer || {};
  const inv: Record<string, unknown> = {
    RefID: await refId(store, sale.id), InvSeries: cfg.series, InvDate: vnDate(sale.date),
    CurrencyCode: 'VND', ExchangeRate: 1, PaymentMethodName: payName(sale.method), IsInvoiceSummary: false, IsSendEmail: !!b.email,
    TotalSaleAmountOC: tSale, TotalSaleAmount: tSale, TotalDiscountAmountOC: tDisc, TotalDiscountAmount: tDisc,
    TotalAmountWithoutVATOC: tAwv, TotalAmountWithoutVAT: tAwv, TotalVATAmountOC: tVat, TotalVATAmount: tVat,
    TotalAmountOC: total, TotalAmount: total, TotalAmountInWords: vnWords(total),
    BuyerOrderCode: sale.code,
    OriginalInvoiceDetail: det,
    OptionUserDefined: { MainCurrency: 'VND', QuantityDecimalDigits: '3', UnitPriceOCDecimalDigits: r ? '2' : '0', UnitPriceDecimalDigits: r ? '2' : '0', AmountOCDecimalDigits: '0', AmountDecimalDigits: '0', CoefficientDecimalDigits: '2', ExchangRateDecimalDigits: '0' },
  };
  if (cfg.templateNo) inv.InvTemplateNo = cfg.templateNo;
  if (sale.shopName) inv.SellerShopName = sale.shopName;
  if (vatName) inv.TaxRateInfo = [{ VATRateName: vatName, AmountWithoutVATOC: tAwv, VATAmountOC: tVat }];
  if (b.taxcode) Object.assign(inv, { BuyerTaxCode: b.taxcode, BuyerLegalName: b.legalName || b.name || '', BuyerAddress: b.address || '' });
  if (b.name) inv.BuyerFullName = b.name;
  if (b.phone) inv.BuyerPhoneNumber = b.phone;
  if (b.email) Object.assign(inv, { BuyerEmail: b.email, ReceiverEmail: b.email, ReceiverName: b.name || b.legalName || '' });
  return inv;
}

// Lấy trường không phân biệt hoa/thường (MISA trả về lúc Success, lúc success).
export function pick(o: any, k: string): any {
  if (!o || typeof o !== 'object') return undefined;
  if (k in o) return o[k];
  const lk = k.toLowerCase(); for (const x of Object.keys(o)) if (x.toLowerCase() === lk) return o[x];
  return undefined;
}
export function parseList(v: any): any[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) { try { const j = JSON.parse(v); return Array.isArray(j) ? j : [j]; } catch { return []; } }
  return v && typeof v === 'object' ? [v] : [];
}

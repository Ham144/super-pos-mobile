/** Nomor Sales Invoice NAV yang sah, contoh SI/RTL-… */
export const isValidNavSalesInvoiceNo = (value) =>
  /^SI\//i.test(String(value || "").trim());

/** Ambil SI valid dari nomor langsung atau segmen pertama return_value (SI/…;…). */
export const pickNavSalesInvoiceNo = (...candidates) => {
  for (const raw of candidates) {
    if (raw == null) continue;
    const head = String(raw).split(";")[0].trim();
    if (isValidNavSalesInvoiceNo(head)) return head;
  }
  return null;
};

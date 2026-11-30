import {
  NAV_CODEUNIT_NS,
  NAV_XMLPORTS,
  NAV_SOAP_OPERATIONS,
  requireSoapDefault,
} from "./constants.js";
import { lineDiscountAmount as lineDiscountAmountOf } from "../statelessBill/discountGate.js";

const escapeXml = (value) => {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

/** NAV Code[20] — DocumentNo / kodeInvoice (field SOAP ExtDoc) tidak boleh > 20. */
export const toNavDocumentNo = (value, maxLen = 20) => {
  const raw = String(value || "");
  if (!raw) return "";
  if (raw.length <= maxLen) return raw;
  const compact = raw.replace(/[^a-zA-Z0-9]/g, "");
  if (compact.length <= maxLen) return compact;
  return compact.slice(-maxLen);
};

const wrapEnvelope = (bodyContent) =>
  `<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/"><Body>${bodyContent}</Body></Envelope>`;

const xmlField = (tag, value) =>
  `<${tag}>${escapeXml(value ?? "")}</${tag}>`;

const buildSalesLineXml = (line) =>
  [
    "<SalesLine>",
    xmlField("DocumentNo", line.documentNo),
    xmlField("LineNo", line.lineNo),
    xmlField("ItemNo", line.itemNo),
    xmlField("Qty", line.qty),
    xmlField("UnitPrice", line.unitPrice),
    xmlField("LineDiscountAmount", line.lineDiscountAmount),
    xmlField("PromoCode", line.promoCode),
    xmlField("UoM", line.uom),
    xmlField("Catatan", line.catatan),
    "</SalesLine>",
  ].join("");

const buildInventoryLineXml = (item) =>
  [
    `<InventoryPerLocation xmlns="${NAV_XMLPORTS.inventoryPerLocation}">`,
    xmlField("ItemNo", item.itemNo),
    xmlField("LocationCode", item.locationCode),
    xmlField("Quantity", item.quantity ?? 0),
    "</InventoryPerLocation>",
  ].join("");

export const buildSalesOrderAutoPostingShipXml = ({
  header,
  lines = [],
}) => {
  const salesHeaderFields = [
    xmlField("DocumentNo", header.documentNo),
    xmlField("SellToCustNo", header.sellToCustNo),
    xmlField("ShiptToCode", header.shiptToCode),
    xmlField("OrderDate", header.orderDate),
    xmlField("LocationCode", header.locationCode),
    xmlField("Dim1", header.dim1),
    xmlField("CustomerPriceGrp", header.customerPriceGrp),
    xmlField("SalespersonCode", header.salespersonCode),
    xmlField("SellToContact", header.sellToContact),
    xmlField("NoSeries", header.noSeries),
    // NAV tag tetap ExtDoc; nilainya = kodeInvoice (bukan field terpisah)
    xmlField("ExtDoc", header.kodeInvoice),
  ].join("");

  const salesLines = lines.map(buildSalesLineXml).join("");

  const body = [
    `<SalesOrderAutoPostingShip xmlns="${NAV_CODEUNIT_NS}">`,
    "<xML_SalesAuto>",
    `<SalesHeader xmlns="${NAV_XMLPORTS.salesHeader}">`,
    salesHeaderFields,
    salesLines,
    "</SalesHeader>",
    "</xML_SalesAuto>",
    "</SalesOrderAutoPostingShip>",
  ].join("");

  return wrapEnvelope(body);
};

export const buildGetSalesShipmentLinesXml = ({ codDocNumber }) => {
  const body = [
    `<GetSalesShipmentLines xmlns="${NAV_CODEUNIT_NS}">`,
    "<xML_SSL>",
    `<SalesShipmentLines xmlns="${NAV_XMLPORTS.salesShipmentLines}">`,
    xmlField("DocumentNo", ""),
    xmlField("LineNo", ""),
    xmlField("Type", ""),
    xmlField("No", ""),
    xmlField("Location", ""),
    xmlField("Qty", ""),
    xmlField("UOM", ""),
    xmlField("Catatan", ""),
    "</SalesShipmentLines>",
    "</xML_SSL>",
    xmlField("cod_DocNumber", codDocNumber),
    "</GetSalesShipmentLines>",
  ].join("");

  return wrapEnvelope(body);
};

export const buildWsUndoShipmentXml = ({ docNo, lineNo }) => {
  const body = [
    `<WsUndoShipment xmlns="${NAV_CODEUNIT_NS}">`,
    xmlField("docNo", docNo),
    xmlField("lineNo", lineNo),
    "</WsUndoShipment>",
  ].join("");

  return wrapEnvelope(body);
};

// stateless mode outlet - setelah berhasil bayar
export const buildWsPostInvoiceSOXml = ({ docNo }) => {
  const body = [
    `<WsPostInvoiceSO xmlns="${NAV_CODEUNIT_NS}">`,
    xmlField("docNo", docNo),
    "</WsPostInvoiceSO>",
  ].join("");

  return wrapEnvelope(body);
};

const toLocalDateParts = (date) => {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  if (Number.isNaN(d.getTime())) return toLocalDateParts(new Date());
  return {
    yyyy: d.getFullYear(),
    mm: String(d.getMonth() + 1).padStart(2, "0"),
    dd: String(d.getDate()).padStart(2, "0"),
  };
};

/**
 * SalesHeader OrderDate (xmlport x50032): YYYY-MM-DD.
 * Jangan pakai DD-MM-YYYY — NAV ship menolak ("cant be evaluated into type date").
 */
export const formatNavOrderDate = (date) => {
  const { yyyy, mm, dd } = toLocalDateParts(date);
  return `${yyyy}-${mm}-${dd}`;
};

/**
 * PaymentJournal PostingDate (xmlport x50035): DD-MM-YYYY.
 * Kontrak CreateCashRcptJournal / regional batch cash receipt.
 */
export const formatNavCashRcptPostingDate = (date) => {
  const { yyyy, mm, dd } = toLocalDateParts(date);
  return `${dd}-${mm}-${yyyy}`;
};

/**
 * Setelah WsPostInvoiceSO: CreateCashRcptJournal (PaymentJournal x50035).
 * BatchName + BalAccountNo wajib dari config SOAP outlet (tanpa fallback).
 */
export const buildCreateCashRcptJournalXml = ({
  batchName,
  postingDate,
  documentNo,
  customerNo,
  customerName = "",
  invoiceNo,
  invoiceAmount,
  balAccountNo,
}) => {
  requireSoapDefault(batchName, "cashRcptBatchName");
  requireSoapDefault(balAccountNo, "cashRcptBalAccountNo");
  const body = [
    `<CreateCashRcptJournal xmlns="${NAV_CODEUNIT_NS}">`,
    "<xML_CashRcpt>",
    `<PaymentJournal xmlns="${NAV_XMLPORTS.paymentJournal}">`,
    xmlField("BatchName", batchName),
    xmlField("PostingDate", postingDate),
    xmlField("DocumentNo", documentNo),
    xmlField("CustomerNo", customerNo),
    xmlField("CustomerName", customerName),
    xmlField("InvoiceNo", invoiceNo),
    xmlField("InvoiceAmount", invoiceAmount),
    xmlField("BalAccountNo", balAccountNo),
    "</PaymentJournal>",
    "</xML_CashRcpt>",
    "</CreateCashRcptJournal>",
  ].join("");

  return wrapEnvelope(body);
};

/**
 * Validasi config SOAP outlet untuk CreateCashRcptJournal.
 * Dipanggil sebelum WsPostInvoiceSO agar SI tidak terposting lalu cash receipt gagal karena config kosong.
 */
export const requireCashRcptDefaults = (soapDefaults = {}) => ({
  customerNo: requireSoapDefault(soapDefaults.sellToCustNo, "sellToCustNo"),
  batchName: requireSoapDefault(
    soapDefaults.cashRcptBatchName,
    "cashRcptBatchName",
  ),
  balAccountNo: requireSoapDefault(
    soapDefaults.cashRcptBalAccountNo,
    "cashRcptBalAccountNo",
  ),
});

export const mapInvoiceToCashRcptPayload = (
  invoice,
  {
    salesInvoiceNo,
    tanggalBayar,
    soapDefaults = {},
  } = {},
) => {
  const { customerNo, batchName, balAccountNo } =
    requireCashRcptDefaults(soapDefaults);
  const customerName =
    soapDefaults.sellToCustName ||
    invoice?.customer?.name ||
    invoice?.customerName ||
    "";
  const invoiceNo = String(
    salesInvoiceNo || invoice?.navSalesInvoiceNo || "",
  ).trim();
  const documentNo = String(invoice?.navSalesOrderNo || "").trim();
  const amount = Number(invoice?.total);
  if (!invoiceNo) {
    throw new Error("InvoiceNo (SI) wajib untuk CreateCashRcptJournal");
  }
  if (!documentNo) {
    throw new Error("DocumentNo (SO) wajib untuk CreateCashRcptJournal");
  }
  if (!Number.isFinite(amount)) {
    throw new Error("InvoiceAmount (total) wajib untuk CreateCashRcptJournal");
  }

  return {
    batchName,
    postingDate: formatNavCashRcptPostingDate(
      tanggalBayar || invoice?.tanggalBayar || new Date(),
    ),
    documentNo,
    customerNo,
    customerName,
    invoiceNo,
    invoiceAmount: Math.round(amount),
    balAccountNo,
  };
};

export const buildGetInventoryByLocationMultipleXml = ({
  items = [],
  locationCode,
  operationName = NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE,
}) => {
  const inventoryLines = items.map((item) =>
    buildInventoryLineXml({
      itemNo: item.itemNo ?? item.sku,
      locationCode: item.locationCode ?? locationCode,
      quantity: item.quantity ?? 0,
    }),
  );

  const op =
    operationName || NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE;

  const body = [
    `<${op} xmlns="${NAV_CODEUNIT_NS}">`,
    "<xml_WSInventory>",
    inventoryLines.join(""),
    "</xml_WSInventory>",
    `</${op}>`,
  ].join("");

  return wrapEnvelope(body);
};

// Kontrak WSDL WSNav: satu SKU per request, hasil dikembalikan di tag inventory.
export const buildGetInventoryByLocationXml = ({
  itemNo,
  locationCode,
  inventory = 0,
  operationName = NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION,
}) => {
  const op = operationName || NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION;
  const body = [
    `<${op} xmlns="${NAV_CODEUNIT_NS}">`,
    xmlField("itemNo", itemNo),
    xmlField("locationCode", locationCode),
    xmlField("inventory", inventory),
    `</${op}>`,
  ].join("");

  return wrapEnvelope(body);
};

const buildSoapXmlByOperation = (operationKey, payload) => {
  switch (operationKey) {
    case NAV_SOAP_OPERATIONS.SALES_ORDER_AUTO_POSTING_SHIP:
      return buildSalesOrderAutoPostingShipXml(payload);
    case NAV_SOAP_OPERATIONS.GET_SALES_SHIPMENT_LINES:
      return buildGetSalesShipmentLinesXml(payload);
    case NAV_SOAP_OPERATIONS.WS_UNDO_SHIPMENT:
      return buildWsUndoShipmentXml(payload);
    case NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO:
      return buildWsPostInvoiceSOXml(payload);
    case NAV_SOAP_OPERATIONS.CREATE_CASH_RCPT_JOURNAL:
      return buildCreateCashRcptJournalXml(payload);
    case NAV_SOAP_OPERATIONS.GET_INVENTORY_ONLY_BY_LOCATION:
    case NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION:
      return buildGetInventoryByLocationXml({
        ...payload,
        operationName: operationKey,
      });
    case NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE:
    case NAV_SOAP_OPERATIONS.GET_STATELESS_INVENTORY:
      return buildGetInventoryByLocationMultipleXml({
        ...payload,
        operationName: operationKey,
      });
    default:
      throw new Error(`Operasi SOAP NAV tidak dikenal: ${operationKey}`);
  }
};

const formatXmlForLog = (xml) => {
  let depth = 0;
  return xml
    .replace(/>\s*</g, ">\n<")
    .replace(/<([\w:]+)([^>]*)>\n<\/\1>/g, "<$1$2></$1>")
    .split("\n")
    .map((line) => {
      const isClosing = /^<\//.test(line);
      const isSelfContained = /^<[^/!?][^>]*>.*<\/[^>]+>$/.test(line) || /\/>$/.test(line);
      if (isClosing) depth = Math.max(depth - 1, 0);
      const out = `${"  ".repeat(depth)}${line}`;
      if (!isClosing && !isSelfContained && /^<[^/!?]/.test(line)) depth += 1;
      return out;
    })
    .join("\n");
};

export const buildSoapXml = (operationKey, payload = {}) => {
  const xml = buildSoapXmlByOperation(operationKey, payload);
  if (process.env.NODE_ENV === "development") {
    const isInventory =
      operationKey === NAV_SOAP_OPERATIONS.GET_INVENTORY_ONLY_BY_LOCATION ||
      operationKey === NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION ||
      operationKey === NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE ||
      operationKey === NAV_SOAP_OPERATIONS.GET_STATELESS_INVENTORY;
    // Inventory di-hit per-SKU (banyak) — jangan flood console dengan full XML
    if (isInventory) {
      const n = payload?.items?.length || 0;
      const sample = (payload?.items || [])
        .slice(0, 3)
        .map((i) => i.itemNo || i.sku)
        .join(", ");
    } else {
      const divider = "=".repeat(20);
      console.log(
        `\n${divider} [SOAP NAV XML] ${operationKey} ${divider}\n${formatXmlForLog(xml)}\n${divider} [END] ${operationKey} ${divider}\n`,
      );
    }
  }
  return xml;
};

/**
 * Map invoice POS → payload SalesOrderAutoPostingShip.
 *
 * Wajib: DocumentNo, SellToCustNo, NoSeries, kodeInvoice (+ line ItemNo/Qty/UnitPrice/LineNo).
 * SOAP NAV tetap kirim tag ExtDoc, diisi dari kodeInvoice.
 * Opsional (diisi bila ada): OrderDate, LocationCode, SalespersonCode, SellToContact,
 *   LineDiscountAmount, Catatan; sisanya boleh kosong.
 */
export const mapInvoiceToSalesOrderPayload = (
  invoice,
  defaults = {},
  locationCode,
) => {
  const sellToCustNo = requireSoapDefault(
    defaults.sellToCustNo,
    "sellToCustNo",
  );
  const noSeries = requireSoapDefault(defaults.noSeries, "noSeries");
  const resolvedLocationCode = String(locationCode || "").trim();

  const documentNo = toNavDocumentNo(
    invoice.documentNo || invoice.navDocumentNo || invoice._id,
  );
  const lineStep = 1000;

  const toNum = (v) => {
    if (v == null || v === "") return 0;
    if (typeof v === "object" && v.$numberDecimal != null) {
      return Number(v.$numberDecimal);
    }
    return Number(v);
  };

  const lines = (invoice.currentBill || []).map((item, index) => {
    const relatedDiskon = (invoice.diskon || []).find(
      (diskon) =>
        diskon.sku === item.sku || diskon.description === item.description,
    );
    const potongan = Math.round(lineDiscountAmountOf(item, relatedDiskon));
    const lineDiscountAmount = potongan > 0 ? potongan : "";

    const qty = toNum(item.quantity) || 0;
    const unitPrice =
      toNum(item.RpHargaDasar) ||
      (qty ? toNum(item.totalRp) / qty : toNum(item.totalRp));

    return {
      documentNo,
      lineNo: (index + 1) * lineStep,
      itemNo: String(item.sku || "").trim(),
      qty,
      unitPrice,
      lineDiscountAmount,
      promoCode: "",
      uom: "",
      catatan: item.catatan || "",
    };
  });

  const salespersonRaw =
    typeof invoice.spg === "object"
      ? invoice.spg?.name || invoice.spg?.kode || invoice.salesPerson
      : invoice.spg || invoice.salesPerson || "";


  return {
    header: {
      documentNo,
      sellToCustNo,
      shiptToCode: "",
      orderDate: invoice.createdAt
        ? formatNavOrderDate(invoice.createdAt)
        : "",
      locationCode: resolvedLocationCode,
      dim1: "",
      customerPriceGrp: "",
      salespersonCode: toNavDocumentNo(salespersonRaw),
      sellToContact: "",
      noSeries,
      kodeInvoice: toNavDocumentNo(invoice.kodeInvoice || invoice._id),
    },
    lines,
  };
};

export { escapeXml, wrapEnvelope };

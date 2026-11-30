import test from "node:test";
import assert from "node:assert/strict";
import { postNavInvoiceAfterGatewayPaid } from "../utils/statelessBill/postNavInvoiceAfterGatewayPaid.js";
import { createStatelessBillService } from "../utils/statelessBill/statelessTransaction.js";
import { NAV_SOAP_OPERATIONS } from "../utils/soapNav/constants.js";

const OUTLET_ID = "outlet-stateless-1";

const createDeps = (initialInvoice) => {
  const invoices = new Map([[initialInvoice._id, initialInvoice]]);
  const soapCalls = [];
  let lockedBy = null;
  return {
    invoices,
    soapCalls,
    findOutlet: async (id) =>
      id === OUTLET_ID
        ? { _id: id, mode: "stateless", kodeOutlet: "LOC-01" }
        : null,
    findSoapConfig: async () => ({
      defaults: {
        noSeries: "SO",
        sellToCustNo: "CASH",
        sellToCustName: "CASH",
        cashRcptBatchName: "BATCH-TEST",
        cashRcptBalAccountNo: "BAL-TEST",
      },
    }),
    findInventoriesBySkus: async () => [],
    findInvoiceById: async (id) => invoices.get(id) || null,
    upsertInvoice: async (payload) => {
      const next = { ...(invoices.get(payload._id) || {}), ...payload };
      invoices.set(payload._id, next);
      return next;
    },
    claimInvoicePosting: async (id) => {
      if (lockedBy || invoices.get(id)?.navInvoicedAt) return false;
      lockedBy = id;
      return true;
    },
    releaseInvoicePosting: async () => {
      lockedBy = null;
    },
    isMidtransPaymentMethod: async (method) =>
      String(method || "").toLowerCase().includes("midtrans"),
    executeNavSoap: async ({ operationKey, payload }) => {
      soapCalls.push({ operationKey, payload });
      await new Promise((r) => setTimeout(r, 10));
      if (operationKey === NAV_SOAP_OPERATIONS.SALES_ORDER_AUTO_POSTING_SHIP) {
        return { parsed: { returnValue: `SO/RTL-1;SS/RTL-1` } };
      }
      if (operationKey === NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO) {
        return { parsed: { returnValue: `SI/RTL-1;${payload.docNo}` } };
      }
      if (operationKey === NAV_SOAP_OPERATIONS.CREATE_CASH_RCPT_JOURNAL) {
        return {
          parsed: { returnValue: `CRJ/${payload.invoiceNo || "OK"}` },
        };
      }
      throw new Error(`Unexpected SOAP op in test: ${operationKey}`);
    },
  };
};

const paidStatelessInvoice = () => ({
  _id: "LOC-01-ksr-260925120001",
  kodeInvoice: "LOKSR120001",
  outlet: OUTLET_ID,
  done: true,
  total: 10000,
  paymentMethod: "Midtrans",
  nomorTransaksi: "midtrans-trx-1",
  navDocumentNo: "LOC-01-ksr-260925120001",
  navSalesOrderNo: "SO/RTL-1",
  navShipmentNo: "SS/RTL-1",
  isPrintedCustomerBilling: true,
  currentBill: [{ sku: "SKU1", quantity: 1, harga: 10000 }],
});

test("Midtrans PAID sudah ship → WsPostInvoiceSO sekali, simpan SI", async () => {
  const deps = createDeps(paidStatelessInvoice());
  const service = createStatelessBillService(deps);

  const result = await postNavInvoiceAfterGatewayPaid({
    invoice: paidStatelessInvoice(),
    service,
  });

  assert.equal(result.posted, true);
  assert.equal(result.invoice.navSalesInvoiceNo, "SI/RTL-1");
  assert.ok(result.invoice.navCashRcptAt);
  assert.equal(deps.soapCalls.length, 2);
  assert.equal(
    deps.soapCalls[0].operationKey,
    NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO,
  );
  assert.equal(deps.soapCalls[0].payload.docNo, "SO/RTL-1");
  assert.equal(
    deps.soapCalls[1].operationKey,
    NAV_SOAP_OPERATIONS.CREATE_CASH_RCPT_JOURNAL,
  );
  assert.equal(deps.soapCalls[1].payload.invoiceNo, "SI/RTL-1");
  assert.equal(deps.soapCalls[1].payload.documentNo, "SO/RTL-1");
  assert.equal(deps.soapCalls[1].payload.batchName, "BATCH-TEST");
  assert.equal(deps.soapCalls[1].payload.balAccountNo, "BAL-TEST");
});

test("Notification Midtrans berulang tidak post dobel", async () => {
  const deps = createDeps(paidStatelessInvoice());
  const service = createStatelessBillService(deps);

  await postNavInvoiceAfterGatewayPaid({
    invoice: paidStatelessInvoice(),
    service,
  });
  const second = await postNavInvoiceAfterGatewayPaid({
    invoice: deps.invoices.get("LOC-01-ksr-260925120001"),
    service,
  });

  assert.equal(second.posted, false);
  assert.equal(second.skipped, "already_posted");
  assert.equal(deps.soapCalls.length, 2);
});

test("Webhook + polling mobile bersamaan → hanya satu WsPostInvoiceSO", async () => {
  const deps = createDeps(paidStatelessInvoice());
  const service = createStatelessBillService(deps);

  const [a, b] = await Promise.all([
    postNavInvoiceAfterGatewayPaid({
      invoice: paidStatelessInvoice(),
      service,
    }),
    service
      .bayar({ outletId: OUTLET_ID, invoiceId: "LOC-01-ksr-260925120001" })
      .catch((err) => ({ error: err })),
  ]);

  const postCalls = deps.soapCalls.filter(
    (c) => c.operationKey === NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO,
  );
  assert.equal(postCalls.length, 1);
  assert.ok(a.posted || b.action === "paid");
});

test("Midtrans PAID belum ship → SalesOrderAutoPostingShip lalu WsPostInvoiceSO", async () => {
  const invoice = {
    ...paidStatelessInvoice(),
    navDocumentNo: undefined,
    navShipmentNo: undefined,
  };
  const deps = createDeps(invoice);
  const service = createStatelessBillService(deps);

  const result = await postNavInvoiceAfterGatewayPaid({ invoice, service });

  assert.equal(result.posted, true);
  assert.equal(result.shipped, true);
  assert.equal(deps.soapCalls.length, 3);
  assert.equal(
    deps.soapCalls[0].operationKey,
    NAV_SOAP_OPERATIONS.SALES_ORDER_AUTO_POSTING_SHIP,
  );
  assert.equal(
    deps.soapCalls[1].operationKey,
    NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO,
  );
  assert.ok(result.invoice.navDocumentNo);
  assert.equal(result.invoice.navSalesInvoiceNo, "SI/RTL-1");
});

test("Cetak Bill Midtrans langsung ship (SO wajib di struk, tanpa PENDING PAYMENT)", async () => {
  const invoice = {
    ...paidStatelessInvoice(),
    done: false,
    navDocumentNo: undefined,
    navShipmentNo: undefined,
    navSalesOrderNo: undefined,
    navShipReturnValue: undefined,
    isPrintedCustomerBilling: false,
  };
  const deps = createDeps(invoice);
  const service = createStatelessBillService(deps);

  const printed = await service.cetakBill({
    outletId: OUTLET_ID,
    bill: {
      _id: invoice._id,
      kodeInvoice: invoice.kodeInvoice,
      currentBill: invoice.currentBill,
      paymentMethod: "Midtrans",
      salesPerson: invoice.salesPerson,
      spg: invoice.spg,
      total: 10000,
      subTotal: 10000,
    },
  });
  assert.equal(printed.action, "shipped");
  assert.equal(
    deps.soapCalls[0].operationKey,
    NAV_SOAP_OPERATIONS.SALES_ORDER_AUTO_POSTING_SHIP,
  );
  assert.ok(printed.invoice.navDocumentNo);
  assert.equal(printed.invoice.isPrintedCustomerBilling, true);

  // Setelah Midtrans lunas → post SI saja (ship sudah ada)
  deps.invoices.set(invoice._id, {
    ...deps.invoices.get(invoice._id),
    done: true,
  });
  const afterPay = await postNavInvoiceAfterGatewayPaid({
    invoice: deps.invoices.get(invoice._id),
    service,
  });
  assert.equal(afterPay.posted, true);
  assert.ok(
    deps.soapCalls.some(
      (c) => c.operationKey === NAV_SOAP_OPERATIONS.WS_POST_INVOICE_SO,
    ),
  );
  assert.ok(
    deps.soapCalls.some(
      (c) => c.operationKey === NAV_SOAP_OPERATIONS.CREATE_CASH_RCPT_JOURNAL,
    ),
  );
  assert.ok(afterPay.invoice.navCashRcptAt);
});

test("NAV gagal → error dikembalikan (webhook balas 500 → Midtrans retry)", async () => {
  const deps = createDeps(paidStatelessInvoice());
  deps.executeNavSoap = async () => {
    throw new Error("NAV timeout");
  };
  const service = createStatelessBillService(deps);

  const result = await postNavInvoiceAfterGatewayPaid({
    invoice: paidStatelessInvoice(),
    service,
  });
  assert.equal(result.posted, false);
  assert.match(result.error.message, /NAV timeout/);
  assert.equal(
    deps.invoices.get("LOC-01-ksr-260925120001").navInvoicedAt,
    undefined,
  );
});

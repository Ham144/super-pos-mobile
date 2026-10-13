import { Router } from "express";
import PaymentMethod from "../models/PaymentMethod.model.js";
import Invoice from "../models/invoice.model.js";
import Outlet from "../models/Outlet.model.js";
import {
  createPaymentTransaction,
  getMidtransTransactionStatus,
  isMidtransPaymentSuccessful,
  isMidtransProductionSync,
  loadMidtransKeysForOutlet,
  verifyMidtransNotificationSignature,
} from "../utils/midtrans.js";
import { findOrCreateCustomer } from "../utils/findOrCreateCustomer.js";
import { buildDefaultStatelessBillService } from "../controllers/statelessBill.controller.js";
import { postNavInvoiceAfterGatewayPaid } from "../utils/statelessBill/postNavInvoiceAfterGatewayPaid.js";
import { notifyPaymentWhatsappIfPossible } from "../utils/notifyPaymentWhatsapp.js";
import { buildInvoiceOutletMatch } from "../utils/invoiceOutletFilter.js";

const safeMidtransEnvLabel = () => {
  try {
    return isMidtransProductionSync() ? "production" : "sandbox";
  } catch {
    return "server key kosong";
  }
};

export const router = Router();

export const midtransWebhookRouter = Router();

const MIDTRANS_PENDING = "pending";
const MIDTRANS_CREATING = "creating";
/** Lock CREATING yang lebih lama dari ini dianggap macet (crash/timeout) — boleh retry. */
const MIDTRANS_CREATING_STALE_MS = 90_000;
const MIDTRANS_PAID = "paid";
const MIDTRANS_SYSTEM_KEY = "midtrans_default";
const MIDTRANS_SYSTEM_METHOD = "Midtrans";

const normalizeIdList = (value) =>
  [...new Set((Array.isArray(value) ? value : []).map((item) => String(item)).filter(Boolean))];

const normalizePaymentMethodPayload = (body) => {
  const discount =
    body.discount === "" || body.discount === undefined || body.discount === null
      ? undefined
      : Number(body.discount);
  const additionalFee =
    body.additional_fee === "" || body.additional_fee === undefined || body.additional_fee === null
      ? undefined
      : Number(body.additional_fee);

  if (discount !== undefined && Number.isNaN(discount)) {
    throw new Error("Diskon harus berupa angka");
  }

  if (additionalFee !== undefined && Number.isNaN(additionalFee)) {
    throw new Error("Biaya tambahan harus berupa angka");
  }

  return {
    method: String(body.method || "").trim(),
    discount,
    additional_fee: additionalFee,
    gatewayProvider: body.gatewayProvider === "midtrans" ? "midtrans" : null,
    status:
      typeof body.status === "boolean"
        ? body.status
        : String(body.status).toLowerCase() !== "false",
  };
};

const isSystemMidtransMethod = (paymentMethod) =>
  Boolean(
    paymentMethod &&
      (paymentMethod.isSystem ||
        paymentMethod.systemKey === MIDTRANS_SYSTEM_KEY ||
        paymentMethod.gatewayProvider === "midtrans"),
  );

const ensureSystemMidtransPaymentMethod = async () => {
  const existingMidtrans = await PaymentMethod.findOne({
    $or: [{ systemKey: MIDTRANS_SYSTEM_KEY }, { gatewayProvider: "midtrans" }],
  });

  const midtrans = existingMidtrans
    ? await PaymentMethod.findByIdAndUpdate(
        existingMidtrans._id,
        {
          $set: {
            method: MIDTRANS_SYSTEM_METHOD,
            discount: 0,
            additional_fee: 0,
            status: true,
            gatewayProvider: "midtrans",
            isSystem: true,
            systemKey: MIDTRANS_SYSTEM_KEY,
          },
        },
        { new: true, runValidators: true },
      )
    : await PaymentMethod.create({
        method: MIDTRANS_SYSTEM_METHOD,
        discount: 0,
        additional_fee: 0,
        status: true,
        gatewayProvider: "midtrans",
        isSystem: true,
        systemKey: MIDTRANS_SYSTEM_KEY,
      });

  await Outlet.updateMany({}, { $addToSet: { paymentList: midtrans._id } });
  return midtrans;
};

const validateOutletIds = async (outletIds = []) => {
  const normalizedOutletIds = normalizeIdList(outletIds);

  if (!normalizedOutletIds.length) {
    return normalizedOutletIds;
  }

  const existingOutlets = await Outlet.find({
    _id: { $in: normalizedOutletIds },
  }).select("_id");

  if (existingOutlets.length !== normalizedOutletIds.length) {
    const foundIds = new Set(existingOutlets.map((item) => String(item._id)));
    const missingOutletIds = normalizedOutletIds.filter((id) => !foundIds.has(id));
    const error = new Error(`Outlet tidak ditemukan: ${missingOutletIds.join(", ")}`);
    error.status = 404;
    error.missingOutletIds = missingOutletIds;
    throw error;
  }

  return normalizedOutletIds;
};

const syncPaymentMethodOutlets = async (paymentMethodId, outletIds = []) => {
  const normalizedOutletIds = await validateOutletIds(outletIds);

  await Outlet.updateMany({}, { $pull: { paymentList: paymentMethodId } });

  if (normalizedOutletIds.length) {
    await Outlet.updateMany(
      { _id: { $in: normalizedOutletIds } },
      { $addToSet: { paymentList: paymentMethodId } }
    );
  }

  return normalizedOutletIds;
};

const getGatewayStatus = (notification) => {
  if (isMidtransPaymentSuccessful(notification)) return MIDTRANS_PAID;
  if (notification.transaction_status === "pending") return MIDTRANS_PENDING;
  return "failed";
};

/** Hanya mode exact "stateless" yang butuh SO. null/offline/lain → path tanpa NAV. */
const isStatelessOutletMode = (mode) =>
  String(mode || "")
    .trim()
    .toLowerCase() === "stateless";

const isOfflineOutletMode = (mode) =>
  String(mode || "")
    .trim()
    .toLowerCase() === "offline";

/**
 * Mode untuk gate Midtrans order_id / SO:
 * 1) hint mobile "offline" selalu menang (UI kasir)
 * 2) mode outlet dari body.outletId (fresh DB)
 * 3) mode outlet hasil getInvoice
 * Hanya "stateless" yang mewajibkan navSalesOrderNo.
 */
const resolveMidtransOutletMode = async ({
  outlet,
  outletIdHint,
  outletModeHint,
}) => {
  const hint = String(outletModeHint || "")
    .trim()
    .toLowerCase();
  if (hint === "offline") return "offline";

  let mode = outlet?.mode || null;
  const oid = outletIdHint || outlet?._id || null;
  if (oid) {
    const fresh = await Outlet.findById(oid).select("mode").lean();
    if (fresh?.mode) mode = fresh.mode;
  }

  if (isOfflineOutletMode(mode)) return "offline";
  if (isStatelessOutletMode(mode)) return "stateless";
  // Mode kosong/aneh → treat as offline (jangan blokir Midtrans dengan gate SO)
  return mode || "offline";
};

/**
 * Midtrans order_id:
 * - stateless: No. Sales Order (navSalesOrderNo) setelah ship
 * - offline (atau mode tidak dikenal): kodeInvoice / _id (tidak ada SOAP / SO)
 * Midtrans hanya izinkan alphanumeric + - _ ~ . (max 50) — slash diganti '-'.
 * attempt > 1 ditambahkan supaya unik jika regenerate (order_id Midtrans one-time).
 */
const buildOrderId = (invoice, attempt, outletMode) => {
  const so = String(invoice.navSalesOrderNo || "").trim();

  let raw;
  if (isStatelessOutletMode(outletMode)) {
    if (!so || !/^SO\//i.test(so)) {
      const err = new Error(
        "navSalesOrderNo kosong / tidak valid — cetak bill (ship) dulu sebelum Midtrans.",
      );
      err.status = 400;
      err.code = "NAV_SO_MISSING";
      throw err;
    }
    raw = so;
  } else {
    // Offline / mode kosong: tidak punya SO NAV
    raw = String(invoice.kodeInvoice || invoice._id || "").trim();
    if (!raw) {
      const err = new Error(
        "kodeInvoice kosong — tidak bisa membuat order Midtrans (mode offline).",
      );
      err.status = 400;
      err.code = "ORDER_ID_MISSING";
      throw err;
    }
  }

  // mis. SO/RTL-26/09/00020 → SO-RTL-26-09-00020
  let base = raw.replace(/\//g, "-").replace(/[^a-zA-Z0-9\-_.~]/g, "");
  const n = Number(attempt) || 1;
  if (n > 1) {
    const suffix = `-${n}`;
    base = `${base.slice(0, Math.max(1, 50 - suffix.length))}${suffix}`;
  } else if (base.length > 50) {
    base = base.slice(0, 50);
  }
  return base;
};

/** Samakan dengan mobile billBelongsToOutlet — jangan andalkan findOne(kasirList). */
const billBelongsToOutlet = (billOrInvoice, outlet) => {
  if (!billOrInvoice || !outlet?.kodeOutlet) return false;
  const kode = String(outlet.kodeOutlet);
  const id = String(billOrInvoice._id || "");
  const kodeInvoice = String(billOrInvoice.kodeInvoice || "");

  if (billOrInvoice.outlet && String(billOrInvoice.outlet) === String(outlet._id)) {
    return true;
  }
  // Prefix `_id` + `-` agar kode pendek tidak nabrak (PR vs PRJ_JKT)
  if (id.startsWith(`${kode}-`)) return true;
  if (kodeInvoice.startsWith(kode)) return true;
  return false;
};

const getInvoiceForCurrentOutlet = async (req, { invoiceId, kodeInvoice }) => {
  // Pakai currentOutlet user — findOne({ kasirList }) bisa ambil outlet lain
  // kalau kasir masuk di beberapa outlet (tanpa user ganti outlet di UI).
  const currentOutletId =
    req.body?.outletId ||
    req.userDB?.currentOutlet ||
    req.user?.currentOutlet;

  let outlet = null;
  if (currentOutletId) {
    outlet = await Outlet.findById(currentOutletId).select("_id kodeOutlet mode");
  }
  // Fallback hanya jika currentOutlet kosong (akun lama)
  if (!outlet) {
    outlet = await Outlet.findOne({ kasirList: { $in: [req.userId] } }).select(
      "_id kodeOutlet mode",
    );
  }
  if (!outlet) return { error: "Outlet kasir tidak ditemukan", status: 403 };

  let invoice = null;
  if (invoiceId) {
    invoice = await Invoice.findById(invoiceId);
  }
  // Fallback: mobile _id bisa beda dari row sync lama yang sudah punya kodeInvoice sama
  if (!invoice && kodeInvoice) {
    invoice = await Invoice.findOne({ kodeInvoice });
  }

  if (!invoice) return { error: "Bill tidak terdaftar", status: 404, outlet };
  if (!billBelongsToOutlet(invoice, outlet)) {
    return { error: "Terjadi perubahan outlet pada akun anda, silahkan kembalikan terlebih dahulu untuk melanjutkan transaksi", status: 403, outlet };
  }

  return { invoice, outlet };
};

/** Upsert invoice dari snapshot bill mobile (offline sync belum jalan / midtrans butuh row di Mongo). */
const upsertInvoiceFromBillSnapshot = async (bill, outlet) => {
  if (!bill?._id || !bill?.kodeInvoice) {
    const error = new Error("Snapshot bill wajib punya _id dan kodeInvoice");
    error.status = 400;
    throw error;
  }

  if (!billBelongsToOutlet(bill, outlet)) {
    const error = new Error("Bill bukan milik outlet Anda");
    error.status = 403;
    throw error;
  }

  const spgId =
    typeof bill.spg === "object" ? bill.spg?._id || bill.spg?.id : bill.spg;
  let customerId;
  try {
    customerId = await findOrCreateCustomer(bill.customer);
  } catch (error) {
    console.error(
      "upsertInvoiceFromBillSnapshot customer:",
      error?.message || error,
    );
  }

  const payload = {
    currentBill: Array.isArray(bill.currentBill) ? bill.currentBill : [],
    diskon: bill.diskon || bill.diskons || [],
    promo: bill.promo || bill.promos || [],
    futureVoucher: bill.futureVoucher || bill.futureVouchers || [],
    implementedVoucher: bill.implementedVoucher || [],
    subTotal: Number(bill.subTotal ?? bill.cebelumDiskon ?? 0),
    total: Number(bill.total ?? bill.setelahDiskon ?? 0),
    salesPerson: bill.salesPerson,
    spg: spgId ? String(spgId) : "",
    paymentMethod: bill.paymentMethod,
    nomorTransaksi: bill.nomorTransaksi,
    outlet: outlet._id,
    isPrintedCustomerBilling: Boolean(bill.isPrintedCustomerBilling),
    isPrintedKwitansi: Boolean(bill.isPrintedKwitansi),
    done: Boolean(bill.done),
    isVoid: Boolean(bill.isVoid),
  };
  if (customerId) {
    payload.customer = customerId;
  }

  // Hindari E11000: kodeInvoice unik bisa sudah ada di _id lain (hasil sync)
  const existing =
    (await Invoice.findById(bill._id)) ||
    (await Invoice.findOne({ kodeInvoice: bill.kodeInvoice }));

  if (existing) {
    return Invoice.findByIdAndUpdate(
      existing._id,
      {
        $set: {
          ...payload,
          // Pertahankan kodeInvoice yang sudah di DB
          kodeInvoice: existing.kodeInvoice || bill.kodeInvoice,
        },
      },
      { new: true },
    );
  }

  return Invoice.create({
    _id: bill._id,
    kodeInvoice: bill.kodeInvoice,
    ...payload,
  });
};

const validateInvoiceForMidtrans = async (invoice, outletMode) => {
  await ensureSystemMidtransPaymentMethod();

  if (invoice.done) return "Bill telah selesai";
  if (invoice.isVoid || invoice.requestingVoid) {
    return "Bill telah dibatalkan atau sedang dalam proses pembatalan";
  }
  if (!invoice.isPrintedCustomerBilling) {
    return "Bill customer harus dicetak terlebih dahulu sebelum pembayaran gateway";
  }
  // Stateless saja: Snap order_id = SO setelah ship. Offline tidak punya / tidak butuh SO.
  if (isStatelessOutletMode(outletMode)) {
    const so = String(invoice.navSalesOrderNo || "").trim();
    if (!so || !/^SO\//i.test(so)) {
      return "Mode stateless: cetak bill (ship) dulu agar dapat No. SO, baru bayar Midtrans";
    }
  } else if (!String(invoice.kodeInvoice || invoice._id || "").trim()) {
    return "kodeInvoice kosong — tidak bisa membuat order Midtrans";
  }
  if (!invoice.currentBill?.length) return "Bill tidak memiliki barang di dalamnya";
  if (!Number.isInteger(Number(invoice.total)) || Number(invoice.total) <= 0) {
    return "Total bill harus berupa nominal Rupiah bulat dan lebih dari nol";
  }

  const paymentMethod = await PaymentMethod.findOne({
    method: invoice.paymentMethod,
    status: true,
  });
  if (paymentMethod?.gatewayProvider !== "midtrans") {
    return "Metode pembayaran bill ini tidak dikonfigurasi untuk Midtrans";
  }

  return null;
};

const applyMidtransStatus = async (notification) => {
  const orderId = notification.order_id;
  const invoice = await Invoice.findOne({ "paymentGateway.orderId": orderId }).populate(['customer']);
  if (!invoice) return { invoice: null, navPostError: null };

  const expectedAmount = Number(invoice.paymentGateway?.grossAmount);
  if (Number(notification.gross_amount) !== expectedAmount) {
    throw new Error("Nominal notification Midtrans tidak cocok dengan invoice");
  }

  const gatewayStatus = getGatewayStatus(notification);
  if (invoice.paymentGateway?.status === MIDTRANS_PAID && gatewayStatus !== MIDTRANS_PAID) {
    return { invoice, navPostError: null };
  }

  const gatewayUpdate = {
    "paymentGateway.status": gatewayStatus,
    "paymentGateway.transactionId": notification.transaction_id || "",
    "paymentGateway.paymentType": notification.payment_type || "",
    "paymentGateway.transactionStatus": notification.transaction_status || "",
    "paymentGateway.statusCode": String(notification.status_code || ""),
    "paymentGateway.fraudStatus": notification.fraud_status || "",
    "paymentGateway.transactionTime": notification.transaction_time
      ? new Date(notification.transaction_time)
      : undefined,
    "paymentGateway.settlementTime": notification.settlement_time
      ? new Date(notification.settlement_time)
      : undefined,
    "paymentGateway.notificationAt": new Date(),
  };

  const update = { $set: gatewayUpdate };
  if (gatewayStatus === MIDTRANS_PAID) {
    update.$set.done = true;
    update.$set.tanggalBayar = notification.settlement_time
      ? new Date(notification.settlement_time)
      : new Date();
    update.$set.nomorTransaksi = notification.transaction_id || orderId;
  }

  let updated = await Invoice.findOneAndUpdate(
    { _id: invoice._id, "paymentGateway.orderId": orderId },
    update,
    { new: true },
  ).populate("customer");

  // Stateless saja: lunas Midtrans → ship + WsPostInvoiceSO. Offline tanpa NAV.
  let navPost = null;
  if (gatewayStatus === MIDTRANS_PAID && updated) {
    const outletId = updated.outlet?._id || updated.outlet;
    const outletDoc = outletId
      ? await Outlet.findById(outletId).select("mode").lean()
      : null;
    if (isStatelessOutletMode(outletDoc?.mode)) {
      navPost = await postNavInvoiceAfterGatewayPaid({
        invoice: updated.toObject(),
        service: buildDefaultStatelessBillService(),
      });
      if (navPost.posted) {
        updated =
          (await Invoice.findById(invoice._id).populate("customer")) || updated;
      }
    }
  }

  // Hanya kirim saat baru lunas (hindari spam kalau notification Midtrans berulang)
  if (
    gatewayStatus === MIDTRANS_PAID &&
    invoice.paymentGateway?.status !== MIDTRANS_PAID
  ) {
    await notifyPaymentWhatsappIfPossible(updated);
  }

  return { invoice: updated, navPostError: navPost?.error || null };
};

const sendPaymentStatus = (res, invoice) => {
  const gateway = invoice.paymentGateway || {};
  return res.json({
    data: {
      invoiceId: invoice._id,
      kodeInvoice: invoice.kodeInvoice,
      status: gateway.status || "not_started",
      paid: gateway.status === MIDTRANS_PAID && invoice.done === true,
      transactionId: gateway.transactionId || null,
      paymentType: gateway.paymentType || null,
      orderId: gateway.orderId || null,
      navSalesInvoiceNo: invoice.navSalesInvoiceNo || null,
      navPosted: Boolean(invoice.navInvoicedAt || invoice.navSalesInvoiceNo),
    },
  });
};

const createMidtransTransaction = async (req, res) => {
  const {
    invoiceId,
    kodeInvoice,
    bill,
    outletMode: outletModeHint,
    outletId: outletIdHint,
  } = req.body;
  let orderId;
  let externalRequestStarted = false;

  try {
    if (!invoiceId && !kodeInvoice) {
      return res.status(400).json({ message: "invoiceId atau kodeInvoice wajib diisi" });
    }

    let result = await getInvoiceForCurrentOutlet(req, {
      invoiceId,
      kodeInvoice: bill?.kodeInvoice || kodeInvoice,
    });

    // Offline bill hidup di AsyncStorage dulu — kalau belum ada di Mongo, upsert dari snapshot mobile
    if (result.error === "Bill tidak terdaftar" && bill && result.outlet) {
      const upserted = await upsertInvoiceFromBillSnapshot(bill, result.outlet);
      result = { invoice: upserted, outlet: result.outlet };
    }

    if (result.error) return res.status(result.status).json({ message: result.error });

    const { invoice, outlet } = result;
    const outletMode = await resolveMidtransOutletMode({
      outlet,
      outletIdHint: outletIdHint || outlet?._id,
      outletModeHint,
    });
    const validationError = await validateInvoiceForMidtrans(invoice, outletMode);
    if (validationError) {
      return res.status(400).json({
        message: validationError,
        code: isStatelessOutletMode(outletMode) ? "NAV_SO_MISSING" : undefined,
        outletMode,
      });
    }

    const gateway = invoice.paymentGateway || {};
    if (gateway.status === MIDTRANS_PAID) {
      return res.status(409).json({ message: "Bill telah dibayar melalui Midtrans" });
    }
    if (gateway.status === MIDTRANS_PENDING) {
      if (gateway.snapToken && gateway.redirectUrl) {
        return res.json({
          message: "Menggunakan transaksi Midtrans yang masih menunggu pembayaran",
          data: { token: gateway.snapToken, redirectUrl: gateway.redirectUrl, orderId: gateway.orderId },
        });
      }
      return res.status(409).json({
        message: "Transaksi Midtrans sebelumnya masih menunggu. Hubungi administrator sebelum membuat transaksi baru.",
      });
    }
    if (gateway.status === MIDTRANS_CREATING) {
      const creatingAtMs = gateway.creatingAt
        ? new Date(gateway.creatingAt).getTime()
        : 0;
      const ageMs = creatingAtMs ? Date.now() - creatingAtMs : Infinity;
      // Lock baru (< 90s): minta tunggu. Lock macet (crash/timeout lama / tanpa creatingAt): buka.
      if (ageMs < MIDTRANS_CREATING_STALE_MS) {
        return res.status(409).json({
          message:
            "Pembuatan transaksi pembayaran masih diproses — tunggu sebentar lalu coba lagi",
          code: "MIDTRANS_CREATING",
          retryAfterMs: Math.max(0, MIDTRANS_CREATING_STALE_MS - ageMs),
        });
      }
      await Invoice.updateOne(
        { _id: invoice._id, "paymentGateway.status": MIDTRANS_CREATING },
        { $set: { "paymentGateway.status": "failed" } },
      );
      gateway.status = "failed";
    }

    // Cek key Midtrans SEBELUM lock CREATING — key kosong jangan macetin bill
    const midtransOutletId =
      invoice.outlet || result.outlet?._id || result.outlet;
    try {
      await loadMidtransKeysForOutlet(midtransOutletId);
    } catch (keyErr) {
      return res.status(keyErr.statusCode || 400).json({
        message:
          keyErr.message ||
          "Midtrans belum dikonfigurasi untuk outlet ini. Isi Client/Server Key di Outlet.",
        code: keyErr.code || "MIDTRANS_KEY_MISSING",
      });
    }

    const attempt = Number(gateway.attempt || 0) + 1;
    orderId = buildOrderId(invoice, attempt, outletMode);
    const lock = await Invoice.findOneAndUpdate(
      {
        _id: invoice._id,
        done: { $ne: true },
        "paymentGateway.status": { $nin: [MIDTRANS_CREATING, MIDTRANS_PAID] },
      },
      {
        $set: {
          paymentGateway: {
            provider: "midtrans",
            orderId,
            attempt,
            status: MIDTRANS_CREATING,
            grossAmount: Number(invoice.total),
            creatingAt: new Date(),
          },
        },
      },
      { new: true },
    );
    if (!lock) {
      return res.status(409).json({
        message: "Bill tidak dapat diproses untuk pembayaran — coba lagi sebentar",
      });
    }

    const customerLabel =
      typeof invoice.customer === "string"
        ? invoice.customer
        : invoice.customer?.name || "";
    // Baru anggap "sudah ke Midtrans" saat Snap create dipanggil (bukan saat lock lokal)
    externalRequestStarted = true;
    const transaction = await createPaymentTransaction({
      orderId,
      grossAmount: Number(invoice.total),
      customerDetails: customerLabel
        ? { first_name: String(customerLabel).slice(0, 50) }
        : undefined,
      outletId: midtransOutletId,
    });

    await Invoice.findOneAndUpdate(
      { _id: invoice._id, "paymentGateway.orderId": orderId },
      {
        $set: {
          "paymentGateway.status": MIDTRANS_PENDING,
          "paymentGateway.snapToken": transaction.token,
          "paymentGateway.redirectUrl": transaction.redirect_url,
        },
      },
    );

    return res.json({
      message: "Berhasil generate token pembayaran",
      data: { token: transaction.token, redirectUrl: transaction.redirect_url, orderId },
    });
  } catch (error) {
    console.error(
      `Gagal membuat transaksi Midtrans (env: ${safeMidtransEnvLabel()}, http: ${error?.httpStatusCode ?? "-"}):`,
      error,
    );
    // Once a request reached Midtrans, an uncertain network/storage failure must
    // remain locked. Retrying with a new order could charge the customer twice.
    // 4xx Midtrans / key belum diisi / env mismatch = pasti tidak ada charge → unlock.
    const httpStatus = Number(error?.httpStatusCode || error?.statusCode || error?.status);
    const rejectedByMidtrans = httpStatus >= 400 && httpStatus < 500;
    const configRejected = [
      "MIDTRANS_KEY_MISSING",
      "MIDTRANS_KEY_ENV_MISMATCH",
      "MIDTRANS_OUTLET_REQUIRED",
      "MIDTRANS_OUTLET_MISSING",
    ].includes(error?.code);
    if (
      (!externalRequestStarted || rejectedByMidtrans || configRejected) &&
      (invoiceId || kodeInvoice)
    ) {
      await Invoice.findOneAndUpdate(
        invoiceId
          ? { _id: invoiceId, "paymentGateway.status": MIDTRANS_CREATING }
          : { kodeInvoice, "paymentGateway.status": MIDTRANS_CREATING },
        { $set: { "paymentGateway.status": "failed" } },
      );
    }
    return res.status(error.status || error.statusCode || 500).json({
      message: error?.message || "Gagal generate token payment gateway",
      code: error?.code,
    });
  }
};

router.post("/midtrans/transaction", createMidtransTransaction);
// Compatibility path for the endpoint created previously.
router.post("/request-token", createMidtransTransaction);

router.get("/midtrans/status/:invoiceId", async (req, res) => {
  try {
    const result = await getInvoiceForCurrentOutlet(req, {
      invoiceId: req.params.invoiceId,
    });
    if (result.error) {
      return res.status(result.status).json({ message: result.error });
    }

    let { invoice } = result;
    const gateway = invoice.paymentGateway || {};

    if (
      gateway.provider === "midtrans" &&
      gateway.orderId &&
      gateway.status === MIDTRANS_PENDING
    ) {
      try {
        const status = await getMidtransTransactionStatus(
          gateway.orderId,
          invoice.outlet || result.outlet?._id || result.outlet,
        );
        invoice = (await applyMidtransStatus(status)).invoice || invoice;
      } catch (midtransError) {
        // Snap token sudah dibuat, tapi Core API /v2/{order_id}/status sering 404
        // sampai customer memilih metode / transaksi benar-benar terbentuk.
        // Anggap masih pending — jangan gagalkan polling mobile.
        const midtrans404 =
          midtransError?.httpStatusCode == 404 ||
          midtransError?.ApiResponse?.status_code == "404" ||
          /Transaction doesn't exist/i.test(
            midtransError?.ApiResponse?.status_message ||
              midtransError?.message ||
              "",
          );

        if (!midtrans404) {
          throw midtransError;
        }
      }
    }

    return sendPaymentStatus(res, invoice);
  } catch (error) {
    console.error("Gagal memeriksa status Midtrans:", error);
    return res
      .status(502)
      .json({ message: "Gagal memeriksa status pembayaran Midtrans" });
  }
});

midtransWebhookRouter.post("/notification", async (req, res) => {
  try {
    if (!(await verifyMidtransNotificationSignature(req.body))) {
      return res.status(403).json({ message: "Signature notification Midtrans tidak valid" });
    }
    const { invoice, navPostError } = await applyMidtransStatus(req.body);
    if (!invoice) return res.status(404).json({ message: "Order Midtrans tidak ditemukan" });
    // Non-2xx → Midtrans kirim ulang notification, WsPostInvoiceSO dicoba lagi
    if (navPostError) {
      return res.status(500).json({
        message: "Pembayaran tercatat, tapi WsPostInvoiceSO NAV gagal",
      });
    }
    return res.status(200).json({ message: "Notification diterima" });
  } catch (error) {
    console.error("Gagal memproses notification Midtrans:", error);
    return res.status(500).json({ message: "Gagal memproses notification Midtrans" });
  }
});

// old payment offline fallback

router.get("/getAllPaymentMethod", async (req, res) => {
  try {
    await ensureSystemMidtransPaymentMethod();
    const { outletId } = req.query;

    if (outletId && outletId !== "all") {
      const outlet = await Outlet.findById(outletId).select("paymentList");
      if (!outlet) {
        return res.status(404).json({ message: "Outlet tidak ditemukan" });
      }

      const paymentMethodIds = normalizeIdList(outlet.paymentList);
      const paymentMethods = await PaymentMethod.find({
        _id: { $in: paymentMethodIds },
      });
      return res.status(200).json(paymentMethods);
    }

    const paymentMethods = await PaymentMethod.find();
    res.status(200).json(paymentMethods);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


router.post("/createPaymentMethod", async (req, res) => {
  let createdPaymentMethod = null;
  try {
    await ensureSystemMidtransPaymentMethod();
    const payload = normalizePaymentMethodPayload(req.body);
    if (!payload.method) {
      return res.status(400).json({ message: "Nama metode pembayaran wajib diisi" });
    }

    if (payload.gatewayProvider === "midtrans") {
      return res.status(400).json({
        message:
          "Midtrans adalah metode sistem dan tidak dibuat manual dari halaman ini",
      });
    }

    const outletIds = await validateOutletIds(req.body?.outletIds);
    createdPaymentMethod = await PaymentMethod.create({
      ...payload,
      isSystem: false,
      systemKey: null,
    });
    await syncPaymentMethodOutlets(createdPaymentMethod._id, outletIds);
    res.status(201).json(createdPaymentMethod);
  } catch (error) {
    if (createdPaymentMethod?._id) {
      await PaymentMethod.findByIdAndDelete(createdPaymentMethod._id);
    }
    const status = error?.status || 500;
    res.status(status).json({ message: error.message });
  }
});

router.put("/updatePaymentMethod/:id", async (req, res) => {
  try {
    await ensureSystemMidtransPaymentMethod();
    const { id } = req.params;
    const paymentMethod = await PaymentMethod.findById(id);
    if (!paymentMethod) {
      return res.status(404).json({ message: "Metode pembayaran tidak ditemukan" });
    }

    if (isSystemMidtransMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Metode pembayaran sistem Midtrans tidak bisa diubah dari halaman ini",
      });
    }

    const payload = normalizePaymentMethodPayload(req.body);
    if (!payload.method) {
      return res.status(400).json({ message: "Nama metode pembayaran wajib diisi" });
    }

    if (payload.gatewayProvider === "midtrans") {
      return res.status(400).json({
        message:
          "Midtrans adalah metode sistem dan tidak bisa dijadikan metode manual",
      });
    }

    const outletIds = await validateOutletIds(req.body?.outletIds);
    const updatedPaymentMethod = await PaymentMethod.findByIdAndUpdate(
      id,
      {
        $set: {
          ...payload,
          isSystem: false,
          systemKey: null,
        },
      },
      { new: true }
    );

    await syncPaymentMethodOutlets(updatedPaymentMethod._id, outletIds);

    res.status(200).json(updatedPaymentMethod);
  } catch (error) {
    const status = error?.status || 500;
    res.status(status).json({ message: error.message });
  }
});

// Route untuk menghapus metode pembayaran
router.delete("/deletePaymentMethod/:id", async (req, res) => {
  try {
    await ensureSystemMidtransPaymentMethod();
    const { id } = req.params;
    const paymentMethod = await PaymentMethod.findById(id);

    if (!paymentMethod) {
      return res
        .status(404)
        .json({ message: "Metode pembayaran tidak ditemukan" });
    }

    if (isSystemMidtransMethod(paymentMethod)) {
      return res.status(400).json({
        message: "Metode pembayaran sistem Midtrans tidak bisa dihapus",
      });
    }

    const deletedPaymentMethod = await PaymentMethod.findByIdAndDelete(id);

    if (!deletedPaymentMethod) {
      return res
        .status(404)
        .json({ message: "Metode pembayaran tidak ditemukan" });
    }

    await Outlet.updateMany({}, { $pull: { paymentList: id } });

    res.status(200).json({ message: "Metode pembayaran berhasil dihapus" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Route untuk mengaktifkan/menonaktifkan metode pembayaran
router.patch("/togglePaymentMethodStatus/:id", async (req, res) => {
  try {
    await ensureSystemMidtransPaymentMethod();
    const { id } = req.params;
    const paymentMethod = await PaymentMethod.findById(id);

    if (!paymentMethod) {
      return res
        .status(404)
        .json({ message: "Metode pembayaran tidak ditemukan" });
    }

    if (isSystemMidtransMethod(paymentMethod)) {
      return res.status(400).json({
        message:
          "Metode pembayaran sistem Midtrans tidak bisa dinonaktifkan",
      });
    }

    // Toggle status (true menjadi false atau sebaliknya)
    paymentMethod.status = !paymentMethod.status;
    await paymentMethod.save();

    const statusMessage = paymentMethod.status ? "diaktifkan" : "dinonaktifkan";
    res.status(200).json({
      message: `Metode pembayaran berhasil ${statusMessage}`,
      paymentMethod,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

//endpoint untuk get invoices by payment method saat diklik di page sales report
router.get("/getInvoicesByPaymentMethod/:id", async (req, res) => {
  try {
    const { id } = req.params; // payment method id
    const { startDate, endDate, transactionStatus, outlet } = req.query;

    console.log(id, startDate, endDate, transactionStatus, outlet);

    // Buat filter untuk query
    const filter = {
      paymentMethod: id, // Filter berdasarkan payment method dari params
    };

    // Cocokkan invoice baru dan legacy untuk outlet yang sama.
    if (
      outlet &&
      outlet !== "all" &&
      outlet !== "undefined" &&
      outlet !== "null"
    ) {
      Object.assign(filter, await buildInvoiceOutletMatch(outlet));
    }

    // Filter tanggal
    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) {
        const startDateObj = new Date(startDate);
        startDateObj.setHours(0, 0, 0, 0);
        filter.createdAt.$gte = startDateObj;
      }
      if (endDate) {
        const endDateObj = new Date(endDate);
        endDateObj.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = endDateObj;
      }
    }

    // Filter berdasarkan transactionStatus
    if (transactionStatus && transactionStatus !== "all") {
      if (transactionStatus === "success") {
        filter.done = true;
        filter.isVoid = { $ne: true };
      } else if (transactionStatus === "void") {
        filter.isVoid = true;
      } else if (transactionStatus === "pending") {
        filter.done = false;
        filter.isVoid = { $ne: true };
      }
    }

    // Logging filter untuk debugging
    console.log(
      "Filter invoices by payment method:",
      JSON.stringify(filter, null, 2)
    );

    // Find invoices with the filter
    const invoices = await Invoice.find(filter).sort({ createdAt: -1 });

    // Count total amount
    const totalAmount = invoices.reduce(
      (total, invoice) => total + (invoice.total || 0),
      0
    );

    // Return response
    res.status(200).json({
      success: true,
      count: invoices.length,
      totalAmount,
      data: invoices,
    });
  } catch (error) {
    console.error("Error getting invoices by payment method:", error);
    res.status(500).json({
      success: false,
      message: "Gagal mendapatkan invoice berdasarkan metode pembayaran",
      error: error.message,
    });
  }
});


export default router;

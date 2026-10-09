import midtransClient from "midtrans-client";
import crypto from "crypto";
import Outlet from "../models/Outlet.model.js";
import Invoice from "../models/invoice.model.js";

/** Cache per outletId — invalidate on outlet save. */
const cacheByOutlet = new Map();
const CACHE_MS = 30_000;

const isSandboxKey = (key) => String(key || "").startsWith("SB-");

/**
 * Tolak campuran sandbox/production.
 * Endpoint Snap/CoreApi SELALU mengikuti prefix key (SB- = sandbox).
 * `enforceProductionFlag`: saat simpan config — checkbox harus cocok dengan key.
 */
export const assertMidtransKeyEnvironment = ({
  serverKey,
  clientKey,
  isProductionOverride,
  enforceProductionFlag = false,
}) => {
  const server = String(serverKey || "").trim();
  const client = String(clientKey || "").trim();

  if (!server) {
    const err = new Error(
      "Midtrans Server Key belum dikonfigurasi untuk outlet ini",
    );
    err.statusCode = 500;
    err.code = "MIDTRANS_KEY_MISSING";
    throw err;
  }
  if (!client) {
    const err = new Error(
      "Midtrans Client Key belum dikonfigurasi untuk outlet ini",
    );
    err.statusCode = 500;
    err.code = "MIDTRANS_KEY_MISSING";
    throw err;
  }

  const serverSandbox = isSandboxKey(server);
  const clientSandbox = isSandboxKey(client);
  if (serverSandbox !== clientSandbox) {
    const err = new Error(
      "Client key dan Server key Midtrans beda environment (SB- sandbox vs production). Tolak — risiko transaksi tertahan.",
    );
    err.statusCode = 500;
    err.code = "MIDTRANS_KEY_ENV_MISMATCH";
    throw err;
  }

  const keyIsProduction = !serverSandbox;

  if (enforceProductionFlag) {
    if (isProductionOverride === true && !keyIsProduction) {
      const err = new Error(
        "Mode Production dicentang tetapi key berawalan SB- (sandbox). Tolak — jangan pakai token development di production.",
      );
      err.statusCode = 400;
      err.code = "MIDTRANS_KEY_ENV_MISMATCH";
      throw err;
    }
    if (isProductionOverride === false && keyIsProduction) {
      const err = new Error(
        "Mode Production tidak dicentang tetapi key production (bukan SB-). Centang Production atau ganti ke key sandbox.",
      );
      err.statusCode = 400;
      err.code = "MIDTRANS_KEY_ENV_MISMATCH";
      throw err;
    }
  }

  return { serverKey: server, clientKey: client, isProduction: keyIsProduction };
};

/**
 * Sumber tunggal: Outlet. Tidak ada fallback .env / SystemConfig (bahaya salah merchant).
 * Isi key lewat Outlet CRUD atau seed migrateMidtransKeysToOutlets.
 */
export const loadMidtransKeysForOutlet = async (outletId) => {
  const id = outletId ? String(outletId) : "";
  if (!id) {
    const err = new Error("outletId wajib untuk Midtrans");
    err.statusCode = 400;
    err.code = "MIDTRANS_OUTLET_REQUIRED";
    throw err;
  }

  const now = Date.now();
  const hit = cacheByOutlet.get(id);
  if (hit && now - hit.at < CACHE_MS) return hit.keys;

  const outlet = await Outlet.findById(id)
    .select("midtransClientKey midtransServerKey midtransIsProduction kodeOutlet")
    .lean();
  if (!outlet) {
    const err = new Error(`Outlet tidak ditemukan (${id})`);
    err.statusCode = 404;
    err.code = "MIDTRANS_OUTLET_MISSING";
    throw err;
  }

  const serverKey = String(outlet.midtransServerKey || "").trim();
  const clientKey = String(outlet.midtransClientKey || "").trim();
  if (!serverKey || !clientKey) {
    const err = new Error(
      `Midtrans belum dikonfigurasi untuk outlet ${outlet.kodeOutlet || id}. Isi Client/Server Key di Outlet → Integrasi.`,
    );
    err.statusCode = 400;
    err.code = "MIDTRANS_KEY_MISSING";
    throw err;
  }

  const resolved = assertMidtransKeyEnvironment({
    serverKey,
    clientKey,
    enforceProductionFlag: false,
  });

  cacheByOutlet.set(id, { keys: resolved, at: now });
  return resolved;
};

/** Invalidate one outlet or all. */
export const clearMidtransKeyCache = (outletId) => {
  if (outletId) {
    cacheByOutlet.delete(String(outletId));
    return;
  }
  cacheByOutlet.clear();
};

const getClientConfigForOutlet = async (outletId) => {
  const keys = await loadMidtransKeysForOutlet(outletId);
  return {
    isProduction: keys.isProduction,
    serverKey: keys.serverKey,
    clientKey: keys.clientKey,
  };
};

const getSnapClient = async (outletId) =>
  new midtransClient.Snap(await getClientConfigForOutlet(outletId));
const getCoreApiClient = async (outletId) =>
  new midtransClient.CoreApi(await getClientConfigForOutlet(outletId));

export const createPaymentTransaction = async ({
  orderId,
  grossAmount,
  customerDetails,
  outletId,
}) => {
  const parameter = {
    transaction_details: {
      order_id: orderId,
      gross_amount: grossAmount,
    },
    ...(customerDetails?.email ? { customer_details: customerDetails } : {}),
  };

  return (await getSnapClient(outletId)).createTransaction(parameter);
};

export const getMidtransTransactionStatus = async (orderId, outletId) =>
  (await getCoreApiClient(outletId)).transaction.status(orderId);

export const isMidtransProduction = async (outletId) => {
  const keys = await loadMidtransKeysForOutlet(outletId);
  return keys.isProduction;
};

export const isMidtransProductionSync = (outletId) => {
  if (!outletId) return false;
  const hit = cacheByOutlet.get(String(outletId));
  return hit ? hit.keys.isProduction : false;
};

/**
 * Verifikasi signature dengan server key outlet pemilik invoice (order_id).
 */
export const verifyMidtransNotificationSignature = async (notification) => {
  const { order_id, status_code, gross_amount, signature_key } = notification;
  if (!order_id || !status_code || !gross_amount || !signature_key) {
    return false;
  }

  const invoice = await Invoice.findOne({ "paymentGateway.orderId": order_id })
    .select("outlet")
    .lean();
  if (!invoice?.outlet) {
    return false;
  }

  let serverKey;
  try {
    const keys = await loadMidtransKeysForOutlet(invoice.outlet);
    serverKey = keys.serverKey;
  } catch {
    return false;
  }

  const expected = crypto
    .createHash("sha512")
    .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
    .digest("hex");

  const expectedBuffer = Buffer.from(expected, "hex");
  const receivedBuffer = Buffer.from(String(signature_key), "hex");
  return (
    expectedBuffer.length === receivedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  );
};

export const isMidtransPaymentSuccessful = (notification) =>
  String(notification.status_code) === "200" &&
  ["settlement", "capture"].includes(notification.transaction_status) &&
  (!notification.fraud_status || notification.fraud_status === "accept");

export const getPublicOutletMidtransConfig = (outlet) => {
  const clientKey = String(outlet?.midtransClientKey || "").trim();
  const serverKey = String(outlet?.midtransServerKey || "").trim();
  const mask = (value = "") => {
    const token = String(value || "");
    if (!token) return "";
    if (token.length <= 8) return "*".repeat(token.length);
    return `${token.slice(0, 4)}${"*".repeat(Math.max(token.length - 8, 0))}${token.slice(-4)}`;
  };
  return {
    hasClientKey: Boolean(clientKey),
    hasServerKey: Boolean(serverKey),
    maskedClientKey: mask(clientKey),
    maskedServerKey: mask(serverKey),
    midtransIsProduction: Boolean(outlet?.midtransIsProduction),
    isSandbox: Boolean(serverKey || clientKey) && isSandboxKey(serverKey || clientKey),
  };
};

/** Admin list/detail: key ter-mask (bukan plaintext). */
export const sanitizeOutletMidtransForAdmin = (outlet) => {
  if (!outlet) return outlet;
  const raw = outlet.toObject ? outlet.toObject() : { ...outlet };
  const pub = getPublicOutletMidtransConfig(raw);
  return {
    ...raw,
    midtransClientKey: pub.maskedClientKey,
    midtransServerKey: pub.maskedServerKey,
    hasMidtransClientKey: pub.hasClientKey,
    hasMidtransServerKey: pub.hasServerKey,
    midtransIsSandbox: pub.isSandbox,
  };
};

/** Mobile / kasir: jangan kirim key sama sekali. */
export const stripOutletMidtransSecrets = (outlet) => {
  if (!outlet) return outlet;
  const raw = outlet.toObject ? outlet.toObject() : { ...outlet };
  const hasKeys = Boolean(
    String(raw.midtransClientKey || "").trim() &&
      String(raw.midtransServerKey || "").trim(),
  );
  delete raw.midtransClientKey;
  delete raw.midtransServerKey;
  return {
    ...raw,
    hasMidtransKeys: hasKeys,
    midtransIsProduction: Boolean(raw.midtransIsProduction),
  };
};

import Outlet from "../models/Outlet.model.js";
import Soap from "../models/Soap.model.js";
import Invoice from "../models/invoice.model.js";
import InventoryRefrensi from "../models/InventoryRefrensi.model.js";
import PaymentMethod from "../models/PaymentMethod.model.js";
import mongoose from "mongoose";
import { executeNavSoap, checkInventoryByOutlet } from "../utils/soapNav/client.js";
import { createStatelessBillService } from "../utils/statelessBill/statelessTransaction.js";
import { findOrCreateCustomer } from "../utils/findOrCreateCustomer.js";
import { notifyPaymentWhatsappIfPossible } from "../utils/notifyPaymentWhatsapp.js";
import { NAV_SOAP_OPERATIONS } from "../utils/soapNav/constants.js";

const INVOICE_POSTING_LOCK_MS = 2 * 60 * 1000;

const upsertInvoiceDoc = async (payload) => {
  const { _id, ...rest } = payload;
  if (!_id) {
    throw new Error("_id invoice wajib");
  }

  // Jaga-jaga: jangan $set customer string (CastError ObjectId)
  if (
    rest.customer != null &&
    !(
      mongoose.Types.ObjectId.isValid(rest.customer) &&
      String(new mongoose.Types.ObjectId(rest.customer)) === String(rest.customer)
    )
  ) {
    delete rest.customer;
  }

  const attemptUpsert = async (kodeInvoice) =>
    Invoice.findByIdAndUpdate(
      _id,
      { $set: { ...rest, _id, ...(kodeInvoice ? { kodeInvoice } : {}) } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

  try {
    return await attemptUpsert(rest.kodeInvoice);
  } catch (error) {
    // E11000: kodeInvoice bentrok dengan dokumen lain (format lama outlet+kasir+YYMM)
    if (error?.code !== 11000 || !rest.kodeInvoice) {
      throw error;
    }

    const conflict = await Invoice.findOne({
      kodeInvoice: rest.kodeInvoice,
    })
      .select("_id")
      .lean();

    // Bill ini sudah ada dengan _id sama — retry update tanpa upsert race
    if (conflict && String(conflict._id) === String(_id)) {
      return Invoice.findByIdAndUpdate(
        _id,
        { $set: { ...rest, _id } },
        { new: true },
      ).lean();
    }

    // Pakai kode unik baru agar cetak/ship tetap jalan
    const uniqueKode = `${rest.kodeInvoice}${String(Date.now()).slice(-6)}`;
    console.warn(
      `kodeInvoice duplikat (${rest.kodeInvoice}) → ${uniqueKode}`,
    );
    return attemptUpsert(uniqueKode);
  }
};

export const buildDefaultStatelessBillService = () =>
  createStatelessBillService({
    findOutlet: (outletId) =>
      Outlet.findById(outletId)
        .select(
          "mode kodeOutlet namaOutlet defaultNoSeries defaultSellToCustNo defaultSellToCustName",
        )
        .lean(),
    findSoapConfig: (outletId) => Soap.findOne({ outlet: outletId }).lean(),
    findInventoriesBySkus: (outletId, skus) =>
      InventoryRefrensi.find({
        outlet: outletId,
        sku: { $in: skus },
      })
        .select("sku RpHargaLowest RpHargaDasar")
        .lean(),
    findInvoiceById: (id) => Invoice.findById(id).lean(),
    upsertInvoice: upsertInvoiceDoc,
    executeNavSoap,
    findOrCreateCustomer,
    claimInvoicePosting: async (invoiceId) => {
      const staleBefore = new Date(Date.now() - INVOICE_POSTING_LOCK_MS);
      const claimed = await Invoice.findOneAndUpdate(
        {
          _id: invoiceId,
          navInvoicedAt: null,
          $or: [
            { navInvoicingAt: null },
            { navInvoicingAt: { $lt: staleBefore } },
          ],
        },
        { $set: { navInvoicingAt: new Date() } },
        { new: true },
      )
        .select("_id")
        .lean();
      return Boolean(claimed);
    },
    releaseInvoicePosting: (invoiceId) =>
      Invoice.updateOne({ _id: invoiceId }, { $set: { navInvoicingAt: null } }),
    notifyPaymentWhatsapp: (invoice) =>
      notifyPaymentWhatsappIfPossible(invoice),
    isMidtransPaymentMethod: async (methodName) => {
      if (!methodName) return false;
      const pm = await PaymentMethod.findOne({
        method: methodName,
        status: true,
      })
        .select("gatewayProvider")
        .lean();
      return pm?.gatewayProvider === "midtrans";
    },
    checkNavStock: ({ outletId, skus }) =>
      checkInventoryByOutlet({
        outletId,
        skus,
        operationKey: NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE,
      }),
  });

const getService = (req) =>
  req.statelessBillService || buildDefaultStatelessBillService();

const resolveOutletId = (req) =>
  req.body?.outletId || req.userDB?.currentOutlet || req.user?.currentOutlet;

export const cetakBillStateless = async (req, res) => {
  try {
    const outletId = resolveOutletId(req);
    const bill = req.body?.bill || req.body;
    const lines = Array.isArray(bill?.currentBill) ? bill.currentBill : [];

    // Guard qty bill: jangan lanjut kalau quantity kosong/0
    const badQty = lines.filter((l) => {
      const q = Number(l?.quantity);
      return !Number.isFinite(q) || q < 1;
    });
    if (badQty.length) {
      return res.status(400).json({
        message: `Quantity item tidak valid (0/kosong): ${badQty
          .map((l) => l?.sku || "?")
          .join(", ")}`,
        code: "BILL_QTY_INVALID",
      });
    }

    // Tiap transaksi: loop cek stok NAV dulu (GetInventoryByLocationMultiple).
    // Stok 0 / kurang → 409, sebelum discount gate / ship / print.
    if (outletId && lines.length) {
      const skus = [
        ...new Set(
          lines.map((l) => String(l?.sku || "").trim()).filter(Boolean),
        ),
      ];
      const stock = await checkInventoryByOutlet({
        outletId,
        skus,
        operationKey: NAV_SOAP_OPERATIONS.GET_INVENTORY_BY_LOCATION_MULTIPLE,
      });
      const qtyBySku = stock?.quantityBySku || {};
      const shortages = [];
      for (const line of lines) {
        const sku = String(line?.sku || "").trim();
        if (!sku) continue;
        const need = Number(line.quantity) || 0;
        const upper = sku.toUpperCase();
        const availableRaw =
          qtyBySku[sku] ?? qtyBySku[upper] ?? qtyBySku[normSkuKey(sku)];
        const available =
          availableRaw == null || !Number.isFinite(Number(availableRaw))
            ? 0
            : Number(availableRaw);
        if (available < need) {
          shortages.push({ sku, need, available });
        }
      }
      if (shortages.length) {
        const detail = shortages
          .map((s) => `${s.sku} butuh ${s.need}, stok NAV ${s.available}`)
          .join("; ");
        return res.status(409).json({
          message: `Stok NAV tidak cukup: ${detail}`,
          code: "NAV_STOCK_INSUFFICIENT",
          shortages,
        });
      }
    }

    const result = await getService(req).cetakBill({ outletId, bill });
    console.log("result:", result);
    return res.status(200).json({ message: result.message, ...result });
  } catch (error) {
    console.error("cetakBillStateless gagal:", error?.message || error);
    if (error?.code === 11000) {
      return res.status(409).json({
        message:
          "kodeInvoice bentrok dengan bill lain. Clear sale lalu buat bill baru, lalu cetak lagi.",
      });
    }
    return res.status(error.statusCode || 500).json({
      message: error.message,
      ...(error.shortages ? { shortages: error.shortages } : {}),
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

const normSkuKey = (s) => String(s ?? "").trim().toUpperCase();

export const getPendingDiscountsStateless = async (req, res) => {
  try {
    const filter = {
      discountApprovalStatus: "pending",
      isVoid: { $ne: true },
      done: { $ne: true },
    };
    const outletId = req.query?.outletId;
    if (outletId) {
      if (!mongoose.Types.ObjectId.isValid(outletId)) {
        return res.status(400).json({ message: "outletId tidak valid" });
      }
      filter.outlet = outletId;
    }
    const data = await Invoice.find(filter)
      .select(
        "_id kodeInvoice outlet salesPerson subTotal total currentBill diskon discountApprovalStatus createdAt updatedAt",
      )
      .populate("outlet", "kodeOutlet namaOutlet")
      .sort({ updatedAt: -1 })
      .lean();
    return res.status(200).json({ message: "sukses", data });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

/** Mobile: cek status approve diskon untuk daftar invoiceId (setelah admin approve di web). */
export const getDiscountStatusStateless = async (req, res) => {
  try {
    const raw = req.query?.ids ?? req.body?.ids ?? "";
    const ids = Array.isArray(raw)
      ? raw.map(String).filter(Boolean)
      : String(raw)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
    if (!ids.length) {
      return res.status(400).json({ message: "ids wajib (comma-separated)" });
    }
    if (ids.length > 100) {
      return res.status(400).json({ message: "Maksimal 100 ids per request" });
    }
    const data = await Invoice.find({ _id: { $in: ids } })
      .select(
        "_id kodeInvoice discountApprovalStatus done isVoid isPrintedCustomerBilling updatedAt",
      )
      .lean();
    return res.status(200).json({ message: "sukses", data });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const approveDiscountStateless = async (req, res) => {
  try {
    // Web admin tidak kirim outletId → service ambil dari invoice.outlet
    const outletId = req.body?.outletId;
    const { invoiceId, approved = true } = req.body || {};
    const result = await getService(req).approveDiscount({
      outletId,
      invoiceId,
      approved,
      // Tolak → voidBill; simpan siapa yang mengonfirmasi
      confirmVoidById: req.user?.userId || req.userDB?._id,
    });
    return res.status(200).json({ message: "sukses", ...result });
  } catch (error) {
    console.error("stateless approve/tolak diskon gagal:", error?.message || error);
    return res.status(error.statusCode || 500).json({
      message: error.message,
      partialUndone: error.partialUndone || [],
    });
  }
};

export const editLinesStateless = async (req, res) => {
  try {
    const outletId = resolveOutletId(req);
    const { invoiceId, currentBill, diskon, removeSkus } = req.body || {};
    const result = await getService(req).editOrRemoveLines({
      outletId,
      invoiceId,
      currentBill,
      diskon,
      removeSkus,
    });
    return res.status(200).json({ message: "sukses", ...result });
  } catch (error) {
    console.error("stateless undo gagal:", error?.message || error);
    return res.status(error.statusCode || 500).json({
      message: error.message,
      partialUndone: error.partialUndone || [],
    });
  }
};

export const bayarStateless = async (req, res) => {
  try {
    const outletId = resolveOutletId(req);
    const {
      invoiceId,
      paymentMethod,
      nomorTransaksi,
      tanggalBayar,
    } = req.body || {};
    const result = await getService(req).bayar({
      outletId,
      invoiceId,
      paymentMethod,
      nomorTransaksi,
      tanggalBayar,
    });
    return res.status(200).json({ message: result.message || "sukses", ...result });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      message: error.message,
    });
  }
};

export const voidStateless = async (req, res) => {
  try {
    const outletId = resolveOutletId(req);
    const { invoiceId } = req.body || {};
    const result = await getService(req).voidBill({
      outletId,
      invoiceId,
      confirmVoidById: req.user?.userId || req.userDB?._id,
    });
    return res.status(200).json({ message: "sukses", ...result });
  } catch (error) {
    console.error("stateless undo gagal:", error?.message || error);
    return res.status(error.statusCode || 500).json({
      message: error.message,
      partialUndone: error.partialUndone || [],
    });
  }
};

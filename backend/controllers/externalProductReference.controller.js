import ExternalProductReference from "../models/ExternalProductRefrence.js";
import Outlet from "../models/Outlet.model.js";
import InventoryRefrensi from "../models/InventoryRefrensi.model.js";
import {
  sanitizeSourceUrl,
  syncExternalProductsForOutlet,
} from "../utils/externalProductSync.js";

const sanitizeConfig = (config) => {
  if (!config) return null;

  const { x_api_key, ...safeConfig } = config;
  return {
    ...safeConfig,
    hasApiKey: Boolean(x_api_key),
  };
};

const buildConfigPayload = ({
  outletId,
  url,
  searchKey,
  pageLimit,
  x_api_key,
  method,
  existing,
}) => {
  const cleanUrl = sanitizeSourceUrl(url);
  if (!cleanUrl) {
    throw new Error("url wajib diisi");
  }

  const updatePayload = {
    outlet: outletId,
    url: cleanUrl,
    searchKey:
      typeof searchKey === "string"
        ? searchKey.trim()
        : existing?.searchKey || "",
    pageLimit: Number(pageLimit) || existing?.pageLimit || 1000,
    method: method || existing?.method || "GET",
  };

  if (x_api_key) {
    updatePayload.x_api_key = x_api_key;
  } else if (!existing) {
    updatePayload.x_api_key = "";
  }

  return updatePayload;
};

export const getExternalProductConfigByOutlet = async (req, res) => {
  try {
    const config = await ExternalProductReference.findOne({
      outlet: req.params.outletId,
    }).lean();

    if (!config) {
      return res.status(404).json({
        message:
          "Referensi produk eksternal belum dikonfigurasi untuk outlet ini",
      });
    }

    return res.json({
      message: "sukses",
      data: sanitizeConfig(config),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const saveExternalProductConfigByOutlet = async (req, res) => {
  try {
    const { outletId } = req.params;
    const { url, searchKey, pageLimit, x_api_key, method } = req.body;

    if (!url?.trim()) {
      return res.status(400).json({ message: "url wajib diisi" });
    }

    const outlet = await Outlet.findById(outletId).select("_id").lean();
    if (!outlet) {
      return res.status(404).json({ message: "Outlet tidak ditemukan" });
    }

    const existing = await ExternalProductReference.findOne({
      outlet: outletId,
    });

    const updatePayload = buildConfigPayload({
      outletId,
      url,
      searchKey,
      pageLimit,
      x_api_key,
      method,
      existing,
    });

    const saved = await ExternalProductReference.findOneAndUpdate(
      { outlet: outletId },
      { $set: updatePayload },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

    await Outlet.updateOne(
      { _id: outletId },
      { $set: { ExternalProductReference: saved._id } },
    );

    return res.json({
      message: "Referensi produk eksternal berhasil disimpan",
      data: sanitizeConfig(saved),
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

export const deleteExternalProductConfigByOutlet = async (req, res) => {
  try {
    const { outletId } = req.params;

    const deleted = await ExternalProductReference.findOneAndDelete({
      outlet: outletId,
    }).lean();

    if (!deleted) {
      return res.status(404).json({
        message:
          "Referensi produk eksternal belum dikonfigurasi untuk outlet ini",
      });
    }

    await Outlet.updateOne(
      { _id: outletId },
      { $set: { ExternalProductReference: null } },
    );

    return res.json({
      message: "Konfigurasi sumber referensi dihapus (InventoryRefrensi tetap)",
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

/** Hapus semua InventoryRefrensi milik outlet (katalog lokal outlet dikosongkan). */
export const clearOutletInventory = async (req, res) => {
  try {
    const { outletId } = req.params;

    const outlet = await Outlet.findById(outletId).select("_id kodeOutlet").lean();
    if (!outlet) {
      return res.status(404).json({ message: "Outlet tidak ditemukan" });
    }

    const result = await InventoryRefrensi.deleteMany({ outlet: outletId });

    await ExternalProductReference.updateOne(
      { outlet: outletId },
      {
        $unset: { lastSyncedAt: 1, lastSyncSummary: 1 },
      },
    );

    return res.json({
      message: `Inventory outlet ${outlet.kodeOutlet || outletId} dikosongkan`,
      data: { deletedCount: result.deletedCount || 0 },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const syncExternalProductByOutlet = async (req, res) => {
  try {
    const { outletId } = req.params;
    const { url, searchKey, pageLimit, x_api_key, method, clearBefore } =
      req.body || {};

    const outlet = await Outlet.findById(outletId).select("kodeOutlet").lean();
    if (!outlet) {
      return res.status(404).json({ message: "Outlet tidak ditemukan" });
    }

    let config = await ExternalProductReference.findOne({
      outlet: outletId,
    }).lean();

    if (url?.trim()) {
      const updatePayload = buildConfigPayload({
        outletId,
        url,
        searchKey,
        pageLimit,
        x_api_key,
        method,
        existing: config,
      });

      config = await ExternalProductReference.findOneAndUpdate(
        { outlet: outletId },
        { $set: updatePayload },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      ).lean();

      await Outlet.updateOne(
        { _id: outletId },
        { $set: { ExternalProductReference: config._id } },
      );
    }

    if (!config) {
      return res.status(404).json({
        message:
          "Belum ada sumber referensi produk. Isi URL (sertakan organization=…) lalu inisialisasi.",
      });
    }

    let clearedBefore = 0;
    if (clearBefore) {
      const cleared = await InventoryRefrensi.deleteMany({ outlet: outletId });
      clearedBefore = cleared.deletedCount || 0;
    }

    const summary = await syncExternalProductsForOutlet({
      outletId,
      outletKode: outlet.kodeOutlet,
      config,
      userId: req.user?.userId || req.userId,
    });

    await ExternalProductReference.updateOne(
      { outlet: outletId },
      {
        $set: {
          lastSyncedAt: summary.syncedAt,
          lastSyncSummary: {
            created: summary.created,
            updated: summary.updated,
            skipped: summary.skipped,
          },
        },
      },
    );

    return res.json({
      message: clearBefore
        ? "Katalog outlet dikosongkan lalu ditulis ulang dari sumber"
        : "Referensi produk ditulis ke InventoryRefrensi (upsert/timpa per SKU)",
      data: { ...summary, clearedBefore },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

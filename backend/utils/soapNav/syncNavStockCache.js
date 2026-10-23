import InventoryRefrensi from "../../models/InventoryRefrensi.model.js";
import Outlet from "../../models/Outlet.model.js";
import {
  checkInventoryByOutlet,
  normalizeSkuKey,
} from "./client.js";
import { NAV_SOAP_OPERATIONS } from "./constants.js";

/** Cegah sync ganda per outlet (cron + tombol manual). */
const inFlightByOutlet = new Map();

const chunkArray = (items, size) => {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

/**
 * Pull qty NAV → tulis ke InventoryRefrensi.quantity (cache untuk list mobile).
 * Berat dijalankan di background/cron — bukan per buka Libraries.
 */
export const syncNavStockCacheForOutlet = async (
  outletId,
  {
    concurrency = 4,
    chunkSize = 40,
    operationKey = NAV_SOAP_OPERATIONS.GET_INVENTORY_ONLY_BY_LOCATION,
  } = {},
) => {
  const id = String(outletId);
  if (inFlightByOutlet.has(id)) {
    const err = new Error("Sync stok NAV untuk outlet ini sedang berjalan");
    err.code = "NAV_STOCK_SYNC_IN_FLIGHT";
    err.statusCode = 409;
    throw err;
  }

  const outlet = await Outlet.findById(outletId).select("mode kodeOutlet namaOutlet").lean();
  if (!outlet) {
    const err = new Error("Outlet tidak ditemukan");
    err.statusCode = 404;
    throw err;
  }
  if (outlet.mode !== "stateless") {
    const err = new Error("Sync stok NAV hanya untuk outlet mode=stateless");
    err.statusCode = 400;
    throw err;
  }

  inFlightByOutlet.set(id, Date.now());
  const startedAt = Date.now();

  try {
    const docs = await InventoryRefrensi.find({
      outlet: outletId,
      isDisabled: { $ne: true },
    })
      .select("_id sku quantity")
      .lean();

    let updated = 0;
    let unchanged = 0;
    let failedChunks = 0;
    let inStock = 0;

    const chunks = chunkArray(docs, chunkSize);

    for (const chunk of chunks) {
      const skus = chunk.map((d) => d.sku).filter(Boolean);
      if (!skus.length) continue;

      try {
        const result = await checkInventoryByOutlet({
          outletId,
          skus,
          operationKey,
          concurrency,
        });

        const syncedAt = new Date();
        const ops = [];

        for (const doc of chunk) {
          const key = normalizeSkuKey(doc.sku);
          const raw = result.quantityBySku[key];
          const nextQty = Number.isFinite(Number(raw)) ? Number(raw) : 0;
          if (nextQty > 0) inStock += 1;

          if (Number(doc.quantity) === nextQty) {
            unchanged += 1;
            ops.push({
              updateOne: {
                filter: { _id: doc._id },
                update: { $set: { navStockSyncedAt: syncedAt } },
              },
            });
          } else {
            updated += 1;
            ops.push({
              updateOne: {
                filter: { _id: doc._id },
                update: {
                  $set: {
                    quantity: nextQty,
                    navStockSyncedAt: syncedAt,
                  },
                },
              },
            });
          }
        }

        if (ops.length) {
          await InventoryRefrensi.bulkWrite(ops, { ordered: false });
        }
      } catch (error) {
        failedChunks += 1;
        console.warn(
          `[syncNavStockCache] outlet=${id} chunk gagal:`,
          error?.message || error,
        );
      }
    }

    return {
      outletId: id,
      kodeOutlet: outlet.kodeOutlet,
      totalSkus: docs.length,
      updated,
      unchanged,
      inStock,
      failedChunks,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    inFlightByOutlet.delete(id);
  }
};

/** Sync semua outlet stateless yang punya katalog. */
export const syncNavStockCacheAllStatelessOutlets = async (options = {}) => {
  const outlets = await Outlet.find({ mode: "stateless" }).select("_id kodeOutlet").lean();
  const results = [];

  for (const outlet of outlets) {
    try {
      const summary = await syncNavStockCacheForOutlet(outlet._id, options);
      results.push({ ok: true, ...summary });
    } catch (error) {
      results.push({
        ok: false,
        outletId: String(outlet._id),
        kodeOutlet: outlet.kodeOutlet,
        message: error?.message || String(error),
        code: error?.code,
      });
    }
  }

  return {
    outletCount: outlets.length,
    results,
  };
};

export const isNavStockSyncInFlight = (outletId) =>
  inFlightByOutlet.has(String(outletId));

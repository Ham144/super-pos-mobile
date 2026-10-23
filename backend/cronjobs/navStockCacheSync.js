import cron from "node-cron";
import { syncNavStockCacheAllStatelessOutlets } from "../utils/soapNav/syncNavStockCache.js";

/**
 * Cache qty NAV → Mongo untuk outlet stateless.
 * Default tiap 30 menit (ENV: NAV_STOCK_SYNC_CRON).
 * Set NAV_STOCK_SYNC_CRON=off untuk menonaktifkan.
 */
const cronExpr = process.env.NAV_STOCK_SYNC_CRON || "*/30 * * * *";

const runSync = async () => {
  console.log("[navStockCacheSync] mulai…");
  try {
    const summary = await syncNavStockCacheAllStatelessOutlets({
      concurrency: Number(process.env.NAV_STOCK_SYNC_CONCURRENCY) || 4,
      chunkSize: Number(process.env.NAV_STOCK_SYNC_CHUNK) || 40,
    });
    const ok = summary.results.filter((r) => r.ok).length;
    const fail = summary.results.length - ok;
    console.log(
      `[navStockCacheSync] selesai outlets=${summary.outletCount} ok=${ok} fail=${fail}`,
    );
  } catch (error) {
    console.error("[navStockCacheSync] gagal:", error?.message || error);
  }
};

let job = null;

if (cronExpr && cronExpr !== "off") {
  job = cron.schedule(cronExpr, runSync, {
    scheduled: false,
    timezone: process.env.TZ || "Asia/Jakarta",
  });
}

export const startNavStockCacheSyncJob = () => {
  if (!job) {
    console.log("[navStockCacheSync] dinonaktifkan (NAV_STOCK_SYNC_CRON=off)");
    return false;
  }
  job.start();
  console.log(`[navStockCacheSync] cron aktif: ${cronExpr}`);
  return true;
};

export const stopNavStockCacheSyncJob = () => {
  job?.stop();
};

export const runNavStockCacheSyncNow = runSync;

export default job;

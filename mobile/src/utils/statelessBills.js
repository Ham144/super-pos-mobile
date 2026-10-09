import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAllBill } from "../api/billing.api";
import { filterBillsForOutlet } from "./reconcileOutletSession";

/** Offline: flag dump. Stateless: ada di Mongo/NAV walau sync-offline-mode tidak jalan. */
export const isBillSyncedToDb = (bill, isStateless) => {
  if (bill?.sync) return true;
  if (!isStateless) return false;
  return Boolean(
    bill?.navSalesOrderNo ||
      bill?.navSalesInvoiceNo ||
      bill?.navDocumentNo ||
      bill?.navInvoicedAt,
  );
};

const mapRemoteInvoiceToLocalBill = (inv) => ({
  ...inv,
  sync: true,
  isChanged: false,
  isDeleted: Boolean(inv.isDeleted),
  discountApprovalStatus: inv.discountApprovalStatus || "none",
  createdAt: inv.createdAt || inv.tanggalBayar || new Date().toISOString(),
});

/**
 * Setelah logout, AsyncStorage `bills` kosong. Mode offline mengisi lagi via
 * sync-offline-mode; mode stateless tidak — tarik invoice outlet dari server.
 *
 * Merge: remote (source of truth untuk yang sudah di Mongo) + draft lokal
 * yang belum ada di server.
 *
 * @returns {Promise<Array>} bills setelah merge (sudah ditulis ke AsyncStorage)
 */
export const hydrateStatelessBillsFromServer = async ({
  kodeOutlet = null,
  outletId = null,
} = {}) => {
  const response = await getAllBill({ outletId, limit: 500 });
  const remoteList = Array.isArray(response?.data) ? response.data : [];
  if (!remoteList.length) {
    const raw = await AsyncStorage.getItem("bills");
    const local = raw ? JSON.parse(raw) : [];
    return filterBillsForOutlet(local, kodeOutlet, outletId);
  }

  const remoteMapped = remoteList.map(mapRemoteInvoiceToLocalBill);
  const remoteById = new Map(
    remoteMapped.map((b) => [String(b._id), b]),
  );
  const remoteByKode = new Map(
    remoteMapped
      .filter((b) => b.kodeInvoice)
      .map((b) => [String(b.kodeInvoice), b]),
  );

  let local = [];
  try {
    const raw = await AsyncStorage.getItem("bills");
    local = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(local)) local = [];
  } catch {
    local = [];
  }

  const keptLocalDrafts = local.filter((bill) => {
    const id = String(bill?._id || "");
    const kode = String(bill?.kodeInvoice || "");
    const onServer = remoteById.has(id) || (kode && remoteByKode.has(kode));
    return !onServer;
  });

  const merged = [...remoteMapped, ...keptLocalDrafts];
  await AsyncStorage.setItem("bills", JSON.stringify(merged));

  return filterBillsForOutlet(merged, kodeOutlet, outletId);
};

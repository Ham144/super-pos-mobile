import AsyncStorage from "@react-native-async-storage/async-storage";
import { ToastAndroid } from "react-native";
import { getDiscountStatusStateless } from "../api/billing.api";
import { useCurrentBill } from "../store";

/**
 * Tarik status approve diskon dari server → update AsyncStorage + current bill.
 * Dipakai BillHistoryModal / poll saat badge pending.
 *
 * @returns {{ updatedBills: Array, changed: Array<{_id, from, to}> }}
 */
export async function syncDiscountApprovalStatus(billIds = []) {
  const ids = [...new Set((billIds || []).filter(Boolean))];
  if (!ids.length) {
    return { updatedBills: null, changed: [] };
  }

  const res = await getDiscountStatusStateless(ids);
  const remoteList = res?.data || [];
  if (!remoteList.length) {
    return { updatedBills: null, changed: [] };
  }

  const byId = Object.fromEntries(
    remoteList.map((row) => [String(row._id), row]),
  );

  const raw = await AsyncStorage.getItem("bills");
  const localBills = raw ? JSON.parse(raw) : [];
  const changed = [];

  const updatedBills = localBills.map((bill) => {
    const remote = byId[String(bill._id)];
    if (!remote) return bill;
    const prev = bill.discountApprovalStatus || "none";
    const next = remote.discountApprovalStatus || "none";
    if (prev === next) return bill;
    changed.push({ _id: bill._id, from: prev, to: next });
    return {
      ...bill,
      discountApprovalStatus: next,
      ...(remote.isVoid != null ? { isVoid: remote.isVoid } : {}),
      isChanged: true,
    };
  });

  if (changed.length) {
    await AsyncStorage.setItem("bills", JSON.stringify(updatedBills));
  }

  // Sync bill yang sedang dibuka di kasir
  const live = useCurrentBill.getState();
  const liveRemote = live._id ? byId[String(live._id)] : null;
  if (liveRemote?.discountApprovalStatus) {
    const prev = live.discountApprovalStatus || "none";
    const next = liveRemote.discountApprovalStatus;
    if (prev !== next) {
      live.setDiscountApprovalStatus(next);
      if (next === "approved") {
        ToastAndroid?.show(
          "Diskon disetujui admin — silakan Bayar",
          ToastAndroid.LONG,
        );
      } else if (next === "rejected") {
        ToastAndroid?.show(
          "Diskon ditolak admin — bill di-void",
          ToastAndroid.LONG,
        );
      }
    }
  }

  return { updatedBills: changed.length ? updatedBills : localBills, changed };
}

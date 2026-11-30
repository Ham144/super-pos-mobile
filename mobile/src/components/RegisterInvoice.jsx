import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { View, Text, ToastAndroid, Alert } from "react-native";
import {
  getIsEnabledFitur,
  editLinesStateless,
  voidBillStateless,
} from "../api";
import {
  useCurrentBill,
  useFiturEnabled,
  useSyncSetting,
  useOutlet,
} from "../store";
import EditItemModal from "./EditItemModal";
import { useQuery } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import BillHistoryModal from "./BillHistoryModal";
import CustomerFormModal from "./AddCustomerModal";
import { enumCustomerDialog } from "../dir/enumList";
import DetailModal from "./DetailModal";
import { BillHeader } from "./BillHeader";
import { BillItems } from "./BillItems";
import { BillAdjustmentsPanel } from "./BillAdjustmentsPanel";
import { BillTotalsFooter } from "./BillTotalsFooter";
import { useBillCalculations } from "../hooks/useBillCalculations";
import { useOnlineSync } from "../hooks/useOnlineSync";
import { useBillOperations } from "../hooks/useBillOperations";
import MidtransOptionModal from "./MidtransOptionModal";
import { ModalNomorTransaksi } from "./ModalNomorTransaksi";
import ModalVoucherRedeem from "./ModalVoucherRedeem";
import { purgeForeignOutletBills } from "../utils/reconcileOutletSession";
import { syncDiscountApprovalStatus } from "../utils/syncDiscountApprovalStatus";
import { environment } from "../constant";

const billSignature = (bill = []) =>
  bill
    .map((l) => `${l.sku}|${Number(l.quantity)}|${Number(l.RpHargaDasar)}`)
    .sort()
    .join(",");

const normSku = (sku) => String(sku ?? "").trim().toUpperCase();

// Perlu undo di NAV hanya kalau SKU yang sudah ter-ship dihapus / qty berubah / harga berubah.
// SKU baru cukup ikut Cetak Bill ulang (backend hanya ship line yang belum ada di NAV).
const needsNavUndo = (navBill = [], nextBill = []) =>
  navBill.some((shipped) => {
    const next = nextBill.find((l) => normSku(l.sku) === normSku(shipped.sku));
    return (
      !next ||
      Number(next.quantity) !== Number(shipped.quantity) ||
      Number(next.RpHargaDasar) !== Number(shipped.RpHargaDasar)
    );
  });

/** [] setelah full undo masih truthy — anggap "belum sync NAV" supaya Libraries bebas. */
const activeNavSynced = (ref) => {
  const list = ref?.current;
  return Array.isArray(list) && list.length > 0 ? list : null;
};

const RegisterInvoice = ({ fullWidth = false }) => {
  // State
  const [showEditItemModal, setShowEditItemModal] = useState(false);
  const [tempEditItem, setTempEditItem] = useState({});
  const [isShowBillTersimpan, setIsShowBillTersimpan] = useState(false);
  const [allBillTersimpan, setAllBillTersimpan] = useState(null);
  const [titleForCustomerFormModal, setTitleForCustomerFormModal] =
    useState("");
  const [isShowPaymentMethodModal, setIsShowPaymentMethodModal] =
    useState(false);
  const [customerDialogPurpose, setCustomerDialogPurpose] = useState(
    enumCustomerDialog.HIDE
  );
  const { setAutoSyncSetelahKwitansiPertama } = useSyncSetting();
  const {
    setFutureVoucherEnabled,
    setPromoEnabled,
    setDiskonEnabled,
    diskonEnabled,
    promoEnabled,
    futureVoucherEnabled,
  } = useFiturEnabled();

  // Fitur query
  const { data: fiturEnabled } = useQuery({
    queryFn: async () => await getIsEnabledFitur(),
    queryKey: ["fiturEnabled"],
  });

  // Zustand store
  const {
    _id,
    currentBill,
    clearSale: originalClearSale,
    spg,
    diskon,
    promo,
    futureVoucher,
    isPrintedKwitansi,
    isPrintedCustomerBilling,
    setIsPrintedCustomerBilling,
    setIsPrintedKwitansi,
    setCurrentBill,
    done,
    setDone,
    customerName,
    customerEmail,
    customerPhone,
    customerJenisKel,
    customerAddress,
    paymentMethod,
    salesPerson,
    kodeInvoice,
    setNomorTransaksi,
    nomorTransaksi,
    tanggalBayar,
    implementedVoucher,
    discountApprovalStatus,
  } = useCurrentBill();

  // Define handleClearSale before useBillOperations
  const handleClearSale = () => {
    originalClearSale();
    setDone(false);
  };

  const handleEditBillItem = useCallback((item) => {
    setShowEditItemModal(true);
    setTempEditItem(item);
  }, []);

  const { outlet } = useOutlet();
  const isStateless = outlet?.mode === "stateless";

  // Snapshot bill yang terakhir sudah sinkron dengan NAV (saat ship / setelah undo).
  // null = bill ini belum pernah di-ship, jadi perubahan cukup lokal.
  const navSyncedBillRef = useRef(null);
  // Bill terakhir yang sudah dikonfirmasi kasir (bisa berisi item baru yang belum ter-ship)
  const acceptedBillRef = useRef(null);
  const navSyncInFlightRef = useRef(false);
  const navChangeAlertOpenRef = useRef(false);
  // true = ada undo / item baru sejak cetak terakhir, jadi Bayar tidak boleh dibuka lagi tanpa cetak ulang
  const navUndoneSincePrintRef = useRef(false);

  useEffect(() => {
    navSyncedBillRef.current = null;
    acceptedBillRef.current = null;
    navUndoneSincePrintRef.current = false;
  }, [_id]);

  // Poll status approve diskon dari server selama badge pending (admin approve di web)
  useEffect(() => {
    if (
      !isStateless ||
      done ||
      !_id ||
      discountApprovalStatus !== "pending"
    ) {
      return undefined;
    }
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      try {
        await syncDiscountApprovalStatus([_id]);
      } catch (e) {
        console.warn("poll discount status:", e?.message || e);
      }
    };
    tick();
    const timer = setInterval(tick, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isStateless, done, _id, discountApprovalStatus]);

  useEffect(() => {
    if (isStateless && isPrintedCustomerBilling && _id) {
      const state = useCurrentBill.getState();
      // Midtrans: cetak dulu, ship belakangan — jangan anggap sudah "synced ke NAV"
      // hanya karena isPrintedCustomerBilling. Undo NAV hanya relevan kalau ada SO.
      if (!state.navSalesOrderNo) return;
      const printed = state.currentBill || [];
      navSyncedBillRef.current = printed;
      acceptedBillRef.current = printed;
      navUndoneSincePrintRef.current = false;
    }
  }, [isStateless, isPrintedCustomerBilling, _id]);

  const revertToNavBill = useCallback(() => {
    const accepted = acceptedBillRef.current || navSyncedBillRef.current;
    if (!accepted) return;
    useCurrentBill.setState({ currentBill: accepted });
    if (!navUndoneSincePrintRef.current) setIsPrintedCustomerBilling(true);
  }, [setIsPrintedCustomerBilling]);

  const syncNavLines = useCallback(async () => {
    if (navSyncInFlightRef.current) return;
    const state = useCurrentBill.getState();
    const synced = activeNavSynced(navSyncedBillRef);
    if (!synced || state.done || !state._id) return;

    const nextBill = state.currentBill || [];
    if (billSignature(nextBill) === billSignature(synced)) return;

    const removeSkus = synced
      .filter((line) => !nextBill.some((l) => l.sku === line.sku))
      .map((line) => line.sku);

    navSyncInFlightRef.current = true;
    try {
      const result = await editLinesStateless({
        invoiceId: state._id,
        currentBill: nextBill,
        diskon: state.diskon,
        removeSkus,
      });

      // Belum ship NAV (mis. Midtrans menunggu bayar) — cukup lokal
      if (result?.action === "local_only") {
        acceptedBillRef.current = nextBill;
        navSyncedBillRef.current = null;
        navUndoneSincePrintRef.current = false;
        setIsPrintedCustomerBilling(false);
        ToastAndroid?.show(
          "Perubahan disimpan lokal (belum ship NAV)",
          ToastAndroid.SHORT,
        );
        return;
      }

      const undoneSkus = new Set(
        (result?.undone || []).map((l) => normSku(l.itemNo)),
      );
      const remaining = synced.filter(
        (l) => !undoneSkus.has(normSku(l.sku)),
      );
      // Full undo → null (bukan []), supaya tambah item Libraries tidak spam alert NAV
      navSyncedBillRef.current = remaining.length ? remaining : null;
      acceptedBillRef.current = nextBill;
      navUndoneSincePrintRef.current = true;
      if (!remaining.length) {
        useCurrentBill.getState().setNavSalesOrderNo(null);
      }
      Alert.alert(
        "Undo Shipment Berhasil",
        "Item yang berubah sudah di-undo di NAV.\n\nWAJIB tekan \"Cetak Bill (Customer)\" lagi sebelum Bayar. Pastikan bill sudah FINAL sebelum mencetak, supaya tidak bolak-balik undo.",
      );
    } catch (error) {
      const msg = error?.response?.data?.message || error?.message;
      const partialUndone = error?.response?.data?.partialUndone || [];
      console.error(msg);

      // Sebagian line sudah ter-undo di NAV → shipment sudah tidak utuh, Bayar tetap dikunci
      if (partialUndone.length) {
        navUndoneSincePrintRef.current = true;
        const partialSkus = new Set(
          partialUndone.map((l) => normSku(l.itemNo)),
        );
        const remaining = (navSyncedBillRef.current || []).filter(
          (l) => !partialSkus.has(normSku(l.sku)),
        );
        navSyncedBillRef.current = remaining.length ? remaining : null;
        if (!remaining.length) {
          useCurrentBill.getState().setNavSalesOrderNo(null);
        }
      }
      revertToNavBill();

      const errorMessage =
        `${msg}\n\nPerubahan dibatalkan, item dikembalikan seperti bill yang sudah dikirim ke NAV.` +
        (partialUndone.length
          ? `\n\nPERHATIAN: sebagian line sempat ter-undo (${partialUndone
              .map((l) => l.itemNo)
              .join(", ")}). Wajib Cetak Bill (Customer) ulang sebelum Bayar.`
          : "");
      Alert.alert("Undo Shipment GAGAL", errorMessage);
      if(environment == "development") {
        console.error(errorMessage);
      }
    } finally {
      navSyncInFlightRef.current = false;
    }
  }, [revertToNavBill, setIsPrintedCustomerBilling]);

  // Semua sumber perubahan (Libraries, Favorites, edit, hapus) lewat sini.
  // Sebelum Cetak Bill / sebelum ship NAV: synced masih null → bebas lokal.
  // Midtrans (printed, belum SO): ubah item → reset flag cetak supaya wajib cetak ulang.
  // Sesudah ship NAV: kasir wajib konfirmasi dulu sebelum undo shipment.
  useEffect(() => {
    const synced = activeNavSynced(navSyncedBillRef);
    if (!isStateless || done || !_id) return;

    if (!synced) {
      // Belum ship / semua line sudah di-undo — bebas lokal;
      // kalau masih "cetak" tapi bill berubah, wajib cetak ulang.
      if (
        isPrintedCustomerBilling &&
        acceptedBillRef.current &&
        billSignature(currentBill || []) !==
          billSignature(acceptedBillRef.current)
      ) {
        setIsPrintedCustomerBilling(false);
        // Edit setelah cetak → wajib Cetak Bill lagi (discount gate + ship)
        useCurrentBill.getState().setDiscountApprovalStatus("none");
      } else if (isPrintedCustomerBilling && !acceptedBillRef.current) {
        acceptedBillRef.current = currentBill || [];
      } else {
        acceptedBillRef.current = currentBill || [];
      }
      return;
    }

    if (navChangeAlertOpenRef.current || navSyncInFlightRef.current) return;
    const accepted = acceptedBillRef.current || synced;
    if (billSignature(currentBill || []) === billSignature(accepted)) return;

    // Sudah undo / mode cetak ulang: tambah item Libraries jangan spam alert
    const alreadyOpenForReprint =
      navUndoneSincePrintRef.current && !isPrintedCustomerBilling;
    if (alreadyOpenForReprint && !needsNavUndo(synced, currentBill || [])) {
      acceptedBillRef.current = currentBill || [];
      return;
    }

    navChangeAlertOpenRef.current = true;
    const closeAlert = () => {
      navChangeAlertOpenRef.current = false;
    };

    if (!needsNavUndo(synced, currentBill || [])) {
      Alert.alert(
        "⚠️ Bill Sudah Terkirim ke NAV",
        "Item baru ditambahkan ke bill yang sudah dikirim ke NAV.\n\n" +
          "Tidak perlu undo shipment, tapi kamu WAJIB Cetak Bill (Customer) ulang " +
          "supaya item baru ikut terkirim sebelum Bayar.\n\n" +
          "note: pastikan customer sudah FINAL sebelum menekan Cetak Bill (Customer)",
        [
          {
            text: "Batalkan Perubahan",
            style: "cancel",
            onPress: () => {
              revertToNavBill();
              closeAlert();
            },
          },
          {
            text: "Lanjutkan",
            onPress: () => {
              acceptedBillRef.current = useCurrentBill.getState().currentBill || [];
              navUndoneSincePrintRef.current = true;
              setIsPrintedCustomerBilling(false);
              useCurrentBill.getState().setDiscountApprovalStatus("none");
              closeAlert();
            },
          },
        ],
        { cancelable: false },
      );
      return;
    }

    Alert.alert(
      "⚠️ Bill Sudah Terkirim ke NAV",
      "Bill ini sudah dicetak & dikirim ke NAV (SalesOrderAutoPostingShip).\n\n" +
        "Mengubah qty / harga atau menghapus item yang sudah terkirim akan menjalankan UNDO SHIPMENT di NAV, " +
        "lalu kamu WAJIB Cetak Bill ulang sebelum Bayar.\n\n" +
        "note: pastikan customer sudah FINAL sebelum menekan Cetak Bill (Customer)",
      [
        {
          text: "Batalkan Perubahan",
          style: "cancel",
          onPress: () => {
            revertToNavBill();
            closeAlert();
          },
        },
        {
          text: "Ya, Undo di NAV",
          style: "destructive",
          onPress: async () => {
            setIsPrintedCustomerBilling(false);
            useCurrentBill.getState().setDiscountApprovalStatus("none");
            await syncNavLines();
            closeAlert();
          },
        },
      ],
      { cancelable: false },
    );
  }, [
    currentBill,
    isStateless,
    done,
    _id,
    isPrintedCustomerBilling,
    setIsPrintedCustomerBilling,
    syncNavLines,
    revertToNavBill,
  ]);

  const handleUserClearSale = () => {
    const state = useCurrentBill.getState();
    const wasShipped = Boolean(activeNavSynced(navSyncedBillRef));
    if (!isStateless || state.done || !state._id || !wasShipped) {
      handleClearSale();
      return;
    }

    Alert.alert(
      "⚠️ Bill Sudah Terkirim ke NAV",
      "Clear bill ini akan menjalankan UNDO SHIPMENT untuk SEMUA item di NAV.\n\nYakin bill ini dibatalkan?",
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Ya, Undo Semua & Clear",
          style: "destructive",
          onPress: () => voidShippedBillThenClear(state._id),
        },
      ],
      { cancelable: false },
    );
  };

  const voidShippedBillThenClear = (invoiceId) => {
    voidBillStateless({ invoiceId })
      .then(() => {
        ToastAndroid?.show(
          "Shipment NAV dibatalkan (undo shipment)",
          ToastAndroid.SHORT,
        );
        handleClearSale();
      })
      .catch((error) => {
        const msg = error?.response?.data?.message || error?.message;
        const partialUndone = error?.response?.data?.partialUndone || [];
        const msgError =
          `${msg || "Terjadi kesalahan"}` +
          (partialUndone.length
            ? `\n\nSebagian line sempat ter-undo: ${partialUndone
                .map((l) => l.itemNo)
                .join(", ")}.`
            : "") +
          `\n\nBill TIDAK di-clear. Jika tetap di-clear, shipment di NAV masih tercatat dan harus di-void manual dari Aktivitas.`;
        if (environment === "development") {
          console.log("voidBillStateless gagal:", error?.response?.data || error);
        }
        Alert.alert(
          "Gagal Undo Shipment NAV",
          msgError,
          [
            { text: "Batal", style: "cancel" },
            { text: "Tetap Clear", style: "destructive", onPress: handleClearSale },
          ],
        );
      });
  };

  // Custom hooks
  const { isCalculating, cebelumDiskon, setelahDiskon } = useBillCalculations();
  const { isOnline, handleSinkronisasi, isPendingSinkronisasi, lastSyncTime } =
    useOnlineSync();
  const {
    handleCetakBill,
    handleCetaKuitansi_offlineBayar,
    handleCetakHelper,
    isShowNomorTransaksiModal,
    setIsShowNomorTransaksiModal,
    handleNomorTransaksiSubmit,
    isShowVoucherRedeemModal,
    setIsShowVoucherRedeemModal,
    showPaymentModal,
    paymentUrl,
    handleMidtransNavigationStateChange,
    handleMidtransPaymentClose,
  } = useBillOperations({
    _id,
    kodeInvoice,
    currentBill,
    cebelumDiskon,
    setelahDiskon,
    diskon,
    promo,
    futureVoucher,
    salesPerson,
    spg,
    customerEmail,
    customerName,
    customerPhone,
    customerJenisKel,
    customerAddress,
    paymentMethod,
    isPrintedCustomerBilling,
    isPrintedKwitansi,
    setIsPrintedKwitansi,
    done,
    setDone,
    setIsPrintedCustomerBilling,
    clearSale: handleClearSale,
    isOnline,
    setCustomerDialogPurpose,
    setTitleForCustomerFormModal,
    enumCustomerDialog,
    setIsShowPaymentMethodModal,
    setNomorTransaksi,
    nomorTransaksi,
    tanggalBayar,
    implementedVoucher,
  });

  const handleShowBillTersimpanOffline = async () => {
    try {
      setIsShowBillTersimpan(true);
      const kodeOutlet = outlet?.kodeOutlet;
      const billsOffline = kodeOutlet
        ? await purgeForeignOutletBills(kodeOutlet)
        : JSON.parse(await AsyncStorage.getItem("bills")) || [];

      // Urutkan bill berdasarkan yang terbaru dulu
      const sortedBills = [...billsOffline].sort((a, b) => {
        if (a.createdAt && b.createdAt) {
          return new Date(b.createdAt) - new Date(a.createdAt);
        }
        if (a.updatedAt && b.updatedAt) {
          return new Date(b.updatedAt) - new Date(a.updatedAt);
        }
        if (a.timestamp && b.timestamp) {
          return new Date(b.timestamp) - new Date(a.timestamp);
        }
        if (a.kodeInvoice && b.kodeInvoice) {
          return b.kodeInvoice.localeCompare(a.kodeInvoice);
        }
        return 0;
      });

      setAllBillTersimpan(sortedBills);
    } catch (error) {
      console.error(
        "Terjadi kesalahan saat membaca bill dari AsyncStorage:",
        error
      );
    }
  };

  const handlePickSavedBill = async (billOrId) => {
    try {
      const pickId = String(
        typeof billOrId === "object" && billOrId != null
          ? billOrId._id
          : billOrId || "",
      ).trim();
      if (!pickId) {
        ToastAndroid?.show("Bill tidak valid", ToastAndroid.SHORT);
        return;
      }

      // Ambil status approve terbaru dari server dulu (kalau admin sudah approve di web)
      if (isStateless) {
        try {
          await syncDiscountApprovalStatus([pickId]);
        } catch (e) {
          console.warn("sync discount saat pick bill:", e?.message || e);
        }
      }

      let picked =
        typeof billOrId === "object" && billOrId != null ? { ...billOrId } : null;

      const storedRaw = await AsyncStorage.getItem("bills");
      let parsedBill = [];
      try {
        parsedBill = storedRaw ? JSON.parse(storedRaw) : [];
        if (!Array.isArray(parsedBill)) parsedBill = [];
      } catch {
        parsedBill = [];
      }

      const index = parsedBill.findIndex(
        (bill) => String(bill?._id || "") === pickId,
      );
      if (index !== -1) {
        picked = { ...parsedBill[index], ...(picked || {}) };
      } else if (!picked && isStateless) {
        // Kolaborasi: bill terlihat dari hydrate state tapi belum di AsyncStorage
        try {
          const { hydrateStatelessBillsFromServer } = await import(
            "../utils/statelessBills"
          );
          const refreshed = await hydrateStatelessBillsFromServer({
            kodeOutlet: outlet?.kodeOutlet,
            outletId: outlet?._id,
          });
          picked =
            (refreshed || []).find((b) => String(b?._id || "") === pickId) ||
            null;
          const raw2 = await AsyncStorage.getItem("bills");
          parsedBill = raw2 ? JSON.parse(raw2) : [];
          if (!Array.isArray(parsedBill)) parsedBill = [];
        } catch (hydrateErr) {
          console.warn(
            "hydrate saat take-over gagal:",
            hydrateErr?.message || hydrateErr,
          );
        }
      }

      if (!picked) {
        ToastAndroid?.show(
          "Bill tidak ditemukan di perangkat ini (coba refresh history)",
          ToastAndroid.LONG,
        );
        return;
      }

      // SPG string id → object
      if (typeof picked.spg === "string") {
        try {
          const spgData = await AsyncStorage.getItem("spg");
          const spgDataParsed = spgData ? JSON.parse(spgData) : [];
          const spgDataObj = (spgDataParsed || []).find(
            (spg) => String(spg?._id) === String(picked.spg),
          );
          if (spgDataObj) picked.spg = spgDataObj;
        } catch {
          /* keep string */
        }
      }

      // Customer hanya ObjectId dari Mongo → coba resolve lokal
      if (picked.customer && typeof picked.customer !== "object") {
        try {
          const custRaw = await AsyncStorage.getItem("customer");
          const custList = custRaw ? JSON.parse(custRaw) : [];
          const found = (custList || []).find(
            (c) => String(c?._id) === String(picked.customer),
          );
          if (found) picked.customer = found;
        } catch {
          /* ignore */
        }
      }

      // Take-over kolaborasi: kasir aktif yang memegang bill
      try {
        const userRaw = await AsyncStorage.getItem("userInfo");
        const userInfo = userRaw ? JSON.parse(userRaw) : null;
        const me = userInfo?.username || userInfo?.name || null;
        if (me) picked.salesPerson = me;
      } catch {
        /* keep original salesPerson */
      }

      // Persist ownership ke local bills agar tab/device lain konsisten
      const nextIndex = parsedBill.findIndex(
        (bill) => String(bill?._id || "") === pickId,
      );
      if (nextIndex !== -1) {
        parsedBill[nextIndex] = { ...parsedBill[nextIndex], ...picked };
      } else {
        parsedBill.push(picked);
      }
      await AsyncStorage.setItem("bills", JSON.stringify(parsedBill));

      setCurrentBill(picked);
      setDone(picked.done === true);
      setIsShowBillTersimpan(false);
      if (
        isStateless &&
        picked.discountApprovalStatus === "approved" &&
        !picked.isPrintedCustomerBilling
      ) {
        ToastAndroid?.show("Diskon sudah approve", ToastAndroid.LONG);
      } else {
        ToastAndroid?.show("Bill diambil", ToastAndroid.SHORT);
      }
    } catch (error) {
      console.error(
        "Terjadi kesalahan saat membaca bill dari AsyncStorage:",
        error,
      );
      ToastAndroid?.show(
        "Gagal mengambil bill: " + (error?.message || "error"),
        ToastAndroid.LONG,
      );
    }
  };

  const handleAddorSelectCustomer = async (newCustomer) => {
    const customerOffline = await AsyncStorage.getItem("customer");
    if (customerOffline) {
      const list = JSON.parse(customerOffline);
      const phone = String(newCustomer?.phone || "").trim();
      const similarCustomer = Array.isArray(list)
        ? list.find(
            (customer) =>
              phone && String(customer?.phone || "").trim() === phone,
          )
        : null;
      if (similarCustomer) {
        /* already exists */
      }
    } else {
      await AsyncStorage.setItem("customer", JSON.stringify([]));
    }
  };

  useEffect(() => {
    async function initAPPCONFIG() {
      const isDiskonEnabledStg = await AsyncStorage.getItem("diskonEnabled");
      const isPromoEnabledStg = await AsyncStorage.getItem("promoEnabled");
      const isFutureVoucherEnabledStg = await AsyncStorage.getItem(
        "futureVoucherEnabled"
      );

      const autoSyncSetelahKwitansiPertama = await AsyncStorage.getItem(
        "autoSyncSetelahKwitansiPertama"
      );

      if (isDiskonEnabledStg) {
        setDiskonEnabled(JSON.parse(isDiskonEnabledStg));
      } else {
        setDiskonEnabled(true);
        await AsyncStorage.setItem("diskonEnabled", JSON.stringify(true));
      }

      if (isPromoEnabledStg) {
        setPromoEnabled(JSON.parse(isPromoEnabledStg));
      } else {
        setPromoEnabled(true);
        await AsyncStorage.setItem("promoEnabled", JSON.stringify(true));
      }

      if (isFutureVoucherEnabledStg) {
        setFutureVoucherEnabled(JSON.parse(isFutureVoucherEnabledStg));
      } else {
        setFutureVoucherEnabled(true);
        await AsyncStorage.setItem(
          "futureVoucherEnabled",
          JSON.stringify(true)
        );
      }

      if (autoSyncSetelahKwitansiPertama) {
        setAutoSyncSetelahKwitansiPertama(autoSyncSetelahKwitansiPertama);
      } else {
        setAutoSyncSetelahKwitansiPertama(true);
        await AsyncStorage.setItem(
          "autoSyncSetelahKwitansiPertama",
          JSON.stringify(true)
        );
      }
    }
    initAPPCONFIG();
  }, [fiturEnabled]);

  const billActionsProps = useMemo(
    () => ({
      _id,
      cebelumDiskon,
      setelahDiskon,
      done,
      isPrintedCustomerBilling,
      isPrintedKwitansi,
      handleCetakBill,
      handleCetaKuitansi_offlineBayar,
      handleCetakHelper,
      clearSale: handleUserClearSale,
      setIsShowPaymentMethodModal,
    }),
    [
      _id,
      cebelumDiskon,
      setelahDiskon,
      done,
      isPrintedCustomerBilling,
      isPrintedKwitansi,
      handleCetakBill,
      handleCetaKuitansi_offlineBayar,
      handleCetakHelper,
      handleUserClearSale,
      setIsShowPaymentMethodModal,
    ]
  );

  return (
    <View className={`${fullWidth ? "w-full" : "w-1/2"} h-full pb-2 px-3`}>
      <View className="bg-white flex-col w-full h-full px-2 ">
        <View className="flex-1 flex flex-col">
          <BillHeader
            _id={_id}
            handleShowBillTersimpanOffline={handleShowBillTersimpanOffline}
            handleSinkronisasi={handleSinkronisasi}
            isPendingSinkronisasi={isPendingSinkronisasi}
            isOnline={isOnline}
            setTitleForCustomerFormModal={setTitleForCustomerFormModal}
            setCustomerDialogPurpose={setCustomerDialogPurpose}
            customerEmail={customerEmail}
            customerPhone={customerPhone}
            spg={spg}
            customerName={customerName}
            paymentMethod={paymentMethod}
            setIsShowPaymentMethodModal={setIsShowPaymentMethodModal}
            enumCustomerDialog={enumCustomerDialog}
            lastSyncTime={lastSyncTime}
            kodeInvoice={kodeInvoice}
            handleNomorTransaksiSubmit={handleNomorTransaksiSubmit}
            setIsShowNomorTransaksiModal={setIsShowNomorTransaksiModal}
            setIsShowVoucherRedeemModal={setIsShowVoucherRedeemModal}
          />

          <View className="flex-1 min-h-0">
            <View style={{ flex: 1, minHeight: 0 }}>
              <BillItems
                onEditItem={handleEditBillItem}
                onRemoveItem={(item) => {
                  // Hapus lokal; kalau sudah ship, useEffect di atas minta konfirmasi → undo NAV per SKU
                  useCurrentBill.getState().removeFromCurrentBill(item);
                }}
              />
            </View>

            {/* Shrink-wrap: only consumes height when promo/diskon/voucher UI exists */}
            <BillAdjustmentsPanel />
          </View>

          <BillTotalsFooter
            cebelumDiskon={cebelumDiskon}
            setelahDiskon={setelahDiskon}
            isCalculating={isCalculating}
            billActionsProps={billActionsProps}
          />
        </View>
      </View>

      {/* Modals */}
      {isShowBillTersimpan && (
        <BillHistoryModal
          allBillTersimpan={allBillTersimpan}
          isShowBillTersimpan={isShowBillTersimpan}
          setIsShowBillTersimpan={setIsShowBillTersimpan}
          handlePickSavedBill={handlePickSavedBill}
          key={"billHistoryModal"}
        />
      )}
      {customerDialogPurpose !== enumCustomerDialog.HIDE && (
        <CustomerFormModal
          onClose={() => {
            setCustomerDialogPurpose(enumCustomerDialog.HIDE);
            setTitleForCustomerFormModal(null);
          }}
          callback={handleCetakBill}
          title={titleForCustomerFormModal}
          customerDialogPurpose={customerDialogPurpose}
          onSubmit={handleAddorSelectCustomer}
          isPaid={done}
          key={"pelanggan"}
        />
      )}
      {isShowPaymentMethodModal && (
        <DetailModal
          setModalVisible={setIsShowPaymentMethodModal}
          visible={isShowPaymentMethodModal}
          handleCetakBill={handleCetakBill}
          key={"paymentMethod"}
        />
      )}
      {showEditItemModal && (
        <EditItemModal
          showEditItemModal={showEditItemModal}
          setShowEditItemModal={setShowEditItemModal}
          tempEditItem={tempEditItem}
        />
      )}
      {isShowNomorTransaksiModal && (
        <ModalNomorTransaksi
          isVisible={isShowNomorTransaksiModal}
          onClose={() => setIsShowNomorTransaksiModal(false)}
          onSubmit={handleNomorTransaksiSubmit}
        />
      )}
      {isShowVoucherRedeemModal && (
        <ModalVoucherRedeem
          isVisible={isShowVoucherRedeemModal}
          onClose={() => {
            setIsShowVoucherRedeemModal(false);
          }}
        />
      )}
      <MidtransOptionModal
        visible={showPaymentModal}
        paymentUrl={paymentUrl}
        onClose={handleMidtransPaymentClose}
        onNavigationStateChange={handleMidtransNavigationStateChange}
      />
      
    </View>
  );
};

export default RegisterInvoice;

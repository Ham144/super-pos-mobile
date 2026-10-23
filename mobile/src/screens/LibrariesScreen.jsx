import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ToastAndroid,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  AppState,
} from "react-native";
import RegisterInvoice from "../components/RegisterInvoice";
import AddItemLockOverlay from "../components/AddItemLockOverlay";
import { Plus } from "lucide-react-native";
import {
  useCurrentBill,
  useInventoriesOffline,
  useLoading,
  useOutlet,
  useLiveStockRevision,
  isAddItemLocked,
} from "../store";
import OptionInventoriesModal from "../components/OptionInventoriesModal";
import FilterInventories from "../components/FilterInventories";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  filterVisibleInventories,
  loadRemovedInventorySkus,
} from "../utils/inventoryFilters";
import { getAllInventoriesOnlineInitial, getUserInfo } from "../api";
import { MODE_OUTLET } from "../constant";
import { applyServerSession } from "../utils/reconcileOutletSession";
import { useOnlineSync } from "../hooks/useOnlineSync";

const PAGE_LIMIT = 50;
/** Poll halaman yang sedang terlihat — bukan dump katalog penuh. */
const LIVE_STOCK_POLL_MS = 30_000;
/** Max loncat halaman Mongo yang penuh qty 0 (hindari loop ribuan SKU). */
const MAX_EMPTY_STOCK_PAGE_SKIPS = 5;

const LibrariesScreen = () => {
  const [showfilterModal, setshowFilterModal] = useState(false);
  const [isShowOptionsInventories, setShowOptionsInventories] = useState(false);
  const [selectedItem, setSelectedItem] = useState();
  const [favoritedInventorySkus, setFavoritedInventorySkus] = useState([]);
  const { setLoadingPrinting } = useLoading();
  const [isLoadingLive, setIsLoadingLive] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [livePage, setLivePage] = useState(1);
  const [liveHasMore, setLiveHasMore] = useState(true);

  const [filter, setFilter] = useState({
    startDate: "",
    endDate: "",
    limit: 100,
    skip: 0,
    asc: true,
    searchKey: "",
  });
  const [userInfo, setUserInfo] = useState();

  const { _id, addToCurrentBill, createCurrentBill, done } = useCurrentBill();
  const addItemLocked = useCurrentBill((s) => isAddItemLocked(s));
  const { inventoriesOffline: inventoriList, setInventoriesOffline } =
    useInventoriesOffline();
  const { outlet } = useOutlet();
  const liveStockRevision = useLiveStockRevision((s) => s.revision);
  const { handleSinkronisasi } = useOnlineSync();
  const reconcileInFlightRef = useRef(false);
  const fetchInFlightRef = useRef(false);
  /** Naik tiap fetch non-append — hasil stale (poll vs pull) diabaikan. */
  const fetchGenerationRef = useRef(0);

  const [filteredInventories, setFilteredInventories] = useState([]);
  const searchTimeout = useRef(null);
  const [lastUpdateTimestamp, setLastUpdateTimestamp] = useState("");
  const intervalIdRef = useRef(null);
  const livePollRef = useRef(null);
  const filterRef = useRef(filter);
  filterRef.current = filter;
  /** Outlet yang datanya sedang ditampilkan — ganti outlet = wajib flush list. */
  const listOutletIdRef = useRef(null);
  const outletIdRef = useRef(outlet?._id || null);
  outletIdRef.current = outlet?._id || null;

  // Prefer outlet store — jangan default ke offline sebelum mode ketahuan
  const isStateless = outlet?.mode === MODE_OUTLET.stateless;

  /** Saat masih tampil sebagai stateless, cek server — bisa sudah diganti ke offline. */
  const reconcileOutletIfNeeded = useCallback(async () => {
    if (reconcileInFlightRef.current) return null;
    reconcileInFlightRef.current = true;
    try {
      const payload = await getUserInfo();
      if (!payload?.outlet && !payload?.userInfo?.currentOutlet) return null;
      const result = await applyServerSession(payload);
      if (result?.needsResync && handleSinkronisasi) {
        try {
          await handleSinkronisasi();
        } catch (e) {
          console.warn("Auto sync setelah reconcile mode gagal:", e);
        }
      }
      return result;
    } catch (e) {
      console.warn("Reconcile outlet di LibrariesScreen gagal:", e);
      return null;
    } finally {
      reconcileInFlightRef.current = false;
    }
  }, [handleSinkronisasi]);

  const normalizeInventories = (list = []) =>
    Array.from(
      new Map(
        (list || [])
          .filter((item) => item?.isDisabled !== true)
          .map((item) => [item.sku || item._id, item]),
      ).values(),
    );

  const fetchLiveInventories = useCallback(
    async ({
      page = 1,
      append = false,
      searchKey = "",
      force = false,
      _emptySkips = 0,
    } = {}) => {
      // Poll/bootstrap: skip jika sudah ada fetch. Pull-to-refresh: force=true.
      if (fetchInFlightRef.current && !append && !force) return;

      let generation = fetchGenerationRef.current;
      if (!append) {
        generation = ++fetchGenerationRef.current;
        fetchInFlightRef.current = true;
      }
      setIsLoadingLive(true);
      try {
        // Hanya di refresh halaman 1: cek apakah admin sudah ganti ke offline
        if (!append && page === 1 && _emptySkips === 0) {
          const reconciled = await reconcileOutletIfNeeded();
          if (reconciled?.mode === MODE_OUTLET.offline) {
            // Jangan kosongkan list — bootstrap offline effect akan isi dari dump
            return;
          }
        }

        const response = await getAllInventoriesOnlineInitial(
          page,
          PAGE_LIMIT,
          searchKey,
        );

        // Pull baru / poll berikutnya sudah jalan — abaikan hasil ini
        if (!append && generation !== fetchGenerationRef.current) return;

        const totalItems = Number(response?.totalItems || 0);
        const apiHasMore =
          typeof response?.hasMore === "boolean"
            ? response.hasMore
            : page * PAGE_LIMIT < totalItems;

        let pageData = normalizeInventories(response?.data || []);
        // Stateless: sembunyikan stok habis di list (bukan tugas "pembersih" ganti outlet)
        if (outlet?.mode === MODE_OUTLET.stateless) {
          pageData = pageData.filter((item) => Number(item?.quantity) > 0);
        }

        // Halaman Mongo penuh qty 0 → loncat max N halaman (bukan scan 4000 SKU)
        if (
          !append &&
          pageData.length === 0 &&
          apiHasMore &&
          _emptySkips < MAX_EMPTY_STOCK_PAGE_SKIPS &&
          outlet?.mode === MODE_OUTLET.stateless
        ) {
          fetchInFlightRef.current = false;
          return fetchLiveInventories({
            page: page + 1,
            append: false,
            searchKey,
            force: true,
            _emptySkips: _emptySkips + 1,
          });
        }

        // Ganti atomik — jangan wipe list sebelum data datang (flash empty saat lock/poll).
        // Tapi JANGAN pertahankan list outlet lama setelah ganti outlet.
        const sameOutlet =
          listOutletIdRef.current &&
          outletIdRef.current &&
          String(listOutletIdRef.current) === String(outletIdRef.current);
        setFilteredInventories((prev) => {
          if (
            !append &&
            pageData.length === 0 &&
            prev.length > 0 &&
            sameOutlet
          ) {
            return prev;
          }
          const merged = append ? [...prev, ...pageData] : pageData;
          return normalizeInventories(merged);
        });
        listOutletIdRef.current = outletIdRef.current;
        setLivePage(page);
        setLiveHasMore(apiHasMore);
      } catch (error) {
        if (!append && generation !== fetchGenerationRef.current) return;
        console.log(error);
        ToastAndroid.show(
          error?.response?.data?.message ||
            error.message ||
            "Gagal memuat inventory",
          ToastAndroid.LONG,
        );
      } finally {
        if (!append && generation === fetchGenerationRef.current) {
          fetchInFlightRef.current = false;
        }
        setIsLoadingLive(false);
      }
    },
    [reconcileOutletIfNeeded, outlet?.mode],
  );

  const refreshLivePage = useCallback(() => {
    fetchLiveInventories({
      page: 1,
      append: false,
      searchKey: filterRef.current.searchKey || "",
    });
  }, [fetchLiveInventories]);

  const checkInventoryUpdates = async () => {
    if (isStateless) return;
    try {
      const lastUpdate = await AsyncStorage.getItem("lastInventoryUpdate");
      if (lastUpdate && lastUpdate !== lastUpdateTimestamp) {
        setLastUpdateTimestamp(lastUpdate);

        const storedInventories = filterVisibleInventories(
          JSON.parse(await AsyncStorage.getItem("inventories")),
          await loadRemovedInventorySkus(AsyncStorage),
        );

        setInventoriesOffline(storedInventories);
        handleSearchOffline(storedInventories);
      }
    } catch (error) {
      console.log(error);
      ToastAndroid.show(error.message, ToastAndroid.LONG);
    }
  };

  const handleSearchOffline = (inventories = inventoriList) => {
    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current);
    }

    searchTimeout.current = setTimeout(() => {
      if (!inventories) return;

      const searchTerm = filter.searchKey.toLowerCase();

      const filtered = inventories.filter((product) => {
        return (
          product.description?.toLowerCase().includes(searchTerm) ||
          product.sku?.toLowerCase().includes(searchTerm) ||
          product.barcode?.toLowerCase().includes(searchTerm)
        );
      });

      const uniqueFiltered = Array.from(
        new Map(filtered?.map((item) => [item.sku, item])).values(),
      );

      setFilteredInventories(uniqueFiltered);
    }, 300);
  };

  const handleSearch = () => {
    if (isStateless) {
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
      searchTimeout.current = setTimeout(() => {
        fetchLiveInventories({
          page: 1,
          append: false,
          searchKey: filter.searchKey,
        });
      }, 300);
      return;
    }
    handleSearchOffline();
  };

  // Bootstrap: stateless = live only; offline = AsyncStorage dump
  useEffect(() => {
    const bootstrap = async () => {
      const nextId = outlet?._id ? String(outlet._id) : null;
      const prevId = listOutletIdRef.current
        ? String(listOutletIdRef.current)
        : null;
      const outletSwitched = Boolean(prevId && nextId && prevId !== nextId);

      // Ganti outlet: flush UI segera (AsyncStorage sudah di-reset di reconcile)
      if (outletSwitched) {
        setFilteredInventories([]);
        setInventoriesOffline([]);
        setLivePage(1);
        setLiveHasMore(true);
        listOutletIdRef.current = nextId;
      }

      const lastUpdate = await AsyncStorage.getItem("lastInventoryUpdate");
      const userInfoRaw = await AsyncStorage.getItem("userInfo");
      const favoritedRaw = await AsyncStorage.getItem("favoritedInventorySkus");

      setFavoritedInventorySkus(favoritedRaw ? JSON.parse(favoritedRaw) : []);
      setLastUpdateTimestamp(lastUpdate || "");
      setUserInfo(userInfoRaw ? JSON.parse(userInfoRaw) : null);

      if (outlet?.mode === MODE_OUTLET.stateless) {
        await fetchLiveInventories({
          page: 1,
          append: false,
          searchKey: "",
          force: outletSwitched,
        });
        return;
      }

      if (!outlet?.mode) return;

      const storedInventories = JSON.parse(
        await AsyncStorage.getItem("inventories"),
      );
      const removedSkus = await loadRemovedInventorySkus(AsyncStorage);
      const visibleInventories = filterVisibleInventories(
        storedInventories,
        removedSkus,
      );
      const uniqueInventories = normalizeInventories(visibleInventories);
      setInventoriesOffline(uniqueInventories);
      setFilteredInventories(uniqueInventories);
      listOutletIdRef.current = nextId;
    };

    bootstrap();
  }, [fetchLiveInventories, setInventoriesOffline, outlet?._id, outlet?.mode]);

  // Offline-only: poll AsyncStorage dump
  useEffect(() => {
    if (isStateless || !outlet?.mode) return;

    checkInventoryUpdates();
    intervalIdRef.current = setInterval(checkInventoryUpdates, 10000);
    return () => {
      if (intervalIdRef.current) clearInterval(intervalIdRef.current);
    };
  }, [filter.searchKey, isStateless, lastUpdateTimestamp, outlet?.mode]);

  // Offline search against dump — JANGAN jalankan di stateless (bisa timpa qty NAV dengan cache)
  useEffect(() => {
    if (isStateless || !outlet?.mode) return;
    if (inventoriList) {
      handleSearchOffline();
    }
  }, [inventoriList, filter.searchKey, isStateless, outlet?.mode]);

  // Stateless search → live API
  useEffect(() => {
    if (!isStateless) return;
    handleSearch();
  }, [filter.searchKey, isStateless]);

  // Stateless: refetch setelah cetak/ship (bukan mount awal — itu bootstrap)
  useEffect(() => {
    if (!isStateless || liveStockRevision === 0) return;
    refreshLivePage();
  }, [liveStockRevision, isStateless, refreshLivePage]);

  useEffect(() => {
    if (!isStateless) return;

    const onAppState = (next) => {
      if (next === "active") refreshLivePage();
    };
    const sub = AppState.addEventListener("change", onAppState);

    livePollRef.current = setInterval(refreshLivePage, LIVE_STOCK_POLL_MS);
    return () => {
      sub?.remove?.();
      if (livePollRef.current) clearInterval(livePollRef.current);
    };
  }, [isStateless, refreshLivePage]);

  const handleLoadMore = () => {
    if (!isStateless || isLoadingLive || !liveHasMore) return;
    fetchLiveInventories({
      page: livePage + 1,
      append: true,
      searchKey: filter.searchKey,
    });
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (isStateless) {
        // force: jangan di-skip oleh poll 30s yang sedang in-flight
        await fetchLiveInventories({
          page: 1,
          append: false,
          searchKey: filterRef.current.searchKey || "",
          force: true,
        });
        return;
      }
      // Offline: muat ulang dump AsyncStorage
      const storedInventories = JSON.parse(
        (await AsyncStorage.getItem("inventories")) || "[]",
      );
      const removedSkus = await loadRemovedInventorySkus(AsyncStorage);
      const visibleInventories = filterVisibleInventories(
        storedInventories,
        removedSkus,
      );
      const uniqueInventories = normalizeInventories(visibleInventories);
      setInventoriesOffline(uniqueInventories);
      setFilteredInventories(uniqueInventories);
    } catch (e) {
      console.warn("Pull refresh Libraries gagal:", e?.message || e);
      ToastAndroid.show(
        e?.message || "Gagal refresh inventory",
        ToastAndroid.SHORT,
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateCurrentBill = async (item) => {
    setLoadingPrinting(false);
    if (!item?.sku || !item?.RpHargaDasar) {
      ToastAndroid?.show("Item tidak lengkap", ToastAndroid.SHORT);
      return;
    }

    const bill = {
      sku: item.sku,
      description: item?.description,
      quantity: 1,
      RpHargaDasar: item?.RpHargaDasar?.$numberDecimal ?? item?.RpHargaDasar,
      RpHargaLowest: item?.RpHargaLowest?.$numberDecimal ?? item?.RpHargaLowest,
      limitQuantity: item.quantity,
      user: userInfo?.username,
    };

    setTimeout(() => {
      createCurrentBill(bill);
    }, 0);
  };

  const HandleAddToInvoice = async (item) => {
    if (!item?.sku || !item?.RpHargaDasar) {
      ToastAndroid?.show("Item tidak lengkap", ToastAndroid.SHORT);
      return;
    }

    const bill = {
      sku: item.sku,
      description: item.description,
      quantity: 1,
      RpHargaDasar: item?.RpHargaDasar?.$numberDecimal ?? item?.RpHargaDasar,
      RpHargaLowest: item?.RpHargaLowest?.$numberDecimal ?? item?.RpHargaLowest,
      limitQuantity: item.quantity,
    };

    setTimeout(() => {
      addToCurrentBill(bill);
    }, 0);
  };

  const handleHideFilterModal = () => {
    setshowFilterModal(false);
  };

  const handleShowOptions = (item) => {
    setShowOptionsInventories(true);
    setSelectedItem(item);
  };

  const hargaDasar = (item) =>
    item?.RpHargaDasar?.$numberDecimal ?? item?.RpHargaDasar ?? 0;

  return (
    <View className="flex-1 bg-white flex-row pt-1">
      <View className="w-full absolute ">
        <FilterInventories
          filter={filter}
          setFilter={setFilter}
          handleHideFilterModal={handleHideFilterModal}
          handleSearch={handleSearch}
          showfilterModal={showfilterModal}
          key={"searchbardanfilternya"}
        />
      </View>
      <View className="flex-1">
      <FlatList
        data={filteredInventories}
        contentContainerStyle={{
          paddingBottom: 10,
          paddingTop: addItemLocked ? 88 : 50,
          flexGrow: 1, // wajib agar pull-to-refresh jalan saat list kosong
        }}
        maxToRenderPerBatch={30}
        initialNumToRender={20}
        keyExtractor={(item) => item?.sku || item?._id}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#1e3a8a"]}
            tintColor="#1e3a8a"
          />
        }
        ListFooterComponent={
          isStateless && isLoadingLive && !refreshing ? (
            <ActivityIndicator style={{ marginVertical: 12 }} />
          ) : null
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            disabled={done || addItemLocked}
            onPress={() => handleShowOptions(item)}
            className={`flex-row items-center justify-between w-full bg-white shadow-md rounded-lg mb-4 p-4 ${
              item?.isDisabled ||
              item?.quantity <= 0 ||
              hargaDasar(item) == 0 ||
              addItemLocked
                ? "opacity-50"
                : ""
            }`}
          >
            <View style={{ flex: 1 }}>
              <Text
                className="text-gray-800 font-semibold"
                style={{ fontFamily: "gilroyRegular" }}
              >
                {item?.sku || item?.description}
              </Text>

              <Text className="text-sm text-gray-500 mr-2">
                <Text
                  className="font-medium"
                  style={{ fontFamily: "gilroyRegular" }}
                >
                  {favoritedInventorySkus?.includes(item.sku) && "fav"}
                </Text>
              </Text>

              <Text className="text-sm text-gray-500 mr-2">
                Brand:{" "}
                <Text
                  className="font-medium"
                  style={{ fontFamily: "gilroyRegular" }}
                >
                  {item?.description || "tidak ada desc"}
                </Text>
              </Text>
            </View>

            <View>
              <Text
                className="text-lg text-green-600 font-bold mr-2"
                style={{ fontFamily: "gilroyRegular" }}
              >
                Rp.{" "}
                {Intl.NumberFormat("id-ID", {
                  currency: "IDR",
                }).format(hargaDasar(item))}
              </Text>
            </View>

            <View className="flex-row items-center justify-center">
              <Text
                className="text-sm text-gray-600 mr-2"
                style={{ fontFamily: "gilroyRegular" }}
              >
                {item?.quantity > 0 ? (
                  <>
                    Stok:{" "}
                    <Text
                      className="font-medium"
                      style={{ fontFamily: "gilroyRegular" }}
                    >
                      {item?.quantity}
                    </Text>{" "}
                    items
                  </>
                ) : (
                  <Text
                    className="text-sm text-red-600 mr-2"
                    style={{ fontFamily: "gilroyRegular" }}
                  >
                    Stok habis {item?.quantity}
                  </Text>
                )}
              </Text>

              {item.isDisabled ? (
                <View className="gap-y-2 flex items-center">
                  <Text
                    className="text-gray-500 text-center"
                    style={{ fontFamily: "gilroyRegular" }}
                  >
                    Item Disabled
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  disabled={
                    item?.isDisabled ||
                    hargaDasar(item) < 1 ||
                    done ||
                    addItemLocked
                  }
                  className="bg-blue-950 rounded-md text-center px-4 py-2 flex items-center justify-center hover:opacity-25"
                  onPress={() => {
                    setTimeout(() => {
                      if (!_id) {
                        handleCreateCurrentBill(item);
                      } else {
                        HandleAddToInvoice(item);
                      }
                    }, 0);
                  }}
                >
                  <Text
                    className="text-white"
                    style={{ fontFamily: "gilroyRegular" }}
                  >
                    <Plus size={30} color="white" />
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={() => (
          <View className="flex-1 items-center justify-center py-16 px-4">
            <Text
              className="text-lg font-bold text-gray-800 text-center"
              style={{ fontFamily: "gilroyRegular" }}
            >
              {isLoadingLive || refreshing
                ? "Memuat inventori..."
                : "Tidak Ada Inventori yang bisa ditampilkan"}
            </Text>
            {!isLoadingLive && !refreshing ? (
              <Text className="text-sm text-gray-500 mt-2 text-center">
                Tarik ke bawah untuk memuat ulang
              </Text>
            ) : null}
          </View>
        )}
        windowSize={5}
        removeClippedSubviews={true}
      />
      <AddItemLockOverlay />
      </View>

      <RegisterInvoice />
      {isShowOptionsInventories && (
        <OptionInventoriesModal
          isShowOptionsInventories={isShowOptionsInventories}
          setShowOptionsInventories={setShowOptionsInventories}
          selectedItem={selectedItem}
        />
      )}
    </View>
  );
};

export default LibrariesScreen;

import { SquareChevronRight, Search } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  ToastAndroid,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DrawerActions } from "@react-navigation/native";
import { getAllInventoriesOnlineInitial } from "../api";
import { useOutlet } from "../store";
import { MODE_OUTLET } from "../constant";
import {
  filterVisibleInventories,
  loadRemovedInventorySkus,
} from "../utils/inventoryFilters";

const PAGE_LIMIT = 50;
/** Batas aman fetch penuh untuk layar stok (overview). */
const MAX_PAGES = 40;

const InventoriScreen = ({ navigation }) => {
  const { outlet } = useOutlet();
  const isStateless = outlet?.mode === MODE_OUTLET.stateless;

  const [inventories, setInventories] = useState([]);
  const [filteredInventories, setFilteredInventories] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stockFilter, setStockFilter] = useState("all"); // all, low, out

  const normalize = (list = []) =>
    Array.from(
      new Map(
        (list || [])
          .filter((item) => item?.isDisabled !== true)
          .map((item) => [item.sku || item._id, item]),
      ).values(),
    );

  const loadFromAsyncStorage = async () => {
    const inventoriesData = await AsyncStorage.getItem("inventories");
    if (!inventoriesData) return [];
    const parsed = JSON.parse(inventoriesData);
    const removedSkus = await loadRemovedInventorySkus(AsyncStorage);
    return normalize(
      filterVisibleInventories(Array.isArray(parsed) ? parsed : [], removedSkus),
    );
  };

  /** Stateless: stok live dari API (halaman demi halaman). Offline: dump AsyncStorage. */
  const loadInventories = useCallback(async () => {
    // Tunggu mode outlet ketahuan — jangan fallback AsyncStorage (bisa 1 item stale)
    if (!outlet?.mode) return;

    try {
      setIsLoading(true);

      if (isStateless) {
        let page = 1;
        let all = [];
        let hasMore = true;
        while (hasMore && page <= MAX_PAGES) {
          const response = await getAllInventoriesOnlineInitial(
            page,
            PAGE_LIMIT,
            "",
          );
          const pageData = normalize(response?.data || []);
          all = normalize([...all, ...pageData]);
          // BE hasMore = sisa halaman Mongo (sebelum filter qty NAV 0).
          // Jangan berhenti hanya karena halaman ini kosong setelah filter stok —
          // halaman berikutnya bisa masih punya qty > 0.
          const totalItems = Number(response?.totalItems || 0);
          hasMore =
            typeof response?.hasMore === "boolean"
              ? response.hasMore
              : page * PAGE_LIMIT < totalItems;
          page += 1;
        }
        const sorted = all.sort((a, b) =>
          String(a.description || "").localeCompare(String(b.description || "")),
        );
        setInventories(sorted);
        setFilteredInventories(sorted);
        return;
      }

      const sorted = (await loadFromAsyncStorage()).sort((a, b) =>
        String(a.description || "").localeCompare(String(b.description || "")),
      );
      setInventories(sorted);
      setFilteredInventories(sorted);
    } catch (error) {
      console.error("Error loading inventories:", error);
      ToastAndroid.show(
        error?.response?.data?.message ||
          error?.message ||
          "Gagal memuat inventori",
        ToastAndroid.LONG,
      );
    } finally {
      setIsLoading(false);
    }
  }, [isStateless, outlet?.mode]);

  useEffect(() => {
    loadInventories();
  }, [loadInventories, outlet?._id, outlet?.mode]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadInventories();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    filterInventories();
  }, [searchQuery, stockFilter, inventories]);

  const filterInventories = () => {
    let filtered = [...inventories];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.description?.toLowerCase().includes(query) ||
          item.sku?.toLowerCase().includes(query) ||
          (item.barcodeItem &&
            item.barcodeItem.toLowerCase().includes(query)),
      );
    }

    if (stockFilter === "low") {
      filtered = filtered.filter(
        (item) => item.quantity > 0 && item.quantity <= 5,
      );
    } else if (stockFilter === "out") {
      filtered = filtered.filter((item) => item.quantity === 0);
    }

    setFilteredInventories(filtered);
  };

  const renderInventoryItem = ({ item }) => {
    const price =
      item.RpHargaDasar && item.RpHargaDasar.$numberDecimal
        ? Number(item.RpHargaDasar.$numberDecimal).toLocaleString("id-ID")
        : item.RpHargaDasar
          ? Number(item.RpHargaDasar).toLocaleString("id-ID")
          : "0";

    const stockStatus =
      item.quantity === 0 ? "out" : item.quantity <= 5 ? "low" : "normal";

    const stockStatusStyles = {
      out: "bg-red-100 text-red-700",
      low: "bg-yellow-100 text-yellow-700",
      normal: "bg-green-100 text-green-700",
    };

    return (
      <View className="bg-white p-4 mb-2 rounded-lg shadow-sm border border-gray-100">
        <View className="flex-row justify-between">
          <View className="flex-1">
            <Text
              className="font-bold text-gray-800"
              style={{ fontFamily: "gilroyRegular" }}
            >
              {item.description}
            </Text>
            <Text
              className="text-gray-600 text-sm"
              style={{ fontFamily: "gilroyRegular" }}
            >
              SKU: {item.sku}
            </Text>
            {item.barcodeItem && (
              <Text
                className="text-gray-500 text-xs"
                style={{ fontFamily: "gilroyRegular" }}
              >
                Barcode: {item.barcodeItem}
              </Text>
            )}
          </View>
          <View className="justify-center">
            <Text
              className="font-bold text-gray-800"
              style={{ fontFamily: "gilroyRegular" }}
            >
              Rp {price}
            </Text>
          </View>
        </View>

        <View className="flex-row justify-between mt-2 items-center">
          <View
            className={`px-2 py-1 rounded-full ${stockStatusStyles[stockStatus]}`}
          >
            <Text
              className="text-xs font-medium"
              style={{ fontFamily: "gilroyRegular" }}
            >
              Stok: {item.quantity}
            </Text>
          </View>
          <Text
            className="text-gray-500 text-xs"
            style={{ fontFamily: "gilroyRegular" }}
          >
            {isStateless ? "Qty NAV" : `Terjual: ${item.terjual || 0}`}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View className="flex-1 bg-gray-50">
      <View className="bg-white px-4 pt-4 pb-2 shadow-sm">
        {isStateless ? (
          <Text
            className="text-xs text-purple-700 mb-2"
            style={{ fontFamily: "gilroyRegular" }}
          >
            Mode stateless — stok live dari server/NAV (bukan dump offline)
          </Text>
        ) : null}
        <View className="flex-row items-center bg-gray-100 rounded-lg px-3 py-2 mb-3">
          <Search size={18} color="#6B7280" />
          <TextInput
            className="flex-1 ml-2 text-gray-800"
            placeholder="Cari produk (nama, SKU, barcode)"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <View className="flex-row justify-end gap-x-3 mb-2">
          <TouchableOpacity
            className={`px-3 py-1 rounded-full ${
              stockFilter === "all" ? "bg-blue-950" : "bg-gray-200"
            }`}
            onPress={() => setStockFilter("all")}
          >
            <Text
              className={stockFilter === "all" ? "text-white" : "text-gray-700"}
            >
              Semua
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className={`px-3 py-1 rounded-full ${
              stockFilter === "low" ? "bg-yellow-500" : "bg-gray-200"
            }`}
            onPress={() => setStockFilter("low")}
          >
            <Text
              className={stockFilter === "low" ? "text-white" : "text-gray-700"}
            >
              Stok Menipis
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            className={`px-3 py-1 rounded-full ${
              stockFilter === "out" ? "bg-red-500" : "bg-gray-200"
            }`}
            onPress={() => setStockFilter("out")}
          >
            <Text
              className={stockFilter === "out" ? "text-white" : "text-gray-700"}
            >
              Stok Habis
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {isLoading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text
            className="mt-2 text-gray-600"
            style={{ fontFamily: "gilroyRegular" }}
          >
            Memuat inventori...
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredInventories}
          renderItem={renderInventoryItem}
          keyExtractor={(item) => item._id || item.sku}
          contentContainerStyle={{ padding: 12, flexGrow: 1 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListEmptyComponent={
            <View className="flex-1 justify-center items-center py-20">
              <Text
                className="text-gray-500"
                style={{ fontFamily: "gilroyRegular" }}
              >
                Tidak ada produk ditemukan
              </Text>
              <Text className="text-gray-400 text-xs mt-2">
                Tarik ke bawah untuk memuat ulang
              </Text>
            </View>
          }
          ListHeaderComponent={
            <View className="flex-row justify-between mb-2">
              <Text
                className="text-gray-500 text-sm"
                style={{ fontFamily: "gilroyRegular" }}
              >
                Total: {filteredInventories.length} dari {inventories.length}{" "}
                produk
              </Text>
            </View>
          }
        />
      )}

      <View className="absolute bottom-14 left-0">
        <TouchableOpacity
          onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          className="px-2 bg-blue-300 py-4 rounded-r-lg items-center justify-center"
        >
          <Text>
            <SquareChevronRight size={20} color={"white"} />
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default InventoriScreen;

import React, { useCallback, useState } from "react";
import { TouchableOpacity, Text, RefreshControl } from "react-native";
import { View, ScrollView } from "react-native";
import { DrawerActions } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import SettlementPrint from "../components/SettlementPrint";
import EndOfDayskuView from "../components/EndOfDaySkuView";
import { SquareChevronRight, Calendar } from "lucide-react-native";
import { useOutlet } from "../store";
import { MODE_OUTLET } from "../constant";

const SummaryScreen = ({ navigation }) => {
  const { outlet } = useOutlet();
  const queryClient = useQueryClient();
  const isStateless = outlet?.mode === MODE_OUTLET.stateless;
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const formatCurrency = (amount) => {
    if (!amount) return "Rp 0";
    return `Rp ${amount?.toLocaleString("id-ID")}`;
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["paymentMethodRanking"] }),
        queryClient.invalidateQueries({ queryKey: ["endOfDayBySku"] }),
      ]);
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["paymentMethodRanking"] }),
        queryClient.refetchQueries({ queryKey: ["endOfDayBySku"] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  return (
    <View className="flex-1 bg-[#F9FAFB]">
      {/* Date Navigation - Enhanced Premium Look */}
      <View className="bg-white pt-14 pb-4 px-4 shadow-sm border-b border-gray-100">
        <View className="flex-row items-center justify-between">
          <TouchableOpacity
            onPress={() => {
              const prevDate = new Date(selectedDate);
              prevDate.setDate(prevDate.getDate() - 1);
              setSelectedDate(prevDate);
            }}
            className="bg-blue-50 p-3 rounded-xl active:bg-blue-100"
          >
            <Text className="text-blue-600 font-bold text-xl">‹</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setShowDatePicker(true)}
            className="flex-1 mx-4 bg-gray-50 py-3 rounded-2xl border border-gray-100 items-center justify-center"
          >
            <View className="flex-row items-center">
              <Calendar size={16} color="#3b82f6" className="mr-2" />
              <Text
                className="text-gray-800 font-bold text-base"
                style={{ fontFamily: "gilroyBold" }}
              >
                {selectedDate.toLocaleDateString("id-ID", {
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </Text>
            </View>
            <Text className="text-blue-950 text-[10px] mt-0.5 font-medium">
              Tap to change date
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              const nextDate = new Date(selectedDate);
              nextDate.setDate(nextDate.getDate() + 1);
              setSelectedDate(nextDate);
            }}
            className="bg-blue-50 p-3 rounded-xl active:bg-blue-100"
          >
            <Text className="text-blue-600 font-bold text-xl">›</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 100,
          gap: 20,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={true}
        nestedScrollEnabled={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#1e3a8a"]}
            tintColor="#1e3a8a"
          />
        }
      >
        {isStateless ? (
          <Text
            className="text-xs text-purple-700 px-1"
            style={{ fontFamily: "gilroyRegular" }}
          >
            Mode stateless — ringkasan dari invoice Mongo (bukan dump offline).
            Filter tanggal pakai tanggal bayar bila ada.
          </Text>
        ) : null}
        {!outlet?.kodeOutlet ? (
          <Text className="text-center text-amber-700 my-4">
            Outlet belum siap — buka ulang setelah login.
          </Text>
        ) : null}
        {selectedDate && (outlet?._id || outlet?.kodeOutlet) && (
          <SettlementPrint
            key={`settlement-${outlet._id || outlet.kodeOutlet}-${outlet?.mode || ""}`}
            formatCurrency={formatCurrency}
            storeName={outlet?.namaOutlet || ""}
            selectedDate={selectedDate}
          />
        )}

        {selectedDate && (outlet?._id || outlet?.kodeOutlet) && (
          <EndOfDayskuView
            key={`eod-${outlet._id || outlet.kodeOutlet}-${outlet?.mode || ""}`}
            formatCurrency={formatCurrency}
            storeName={outlet?.namaOutlet || ""}
            selectedDate={selectedDate}
          />
        )}
      </ScrollView>
      <View className="absolute bottom-14 left-0 z-20">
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

export default SummaryScreen;

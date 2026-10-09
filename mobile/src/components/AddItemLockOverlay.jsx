import React from "react";
import { Text, View } from "react-native";
import { Lock } from "lucide-react-native";
import { isAddItemLocked, useCurrentBill, useOutlet } from "../store";

/**
 * Banner di atas daftar — jangan full-screen overlay (itu blokir FlatList
 * pull-to-refresh / scroll). Tombol + dinonaktifkan lewat isAddItemLocked di list.
 */
const AddItemLockOverlay = () => {
  const outletMode = useOutlet((s) => s.outlet?.mode);
  const isLocked = useCurrentBill(
    (s) => outletMode === "stateless" && isAddItemLocked(s),
  );

  if (!isLocked) return null;

  return (
    <View
      pointerEvents="box-none"
      className="absolute left-0 right-0 top-12 z-50 px-3"
    >
      <View className="bg-slate-900/90 rounded-xl px-4 py-3 flex-row items-center gap-x-3 border border-slate-700">
        <Lock size={22} color="white" />
        <View className="flex-1">
          <Text className="text-white text-sm font-bold">
            Inventory dikunci
          </Text>
          <Text className="text-slate-200 text-xs mt-0.5">
            Bill sudah dicetak ke NAV — item tidak bisa ditambah. Bayar atau
            Clear. Tarik ke bawah untuk refresh stok.
          </Text>
        </View>
      </View>
    </View>
  );
};

export default AddItemLockOverlay;

import React, { useState, useEffect } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DrawerNavigation from "../navigations/DrawerNavigator.jsx";
import LoginScreen from "../screens/LoginScreen.jsx";
import { getUserInfo } from "../api.js";
import { useOnlineSync } from "../hooks/useOnlineSync.js";
import * as Updates from "expo-updates";
import { environment } from "../constant.js";
import { applyServerSession } from "../utils/reconcileOutletSession.js";
import { hydrateStatelessBillsFromServer } from "../utils/statelessBills.js";

export default function Index() {
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const { data: isOnline, handleSinkronisasi } = useOnlineSync();

  useEffect(() => {
    async function checkAndApplyUpdates() {
      if (environment == "development") return;

      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (error) {
        // Native ON_LOAD sudah handle; gagal di sini biasanya offline sementara
      }
    }

    checkAndApplyUpdates();
  }, []);

  const clearLocalAuth = async () => {
    try {
      await AsyncStorage.multiRemove(["token", "userInfo", "outlet"]);
    } catch (_) {
      /* ignore */
    }
    setIsAuthenticated(false);
  };

  useEffect(() => {
    const checkAuthStatus = async () => {
      try {
        const token = await AsyncStorage.getItem("token");
        if (!token) {
          await clearLocalAuth();
          return;
        }

        if (isOnline) {
          const payload = await getUserInfo();
          if (!payload) {
            await clearLocalAuth();
            return;
          }
          if (
            payload.code === "OUTLET_REQUIRED" ||
            payload.code === "OUTLET_ACCESS_REVOKED"
          ) {
            Alert.alert(
              payload.code === "OUTLET_ACCESS_REVOKED"
                ? "Akses outlet dicabut"
                : "Outlet diperlukan",
              payload.message || "Akun belum terhubung ke outlet",
            );
            await clearLocalAuth();
            return;
          }
          const result = await applyServerSession(payload);
          if (!result.ok) {
            Alert.alert(
              "Outlet diperlukan",
              "Akun belum terhubung ke outlet. Minta admin assign ke kasirList.",
            );
            await clearLocalAuth();
            return;
          }
          setIsAuthenticated(true);
          if (result.needsResync && handleSinkronisasi) {
            try {
              await handleSinkronisasi();
            } catch (e) {
              console.warn("Auto sync setelah ganti outlet gagal:", e);
            }
          } else if (result.mode === "stateless") {
            try {
              await hydrateStatelessBillsFromServer({
                kodeOutlet: result.outlet?.kodeOutlet,
                outletId: result.outlet?._id,
              });
            } catch (e) {
              console.warn("Hydrate bill setelah sesi gagal:", e);
            }
          }
        } else {
          const userInfo = await AsyncStorage.getItem("userInfo");
          if (userInfo) {
            setIsAuthenticated(true);
          } else {
            Alert?.alert(
              "Data login tidak Ditemukan dan aplikasi sedang offline",
              "Hidupkan Koneksi Internet atau cobalah lagi nanti",
            );
            await clearLocalAuth();
          }
        }
      } catch (error) {
        await clearLocalAuth();
      }
    };

    checkAuthStatus();
  }, [isOnline]);

  const handleLoginSuccess = async () => {
    const payload = await getUserInfo();
    if (
      !payload ||
      payload.code === "OUTLET_REQUIRED" ||
      payload.code === "OUTLET_ACCESS_REVOKED"
    ) {
      Alert.alert(
        "Outlet diperlukan",
        payload?.message ||
          "Akun belum terhubung ke outlet. Minta admin assign ke kasirList.",
      );
      await clearLocalAuth();
      return;
    }
    const result = await applyServerSession(payload);
    if (!result.ok) {
      Alert.alert(
        "Outlet diperlukan",
        "Akun belum terhubung ke outlet. Minta admin assign ke kasirList.",
      );
      await clearLocalAuth();
      return;
    }
    setIsAuthenticated(true);
    if (result.needsResync && handleSinkronisasi) {
      try {
        await handleSinkronisasi();
      } catch (e) {
        console.warn("Auto sync setelah login/ganti outlet gagal:", e);
      }
    } else if (result.mode === "stateless") {
      try {
        await hydrateStatelessBillsFromServer({
          kodeOutlet: result.outlet?.kodeOutlet,
          outletId: result.outlet?._id,
        });
      } catch (e) {
        console.warn("Hydrate bill setelah login gagal:", e);
      }
    }
  };

  if (isAuthenticated === null) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: "#1E3A8A",
        }}
      >
        <ActivityIndicator size="large" color="#ffffff" />
        <Text style={{ color: "white", marginTop: 16 }}>
          Memeriksa status login anda...
        </Text>
      </View>
    );
  }

  return isAuthenticated ? (
    <DrawerNavigation />
  ) : (
    <LoginScreen onLoginSuccess={handleLoginSuccess} />
  );
}

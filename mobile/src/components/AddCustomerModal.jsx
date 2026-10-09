import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ToastAndroid,
  Platform,
  ScrollView,
  Alert,
  StyleSheet,
} from "react-native";
import { useCurrentBill } from "../store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteCustomer, getCustomerList } from "../api";
import { MousePointer2, Pencil, Trash2 } from "lucide-react-native";
import { enumCustomerDialog } from "../dir/enumList";

/**
 * Selaras Customer.model: name (required), phone, alamat.
 * Tidak ada email / jenisKelamin di schema.
 */
const CustomerFormModal = ({
  customerDialogPurpose,
  onClose,
  title,
  callback,
}) => {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [address, setAddress] = useState("");
  const [currentTab, setCurrentTab] = useState("pick"); // create || pick

  const {
    customerName: customerNameZustand,
    customerPhone: customerPhoneZustand,
    customerAddress,
    setCustomerEmail: setCustomerEmailZustand,
    setCustomerName: setCustomerNameZustand,
    setCustomerPhone: setCustomerPhoneZustand,
    setCustomerJenisKel,
    setCustomerAddress,
    futureVoucher,
    setFutureVoucher,
  } = useCurrentBill();

  const queryClient = useQueryClient();
  const { data: customerOffline } = useQuery({
    queryFn: getCustomerList,
    queryKey: ["customer"],
  });
  const { mutateAsync: handleDeleteCustomer } = useMutation({
    mutationFn: (customerToDel) =>
      deleteCustomer(customerToDel, customerOffline),
    onSuccess: () => {
      queryClient.invalidateQueries(["customer"]);
    },
    onError: (err) => console.log(err),
  });

  const buildCustomerPayload = () => ({
    name: String(customerName || "").trim(),
    phone: String(customerPhone || "").trim() || null,
    alamat: String(address || "").trim() || "",
  });

  const applyCustomerToBill = (payload) => {
    setCustomerNameZustand(payload.name || "");
    setCustomerPhoneZustand(payload.phone || "");
    setCustomerAddress(payload.alamat || "");
    // Field legacy di bill store — kosongkan (tidak ada di Customer.model)
    setCustomerEmailZustand("");
    setCustomerJenisKel("");
  };

  const upsertLocalCustomer = async (payload) => {
    let list = [];
    try {
      const raw = await AsyncStorage.getItem("customer");
      list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }

    const phoneKey = payload.phone ? String(payload.phone) : "";
    const idx = list.findIndex((c) => {
      if (phoneKey && c?.phone && String(c.phone) === phoneKey) return true;
      if (
        !phoneKey &&
        payload.name &&
        String(c?.name || "").toLowerCase() === payload.name.toLowerCase() &&
        !c?.phone
      ) {
        return true;
      }
      return false;
    });

    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        name: payload.name,
        phone: payload.phone,
        alamat: payload.alamat,
      };
      delete list[idx].email;
      delete list[idx].jenisKelamin;
    } else {
      list.push(payload);
    }

    await AsyncStorage.setItem("customer", JSON.stringify(list));
    queryClient.invalidateQueries(["customer"]);
  };

  const handleSubmit = async () => {
    const payload = buildCustomerPayload();
    if (!payload.name) {
      Alert.alert("Nama wajib", "Nama pelanggan harus diisi");
      return;
    }

    if (customerDialogPurpose === enumCustomerDialog.VOUCHER) {
      if (!payload.phone) {
        Alert.alert(
          "Nomor telepon diperlukan",
          "Untuk voucher, nomor telepon pelanggan wajib diisi",
        );
        return;
      }
    }

    try {
      applyCustomerToBill(payload);
      await upsertLocalCustomer(payload);
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
      onClose();
    } catch (error) {
      console.error("Error saving customer:", error);
      ToastAndroid?.show("Terjadi kesalahan", ToastAndroid.SHORT);
    }
  };

  const handleEditCustomer = async (cust) => {
    setCustomerName(cust?.name || "");
    setCustomerPhone(cust?.phone || "");
    setAddress(cust?.alamat || "");
    setCurrentTab("create");
  };

  const handlePressTabCustomerList = async () => {
    try {
      if (!customerOffline?.length) {
        queryClient.invalidateQueries(["customer"]);
      }
      setCurrentTab("pick");
    } catch (error) {
      console.log(error);
      if (Platform.OS === "android") {
        ToastAndroid.show("Terjadi kesalahan", ToastAndroid.SHORT);
      }
    }
  };

  const handlePickCustomer = async (customer) => {
    try {
      applyCustomerToBill({
        name: customer?.name || "",
        phone: customer?.phone || null,
        alamat: customer?.alamat || "",
      });
    } catch (error) {
      console.log(error);
      if (Platform.OS === "android") {
        ToastAndroid.show("Terjadi kesalahan", ToastAndroid.SHORT);
      }
    } finally {
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
      onClose();
    }
  };

  useEffect(() => {
    if (customerDialogPurpose === enumCustomerDialog.VOUCHER) {
      setCustomerName(customerNameZustand || "");
      setCustomerPhone(customerPhoneZustand || "");
      setAddress(customerAddress || "");
    } else {
      setCustomerName("");
      setCustomerPhone("");
      setAddress("");
    }
  }, [customerDialogPurpose]);

  useEffect(() => {
    if (customerDialogPurpose === enumCustomerDialog.HIDE) {
      if (typeof callback === "function") {
        callback();
      }
    }
  }, [customerDialogPurpose, callback]);

  const isModalVisible =
    typeof customerDialogPurpose === "string" &&
    customerDialogPurpose !== enumCustomerDialog?.HIDE;

  const handleClose = () => {
    if (
      customerDialogPurpose === enumCustomerDialog.VOUCHER &&
      futureVoucher?.length > 0
    ) {
      if (Platform.OS === "android") {
        Alert.alert(
          "Konfirmasi",
          "Menutup form ini akan menghapus voucher yang akan diberikan. Lanjutkan?",
          [
            { text: "Batal", style: "cancel" },
            {
              text: "Ya, Hapus Voucher",
              onPress: () => {
                setFutureVoucher([]);
                onClose();
              },
            },
          ],
        );
      } else {
        setFutureVoucher([]);
        onClose();
      }
      return;
    }
    onClose();
  };

  return (
    <Modal
      visible={isModalVisible}
      animationType="slide"
      transparent={true}
      onRequestClose={handleClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{"CUSTOMER"}</Text>
            <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
              {customerDialogPurpose === enumCustomerDialog.VOUCHER ? (
                <TouchableOpacity onPress={handleClose}>
                  <Text style={styles.rejectButtonText}>Tolak Voucher</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.closeButtonText}>Tutup</Text>
              )}
            </TouchableOpacity>
          </View>

          <Text className="text-center text-lg font-bold text-wrap w-[90%] text-gray-600 mx-auto items-center justify-center">
            {title ? title : "Tambahkan Pelanggan Baru"}
          </Text>

          <View style={styles.tabBar}>
            <TouchableOpacity
              style={[
                styles.tabBarItem,
                currentTab === "create" && styles.activeTabItem,
              ]}
              onPress={() => setCurrentTab("create")}
            >
              <Text
                style={[
                  styles.tabText,
                  currentTab === "create" && styles.activeTabText,
                ]}
              >
                Tambahkan Pelanggan
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.tabBarItem,
                currentTab === "pick" && styles.activeTabItem,
              ]}
              onPress={() => handlePressTabCustomerList()}
            >
              <Text
                style={[
                  styles.tabText,
                  currentTab === "pick" && styles.activeTabText,
                ]}
              >
                Pilih Pelanggan
              </Text>
            </TouchableOpacity>
          </View>

          {currentTab === "pick" && (
            <View style={styles.searchContainer}>
              <TextInput
                placeholder="Cari nama / telepon..."
                style={styles.searchInput}
              />
            </View>
          )}

          {currentTab === "create" ? (
            <ScrollView style={styles.scrollView}>
              <View style={styles.formContainer}>
                <Text style={styles.inputLabel}>Nama (wajib):</Text>
                <TextInput
                  style={styles.textInput}
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Nama pelanggan"
                />

                <Text style={styles.inputLabel}>Telepon (opsional):</Text>
                <TextInput
                  style={styles.textInput}
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  keyboardType="phone-pad"
                  placeholder="08…"
                />

                <Text style={styles.inputLabel}>Alamat (opsional):</Text>
                <TextInput
                  style={styles.textInput}
                  value={address}
                  onChangeText={setAddress}
                  multiline={true}
                  numberOfLines={3}
                  placeholder="Alamat"
                />

                <View style={styles.buttonContainer}>
                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={onClose}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>

                  {customerDialogPurpose === enumCustomerDialog.VOUCHER && (
                    <TouchableOpacity
                      style={styles.rejectButton}
                      onPress={handleClose}
                    >
                      <Text style={styles.rejectButtonText}>Tolak Voucher</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.submitButton}
                    onPress={handleSubmit}
                  >
                    <Text style={styles.submitButtonText}>Submit</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          ) : (
            <View style={styles.customerListContainer}>
              {customerOffline && customerOffline.length > 0 ? (
                <ScrollView style={styles.scrollView}>
                  <View style={styles.tableHeader}>
                    {["Nama", "Telepon", "Alamat", "Aksi"].map((header) => (
                      <Text key={header} style={styles.headerText}>
                        {header}
                      </Text>
                    ))}
                  </View>

                  {customerOffline.map((customer, i) => (
                    <View
                      key={customer?._id || i}
                      style={[
                        styles.tableRow,
                        i % 2 === 0 ? styles.evenRow : styles.oddRow,
                      ]}
                    >
                      <Text style={styles.cellText}>
                        {customer?.name || ""}
                      </Text>
                      <Text style={styles.cellText}>
                        {customer?.phone || "-"}
                      </Text>
                      <Text style={styles.cellText} numberOfLines={2}>
                        {customer?.alamat || "-"}
                      </Text>

                      <View style={styles.actionButtons}>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => handlePickCustomer(customer)}
                        >
                          <MousePointer2 size={20} color={"#2A4B8D"} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => {
                            Alert.alert(
                              "Confirm Delete",
                              "Konfirmasi menghapus customer ini (akan terhapus di DB saat sync)?",
                              [
                                { text: "Cancel", style: "cancel" },
                                {
                                  text: "OK",
                                  onPress: () => handleDeleteCustomer(customer),
                                },
                              ],
                              { cancelable: false },
                            );
                          }}
                        >
                          <Trash2 color={"red"} size={20} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => handleEditCustomer(customer)}
                        >
                          <Pencil color={"#2A4B8D"} size={20} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <Text style={styles.emptyText}>Tidak ada pelanggan.</Text>
              )}

              <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  modalContent: {
    width: "90%",
    maxHeight: "85%",
    backgroundColor: "white",
    borderRadius: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#2A4B8D",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "bold",
    fontFamily: "gilroyBold",
  },
  closeButton: {
    padding: 4,
  },
  closeButtonText: {
    color: "white",
    fontFamily: "gilroyRegular",
  },
  rejectButtonText: {
    color: "#FCA5A5",
    fontFamily: "gilroyRegular",
  },
  tabBar: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  tabBarItem: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  activeTabItem: {
    borderBottomWidth: 2,
    borderBottomColor: "#2A4B8D",
  },
  tabText: {
    color: "#6B7280",
    fontFamily: "gilroyRegular",
  },
  activeTabText: {
    color: "#2A4B8D",
    fontWeight: "bold",
    fontFamily: "gilroyBold",
  },
  searchContainer: {
    padding: 12,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: "gilroyRegular",
  },
  scrollView: {
    maxHeight: 420,
  },
  formContainer: {
    padding: 16,
  },
  inputLabel: {
    marginBottom: 6,
    color: "#374151",
    fontFamily: "gilroyRegular",
  },
  textInput: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    fontFamily: "gilroyRegular",
  },
  buttonContainer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 8,
  },
  cancelButton: {
    backgroundColor: "#E5E7EB",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    margin: 12,
  },
  cancelButtonText: {
    color: "#374151",
    fontFamily: "gilroyRegular",
  },
  rejectButton: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  submitButton: {
    backgroundColor: "#2A4B8D",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  submitButtonText: {
    color: "white",
    fontFamily: "gilroyBold",
  },
  customerListContainer: {
    flexGrow: 1,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#F3F4F6",
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  headerText: {
    flex: 1,
    fontWeight: "bold",
    textAlign: "center",
    fontFamily: "gilroyBold",
    fontSize: 12,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  evenRow: {
    backgroundColor: "#FFFFFF",
  },
  oddRow: {
    backgroundColor: "#F9FAFB",
  },
  cellText: {
    flex: 1,
    textAlign: "center",
    fontFamily: "gilroyRegular",
    fontSize: 12,
  },
  actionButtons: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  actionButton: {
    padding: 4,
  },
  emptyText: {
    textAlign: "center",
    color: "#6B7280",
    paddingVertical: 24,
    fontFamily: "gilroyRegular",
  },
});

export default CustomerFormModal;

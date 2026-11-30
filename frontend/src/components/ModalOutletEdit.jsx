import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Clock,
  CreditCard,
  Database,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LoaderCircle,
  MapPinned,
  MapPin,
  Package,
  RefreshCw,
  Rocket,
  Server,
  Settings2,
  Shield,
  Store,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { getAdConfig, saveAdConfig } from "@/api/adminApi";
import { getSoapConfigByOutlet, saveSoapConfigByOutlet } from "@/api/soapApi";
import {
  clearOutletInventory,
  getExternalProductConfigByOutlet,
  syncExternalProductByOutlet,
} from "@/api/externalProductReferenceApi";

const EMPTY_SOAP = {
  endpoint: "",
  usernameNTLM: "",
  passwordNTLM: "",
  timeoutMs: 30000,
  defaults: {
    locationCode: "",
    noSeries: "",
    sellToCustNo: "",
    sellToCustName: "",
    cashRcptBatchName: "",
    cashRcptBalAccountNo: "",
  },
};

const EMPTY_AD = {
  AD_HOST: "",
  AD_PORT: 389,
  AD_DOMAIN: "",
  AD_BASE_DN: "",
};

const EMPTY_EXTERNAL_PRODUCT = {
  url: "",
  x_api_key: "",
  hasApiKey: false,
  lastSyncedAt: null,
  lastSyncSummary: null,
};

const EMPTY_MIDTRANS = {
  clientKey: "",
  serverKey: "",
  isProduction: false,
};

const TABS = [
  { id: "umum", label: "Umum" },
  { id: "tim", label: "Tim & Brand" },
  { id: "integrasi", label: "Integrasi" },
];

/** Pertahankan organization=…; buang hanya paging/searchKey dari URL tersimpan. */
const sanitizeSourceUrlKeepOrg = (rawUrl) => {
  const value = (rawUrl || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    ["searchKey", "skip", "limit", "page"].forEach((key) => {
      parsed.searchParams.delete(key);
    });
    return parsed.toString();
  } catch {
    return value;
  }
};

export default function ModalOutletEdit({
  outlet,
  setOutlet,
  onSave,
  onDelete,
  userList,
  brandList,
  spgList,
  selectedFavoritedSkus,
  onOpenPickKasir,
  onOpenBrandPick,
  onOpenSpgPick,
  onOpenFavoritedPick,
  onRemoveKasir,
  onRemoveSpg,
  onRemoveFavoritedSku,
  isSaving,
}) {
  const [activeTab, setActiveTab] = useState("umum");
  const [soapForm, setSoapForm] = useState(EMPTY_SOAP);
  const [midtransForm, setMidtransForm] = useState(EMPTY_MIDTRANS);
  const [adForm, setAdForm] = useState(EMPTY_AD);
  const [hasExistingSoapPassword, setHasExistingSoapPassword] = useState(false);
  const [isLoadingSoap, setIsLoadingSoap] = useState(false);
  const [externalProductForm, setExternalProductForm] = useState(
    EMPTY_EXTERNAL_PRODUCT,
  );
  const [isSeedingCatalog, setIsSeedingCatalog] = useState(false);
  const [isClearingInventory, setIsClearingInventory] = useState(false);

  useEffect(() => {
    setActiveTab("umum");
    setMidtransForm({
      clientKey: "",
      serverKey: "",
      isProduction: Boolean(outlet?.midtransIsProduction),
    });
  }, [outlet?._id, outlet?.midtransIsProduction]);

  useEffect(() => {
    if (!outlet?._id) return;

    let isCurrentOutlet = true;
    setIsLoadingSoap(true);
    setHasExistingSoapPassword(false);
    setSoapForm({
      ...EMPTY_SOAP,
      defaults: {
        ...EMPTY_SOAP.defaults,
        locationCode: outlet.kodeOutlet || "",
        noSeries: outlet.defaultNoSeries || "",
        sellToCustNo: outlet.defaultSellToCustNo || "",
        sellToCustName: outlet.defaultSellToCustName || "",
        cashRcptBatchName: "",
        cashRcptBalAccountNo: "",
      },
    });

    getSoapConfigByOutlet(outlet._id)
      .then((res) => {
        if (!isCurrentOutlet) return;
        const data = res?.data;
        if (!data) return;
        setSoapForm({
          endpoint: data.endpoint || "",
          usernameNTLM: data.usernameNTLM || "",
          passwordNTLM: "",
          timeoutMs: data.timeoutMs || 30000,
          defaults: {
            locationCode: data.defaults?.locationCode || outlet.kodeOutlet || "",
            noSeries:
              data.defaults?.noSeries || outlet.defaultNoSeries || "",
            sellToCustNo:
              data.defaults?.sellToCustNo ||
              outlet.defaultSellToCustNo ||
              "",
            sellToCustName:
              data.defaults?.sellToCustName ||
              outlet.defaultSellToCustName ||
              "",
            cashRcptBatchName: data.defaults?.cashRcptBatchName || "",
            cashRcptBalAccountNo: data.defaults?.cashRcptBalAccountNo || "",
          },
        });
        setHasExistingSoapPassword(Boolean(data.hasPassword));
      })
      .catch(() => {
        if (!isCurrentOutlet) return;
        setSoapForm({
          ...EMPTY_SOAP,
          defaults: {
            locationCode: outlet.kodeOutlet || "",
            noSeries: outlet.defaultNoSeries || "",
            sellToCustNo: outlet.defaultSellToCustNo || "",
            sellToCustName: outlet.defaultSellToCustName || "",
            cashRcptBatchName: "",
            cashRcptBalAccountNo: "",
          },
        });
        setHasExistingSoapPassword(false);
      })
      .finally(() => {
        if (isCurrentOutlet) setIsLoadingSoap(false);
      });

    return () => {
      isCurrentOutlet = false;
    };
  }, [
    outlet?._id,
    outlet?.kodeOutlet,
    outlet?.defaultNoSeries,
    outlet?.defaultSellToCustNo,
    outlet?.defaultSellToCustName,
  ]);

  useEffect(() => {
    getAdConfig()
      .then((res) => {
        if (res?.config) setAdForm({ ...EMPTY_AD, ...res.config });
      })
      .catch(() => setAdForm(EMPTY_AD));
  }, [outlet?._id]);

  useEffect(() => {
    if (!outlet?._id) {
      setExternalProductForm(EMPTY_EXTERNAL_PRODUCT);
      return;
    }

    getExternalProductConfigByOutlet(outlet._id)
      .then((res) => {
        const data = res?.data;
        if (!data) {
          setExternalProductForm({
            ...EMPTY_EXTERNAL_PRODUCT,
          });
          return;
        }
        setExternalProductForm({
          url: sanitizeSourceUrlKeepOrg(data.url || ""),
          x_api_key: "",
          hasApiKey: Boolean(data.hasApiKey),
          lastSyncedAt: data.lastSyncedAt || null,
          lastSyncSummary: data.lastSyncSummary || null,
        });
      })
      .catch(() => {
        setExternalProductForm({
          ...EMPTY_EXTERNAL_PRODUCT,
        });
      });
  }, [outlet?._id, outlet?.kodeOutlet]);

  if (!outlet) return null;

  const hasSeededCatalog = Boolean(externalProductForm.lastSyncedAt);

  const handleSeedOrRenewCatalog = async () => {
    if (!outlet._id) {
      toast.error("Simpan outlet dulu sebelum inisialisasi katalog");
      return;
    }
    const cleanUrl = sanitizeSourceUrlKeepOrg(externalProductForm.url);
    if (!cleanUrl) {
      toast.error("URL sumber wajib diisi (sertakan organization=…)");
      return;
    }
    setIsSeedingCatalog(true);
    try {
      const res = await syncExternalProductByOutlet(outlet._id, {
        url: cleanUrl,
        searchKey: "",
        ...(externalProductForm.x_api_key
          ? { x_api_key: externalProductForm.x_api_key }
          : {}),
      });

      const summary = res?.data;
      setExternalProductForm((prev) => ({
        ...prev,
        url: cleanUrl,
        x_api_key: "",
        hasApiKey: prev.hasApiKey || Boolean(prev.x_api_key),
        lastSyncedAt: summary?.syncedAt || new Date().toISOString(),
        lastSyncSummary: {
          created: summary?.created || 0,
          updated: summary?.updated || 0,
          skipped: summary?.skipped || 0,
        },
      }));

      toast.success(
        `Katalog · fetch: ${summary?.totalFetched ?? 0}, baru: ${summary?.created || 0}, update: ${summary?.updated || 0}`,
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err.message ||
          "Gagal inisialisasi/perbarui katalog",
      );
    } finally {
      setIsSeedingCatalog(false);
    }
  };

  const handleClearOutletInventory = async () => {
    if (!outlet._id) return;
    if (
      !window.confirm(
        "Kosongkan SEMUA InventoryRefrensi outlet ini?\nConfig sumber URL tidak dihapus. Aksi ini tidak bisa di-undo.",
      )
    ) {
      return;
    }

    setIsClearingInventory(true);
    try {
      const res = await clearOutletInventory(outlet._id);
      setExternalProductForm((prev) => ({
        ...prev,
        lastSyncedAt: null,
        lastSyncSummary: null,
      }));
      toast.success(
        res?.message ||
          `Inventory dikosongkan (${res?.data?.deletedCount ?? 0} item)`,
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err.message ||
          "Gagal mengosongkan inventory outlet",
      );
    } finally {
      setIsClearingInventory(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (isLoadingSoap) {
        toast.error("Tunggu konfigurasi outlet selesai dimuat.");
        return;
      }

      const soapEndpoint = soapForm.endpoint.trim();
      const soapUsername = soapForm.usernameNTLM.trim();
      const navLocationCode = soapForm.defaults.locationCode.trim();
      if (outlet.mode === "stateless") {
        if (!soapEndpoint || !soapUsername || !navLocationCode) {
          setActiveTab("integrasi");
          toast.error(
            "Mode stateless memerlukan endpoint, username, dan NAV Location Code.",
          );
          return;
        }
        if (
          !soapForm.defaults.cashRcptBatchName.trim() ||
          !soapForm.defaults.cashRcptBalAccountNo.trim()
        ) {
          setActiveTab("integrasi");
          toast.error(
            "Mode stateless memerlukan Cash Receipt Batch Name dan Balancing Account No.",
          );
          return;
        }
        if (!hasExistingSoapPassword && !soapForm.passwordNTLM) {
          setActiveTab("integrasi");
          toast.error("Password NTLM wajib diisi untuk konfigurasi baru.");
          return;
        }
        try {
          const parsedEndpoint = new URL(soapEndpoint);
          if (!["http:", "https:"].includes(parsedEndpoint.protocol)) {
            throw new Error("invalid protocol");
          }
        } catch {
          setActiveTab("integrasi");
          toast.error("Endpoint SOAP harus berupa URL HTTP/HTTPS yang valid.");
          return;
        }
      }

      const clientTrim = midtransForm.clientKey.trim();
      const serverTrim = midtransForm.serverKey.trim();
      // Frontend guard — BE juga enforce; ini biar toast jelas sebelum request
      if (Boolean(clientTrim) !== Boolean(serverTrim)) {
        toast.error(
          "Isi Client Key dan Server Key bersamaan, atau kosongkan keduanya (tidak mengubah key tersimpan).",
        );
        return;
      }
      if (clientTrim && serverTrim) {
        const clientSb = clientTrim.startsWith("SB-");
        const serverSb = serverTrim.startsWith("SB-");
        if (clientSb !== serverSb) {
          toast.error(
            "Client Key dan Server Key beda environment (SB- sandbox vs production).",
          );
          return;
        }
        const keyIsProduction = !serverSb;
        if (midtransForm.isProduction && !keyIsProduction) {
          toast.error(
            "Mode Production dicentang tetapi key berawalan SB- (sandbox).",
          );
          return;
        }
        if (!midtransForm.isProduction && keyIsProduction) {
          toast.error(
            "Mode Production tidak dicentang tetapi key production. Centang Production atau pakai key SB-.",
          );
          return;
        }
      }

      const outletPayload = {
        ...outlet,
        defaultNoSeries: soapForm.defaults.noSeries || "",
        defaultSellToCustNo: soapForm.defaults.sellToCustNo || "",
        defaultSellToCustName: soapForm.defaults.sellToCustName || "",
        midtransIsProduction: Boolean(midtransForm.isProduction),
      };
      // Jangan kirim mask/plaintext lama dari list — kosong = jangan overwrite
      delete outletPayload.midtransClientKey;
      delete outletPayload.midtransServerKey;
      delete outletPayload.hasMidtransClientKey;
      delete outletPayload.hasMidtransServerKey;
      delete outletPayload.midtransIsSandbox;
      if (clientTrim) outletPayload.midtransClientKey = clientTrim;
      if (serverTrim) outletPayload.midtransServerKey = serverTrim;
      const saveRes = await onSave(outletPayload);

      if (outlet._id && soapEndpoint && soapUsername) {
        await saveSoapConfigByOutlet(outlet._id, {
          endpoint: soapEndpoint,
          usernameNTLM: soapUsername,
          timeoutMs: Number(soapForm.timeoutMs) || 30000,
          defaults: {
            locationCode: navLocationCode,
            noSeries: soapForm.defaults.noSeries || "",
            sellToCustNo: soapForm.defaults.sellToCustNo || "",
            sellToCustName: soapForm.defaults.sellToCustName || "",
            cashRcptBatchName: soapForm.defaults.cashRcptBatchName.trim(),
            cashRcptBalAccountNo: soapForm.defaults.cashRcptBalAccountNo.trim(),
          },
          ...(soapForm.passwordNTLM
            ? { passwordNTLM: soapForm.passwordNTLM }
            : {}),
        });
      }

      if (adForm.AD_HOST && adForm.AD_DOMAIN && adForm.AD_BASE_DN) {
        await saveAdConfig({
          ...adForm,
          AD_PORT: Number(adForm.AD_PORT) || 389,
        });
      }

      toast.success(
        saveRes?.message || "Berhasil menyimpan konfigurasi outlet",
      );
      document.getElementById("modalOutletEdit")?.close();
    } catch (err) {
      toast.error(
        err?.response?.data?.message || err.message || "Gagal menyimpan",
      );
    }
  };

  return (
    <dialog id="modalOutletEdit" className="modal modal-bottom sm:modal-middle">
      <Toaster />
      <div className="modal-box flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-slate-50 p-0 shadow-2xl sm:w-11/12 sm:!max-w-4xl sm:rounded-3xl">
        <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-700 px-6 py-5 text-white">
          <div className="absolute -right-12 -top-16 h-40 w-40 rounded-full bg-cyan-400/15 blur-2xl" />
          <div className="relative flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/10 shadow-inner">
              <Settings2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
            <h3 className="text-lg font-bold tracking-tight">
              Konfigurasi Outlet
            </h3>
            <p className="mt-0.5 truncate text-sm text-blue-100">
              <span className="font-mono font-semibold">{outlet.kodeOutlet}</span>
              <span className="px-2 text-blue-300">•</span>
              {outlet.namaOutlet}
            </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-circle border-0 bg-white/10 text-white hover:bg-white/20"
            onClick={() => document.getElementById("modalOutletEdit")?.close()}
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
          </div>
        </div>

        <div
          role="tablist"
          className="mx-5 mt-5 grid shrink-0 grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition-all ${
                activeTab === tab.id
                  ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            {activeTab === "umum" && (
              <>
                <Field label="Kode Outlet Aplikasi" icon={Store}>
                  <div
                    role="alert"
                    className="alert alert-warning flex items-start gap-2.5 py-2.5 px-3 mb-2 rounded-lg"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span className="text-xs text-gray-700 leading-relaxed">
                      Kode outlet aplikasi tidak harus sama dengan NAV Location
                      Code. Mapping NAV diatur terpisah pada tab Integrasi.
                    </span>
                  </div>
                  <input
                    type="text"
                    className="input input-bordered w-full bg-gray-50 font-mono tracking-wide"
                    placeholder="Contoh: OUTLET-01"
                    value={outlet.kodeOutlet || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({ ...p, kodeOutlet: e.target.value }))
                    }
                    required
                  />
                </Field>
                <Field label="Nama Outlet" icon={Store}>
                  <input
                    type="text"
                    className="input input-bordered w-full"
                    value={outlet.namaOutlet || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({ ...p, namaOutlet: e.target.value }))
                    }
                  />
                </Field>
                <Field label="Deskripsi" icon={FileText}>
                  <input
                    type="text"
                    className="input input-bordered w-full"
                    value={outlet.description || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({ ...p, description: e.target.value }))
                    }
                  />
                </Field>
                <Field label="Nama Perusahaan" icon={Building2}>
                  <input
                    type="text"
                    className="input input-bordered w-full"
                    value={outlet.namaPerusahaan || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({
                        ...p,
                        namaPerusahaan: e.target.value,
                      }))
                    }
                  />
                </Field>
                <Field label="Alamat" icon={MapPin}>
                  <input
                    type="text"
                    className="input input-bordered w-full"
                    value={outlet.alamat || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({ ...p, alamat: e.target.value }))
                    }
                  />
                </Field>
                <Field label="NPWP" icon={CreditCard}>
                  <input
                    type="text"
                    className="input input-bordered w-full"
                    value={outlet.npwp || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({ ...p, npwp: e.target.value }))
                    }
                  />
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Periode Settlement" icon={Clock}>
                    <input
                      type="number"
                      min="1"
                      className="input input-bordered w-full"
                      value={outlet.periodeSettlement ?? 1}
                      onChange={(e) =>
                        setOutlet((p) => ({
                          ...p,
                          periodeSettlement: parseInt(e.target.value, 10) || 1,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Jam Settlement" icon={Clock}>
                    <input
                      type="time"
                      className="input input-bordered w-full"
                      value={outlet.jamSettlement || "00:00"}
                      onChange={(e) =>
                        setOutlet((p) => ({
                          ...p,
                          jamSettlement: e.target.value,
                        }))
                      }
                    />
                  </Field>
                </div>
                <Field label="Logo Outlet" icon={ImageIcon}>
                  <input
                    type="file"
                    accept="image/*"
                    className="file-input file-input-bordered w-full"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () =>
                        setOutlet((p) => ({ ...p, logo: reader.result }));
                      reader.readAsDataURL(file);
                    }}
                  />
                  {outlet.logo && (
                    <img
                      src={outlet.logo}
                      alt="Logo"
                      className="mt-2 w-24 h-24 object-contain border rounded-lg"
                    />
                  )}
                </Field>
              </>
            )}

            {activeTab === "tim" && (
              <>
                <PickerBlock
                  label="Brand Terhubung"
                  icon={Tag}
                  emptyText="Belum ada brand"
                  onOpen={onOpenBrandPick}
                  items={(brandList?.data?.data || [])
                    .filter((b) => outlet.brandIds?.includes(b._id))
                    .map((b) => ({ id: b._id, label: b.name }))}
                />
                <PickerBlock
                  label="Kasir List"
                  icon={Users}
                  emptyText="Pilih kasir"
                  onOpen={onOpenPickKasir}
                  items={(userList?.data || [])
                    .filter((u) => outlet.kasirList?.includes(u._id))
                    .map((u) => ({
                      id: u._id,
                      label: u.username,
                      onRemove: () => onRemoveKasir(u._id),
                    }))}
                />
                <PickerBlock
                  label="SPG List"
                  icon={Users}
                  emptyText="Pilih SPG"
                  onOpen={onOpenSpgPick}
                  items={(spgList?.data || [])
                    .filter((s) =>
                      outlet.spgList?.some(
                        (id) => String(id) === String(s._id),
                      ),
                    )
                    .map((s) => ({
                      id: s._id,
                      label: s.name,
                      onRemove: () => onRemoveSpg(s._id),
                    }))}
                />
                <PickerBlock
                  label="SKU Tampil Gambar"
                  icon={ImageIcon}
                  emptyText="Pilih SKU favorites"
                  onOpen={onOpenFavoritedPick}
                  items={selectedFavoritedSkus.map((sku) => ({
                    id: sku,
                    label: sku,
                    onRemove: () => onRemoveFavoritedSku(sku),
                  }))}
                />
              </>
            )}

            {activeTab === "integrasi" && (
              <>
                <section className="rounded-xl border border-amber-100 bg-amber-50/40 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-amber-950 flex items-center gap-2">
                        <Package className="w-4 h-4" />
                        Referensi Produk Awal
                      </h4>
                      <p className="text-xs text-amber-900/80 mt-1">
                        Contoh:{" "}
                        <code className="bg-white/80 px-1 rounded text-[10px]">
                          …/product/list?organization=ril
                        </code>
                        . Pastikan org + x-api-key cocok (org salah = 0 produk).
                      </p>
                    </div>
                    {hasSeededCatalog && (
                      <span className="badge badge-success badge-outline shrink-0">
                        Sudah sync
                      </span>
                    )}
                  </div>

                  <input
                    type="url"
                    placeholder="https://…/products?organization=ril"
                    className="input input-bordered w-full bg-white font-mono text-sm"
                    value={externalProductForm.url}
                    onChange={(e) =>
                      setExternalProductForm((p) => ({
                        ...p,
                        url: e.target.value,
                      }))
                    }
                  />
                  <input
                    type="password"
                    placeholder={
                      externalProductForm.hasApiKey
                        ? "x-api-key (kosongkan jika tidak ubah)"
                        : "x-api-key (opsional)"
                    }
                    className="input input-bordered w-full bg-white"
                    value={externalProductForm.x_api_key}
                    onChange={(e) =>
                      setExternalProductForm((p) => ({
                        ...p,
                        x_api_key: e.target.value,
                      }))
                    }
                  />

                  {hasSeededCatalog && (
                    <div className="rounded-lg bg-white/80 border border-amber-100 px-3 py-2 text-xs text-gray-700">
                      Terakhir:{" "}
                      {new Date(
                        externalProductForm.lastSyncedAt,
                      ).toLocaleString("id-ID")}
                      {externalProductForm.lastSyncSummary
                        ? ` · baru ${externalProductForm.lastSyncSummary.created || 0} / update ${externalProductForm.lastSyncSummary.updated || 0}`
                        : ""}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-warning flex-1"
                      disabled={isSeedingCatalog || isClearingInventory}
                      onClick={handleSeedOrRenewCatalog}
                    >
                      {isSeedingCatalog ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          Sync…
                        </>
                      ) : (
                        <>
                          <Rocket className="w-4 h-4" />
                          Sync katalog
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-error"
                      disabled={isClearingInventory || isSeedingCatalog}
                      onClick={handleClearOutletInventory}
                    >
                      {isClearingInventory ? (
                        <LoaderCircle className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                      Kosongkan produk
                    </button>
                  </div>
                </section>

                <section className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 space-y-3">
                  <h4 className="font-semibold text-blue-900 flex items-center gap-2">
                    <Server className="w-4 h-4" />
                    Mode Operasi Mobile
                  </h4>
                  <select
                    className="select select-bordered w-full bg-white"
                    value={outlet.mode || ""}
                    onChange={(e) =>
                      setOutlet((p) => ({
                        ...p,
                        mode: e.target.value || undefined,
                      }))
                    }
                  >
                    <option value="">— Belum diatur —</option>
                    <option value="offline">Offline</option>
                    <option value="stateless">Stateless (NAV real-time)</option>
                  </select>
                </section>

                {outlet.mode === "stateless" && (
                  <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-100 bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-4 text-white">
                      <div>
                        <h4 className="flex items-center gap-2 font-semibold">
                          <Database className="h-4 w-4" />
                          SOAP NAV · Transaksi & Stok
                        </h4>
                        <p className="mt-1 text-xs text-violet-100">
                          Konfigurasi khusus outlet ini, bukan katalog produk.
                        </p>
                      </div>
                      <div className="rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-right backdrop-blur-sm">
                        <div className="font-mono text-xs font-bold">
                          {outlet.kodeOutlet || "Tanpa kode"}
                        </div>
                        <div className="max-w-52 truncate text-xs text-violet-100">
                          {outlet.namaOutlet}
                        </div>
                      </div>
                    </div>

                    {isLoadingSoap ? (
                      <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-violet-700">
                        <LoaderCircle className="h-5 w-5 animate-spin" />
                        Memuat konfigurasi outlet ini...
                      </div>
                    ) : (
                      <div className="space-y-5 p-5">
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="md:col-span-2">
                            <Field label="Endpoint WSNav" icon={Link2}>
                              <input type="url" placeholder="http://server:port/.../Codeunit/WSNav" className="input input-bordered w-full bg-white font-mono text-sm" value={soapForm.endpoint} onChange={(e) => setSoapForm((p) => ({ ...p, endpoint: e.target.value }))} />
                            </Field>
                          </div>
                          <Field label="Username NTLM" icon={KeyRound}>
                            <input type="text" autoComplete="username" placeholder="DOMAIN\\username" className="input input-bordered w-full bg-white font-mono" value={soapForm.usernameNTLM} onChange={(e) => setSoapForm((p) => ({ ...p, usernameNTLM: e.target.value }))} />
                          </Field>
                          <Field label={hasExistingSoapPassword ? "Password NTLM · tersimpan" : "Password NTLM · wajib"} icon={KeyRound}>
                            <input type="password" autoComplete="new-password" placeholder={hasExistingSoapPassword ? "Kosongkan jika tidak diubah" : "Masukkan password"} className="input input-bordered w-full bg-white" value={soapForm.passwordNTLM} onChange={(e) => setSoapForm((p) => ({ ...p, passwordNTLM: e.target.value }))} />
                          </Field>
                        </div>

                        <div className="rounded-xl border-2 border-amber-200 bg-amber-50 p-4">
                          <Field label="NAV Location Code" icon={MapPinned}>
                            <input type="text" required placeholder="Contoh: R_GLD" className="input input-bordered w-full bg-white font-mono font-semibold uppercase" value={soapForm.defaults.locationCode} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, locationCode: e.target.value } }))} />
                          </Field>
                          <p className="mt-2 flex gap-2 text-xs leading-relaxed text-amber-800">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            Isi sesuai kode lokasi di NAV. Nilai ini boleh berbeda dari kode outlet aplikasi dan menentukan stok serta transaksi outlet ini.
                          </p>
                        </div>

                        <div>
                          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Default transaksi NAV</p>
                          <div className="grid gap-3 md:grid-cols-2">
                            <Field label="No Series">
                              <input type="text" placeholder="Contoh: SO-MG2" className="input input-bordered w-full bg-white" value={soapForm.defaults.noSeries} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, noSeries: e.target.value } }))} />
                            </Field>
                            <Field label="Sell-to Customer No.">
                              <input type="text" placeholder="Nomor customer di NAV" className="input input-bordered w-full bg-white" value={soapForm.defaults.sellToCustNo} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, sellToCustNo: e.target.value } }))} />
                            </Field>
                            <div className="md:col-span-2">
                              <Field label="Default Customer Name">
                                <input type="text" placeholder="Sell-to Contact" className="input input-bordered w-full bg-white" value={soapForm.defaults.sellToCustName} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, sellToCustName: e.target.value } }))} />
                              </Field>
                            </div>
                          </div>
                        </div>

                        <div>
                          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Cash Receipt NAV (CreateCashRcptJournal)</p>
                          <div className="grid gap-3 md:grid-cols-2">
                            <Field label="Journal Batch Name · wajib">
                              <input type="text" required placeholder="Nama batch jurnal di NAV" className="input input-bordered w-full bg-white font-mono" value={soapForm.defaults.cashRcptBatchName} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, cashRcptBatchName: e.target.value } }))} />
                            </Field>
                            <Field label="Balancing Account No. · wajib">
                              <input type="text" required placeholder="No. akun lawan di NAV" className="input input-bordered w-full bg-white font-mono" value={soapForm.defaults.cashRcptBalAccountNo} onChange={(e) => setSoapForm((p) => ({ ...p, defaults: { ...p.defaults, cashRcptBalAccountNo: e.target.value } }))} />
                            </Field>
                          </div>
                          <p className="mt-2 flex gap-2 text-xs leading-relaxed text-slate-500">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            Harus sama persis dengan batch jurnal dan akun di NAV outlet ini. Tidak ada nilai bawaan; jika kosong, pembayaran ditolak sebelum Sales Invoice diposting.
                          </p>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3">
                  <h4 className="font-semibold text-indigo-900 flex items-center gap-2">
                    <CreditCard className="w-4 h-4" />
                    Midtrans (per outlet)
                  </h4>
                  <p className="text-xs text-indigo-800/80">
                    Client/Server Key khusus outlet ini. Input kosong = tidak
                    mengubah key tersimpan.
                  </p>
                  {(outlet.hasMidtransClientKey ||
                    outlet.hasMidtransServerKey ||
                    outlet.midtransClientKey ||
                    outlet.midtransServerKey) && (
                    <p className="text-xs font-mono text-indigo-900 bg-white/70 rounded-lg px-3 py-2 border border-indigo-100">
                      client: {outlet.midtransClientKey || "(tersimpan)"}
                      <br />
                      server: {outlet.midtransServerKey || "(tersimpan)"}
                      <br />
                      env:{" "}
                      {outlet.midtransIsSandbox
                        ? "sandbox (SB-)"
                        : outlet.midtransIsProduction
                          ? "production"
                          : "sandbox / belum terdeteksi"}
                    </p>
                  )}
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      outlet.hasMidtransClientKey || outlet.midtransClientKey
                        ? "Client key baru (kosongkan jika tidak ubah)"
                        : "Midtrans Client Key"
                    }
                    className="input input-bordered w-full bg-white"
                    value={midtransForm.clientKey}
                    onChange={(e) =>
                      setMidtransForm((p) => ({
                        ...p,
                        clientKey: e.target.value,
                      }))
                    }
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      outlet.hasMidtransServerKey || outlet.midtransServerKey
                        ? "Server key baru (kosongkan jika tidak ubah)"
                        : "Midtrans Server Key"
                    }
                    className="input input-bordered w-full bg-white"
                    value={midtransForm.serverKey}
                    onChange={(e) =>
                      setMidtransForm((p) => ({
                        ...p,
                        serverKey: e.target.value,
                      }))
                    }
                  />
                  <label className="flex items-center gap-2 text-sm text-indigo-950 cursor-pointer">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-sm checkbox-primary"
                      checked={Boolean(midtransForm.isProduction)}
                      onChange={(e) =>
                        setMidtransForm((p) => ({
                          ...p,
                          isProduction: e.target.checked,
                        }))
                      }
                    />
                    Mode production (key tanpa awalan SB-)
                  </label>
                  <p className="text-[11px] text-indigo-800/70">
                    Checkbox harus cocok dengan key. Snap runtime mengikuti prefix
                    key (SB- = sandbox), bukan checkbox saja.
                  </p>
                </section>

                <section className="rounded-xl border border-green-100 bg-green-50/40 p-4 space-y-3">
                  <h4 className="font-semibold text-green-900 flex items-center gap-2">
                    <Shield className="w-4 h-4" />
                    Active Directory (global)
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="AD Host"
                      className="input input-bordered bg-white"
                      value={adForm.AD_HOST}
                      onChange={(e) =>
                        setAdForm((p) => ({ ...p, AD_HOST: e.target.value }))
                      }
                    />
                    <input
                      type="number"
                      placeholder="AD Port"
                      className="input input-bordered bg-white"
                      value={adForm.AD_PORT}
                      onChange={(e) =>
                        setAdForm((p) => ({
                          ...p,
                          AD_PORT: Number(e.target.value) || 389,
                        }))
                      }
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="AD Domain"
                    className="input input-bordered w-full bg-white"
                    value={adForm.AD_DOMAIN}
                    onChange={(e) =>
                      setAdForm((p) => ({ ...p, AD_DOMAIN: e.target.value }))
                    }
                  />
                  <input
                    type="text"
                    placeholder="AD Base DN"
                    className="input input-bordered w-full bg-white"
                    value={adForm.AD_BASE_DN}
                    onChange={(e) =>
                      setAdForm((p) => ({ ...p, AD_BASE_DN: e.target.value }))
                    }
                  />
                </section>
              </>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-4 shadow-[0_-8px_24px_rgba(15,23,42,0.04)] sm:px-6">
            <button
              type="button"
              className="btn btn-ghost order-2 min-w-28 flex-1 sm:order-1"
              onClick={() =>
                document.getElementById("modalOutletEdit")?.close()
              }
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-error btn-outline order-3 sm:order-2"
              onClick={onDelete}
            >
              Hapus
            </button>
            <button
              type="submit"
              className="btn btn-primary order-1 w-full border-0 bg-blue-600 shadow-md shadow-blue-200 hover:bg-blue-700 sm:order-3 sm:w-auto sm:flex-1"
              disabled={isSaving || isLoadingSoap}
            >
              {isSaving
                ? "Menyimpan..."
                : isLoadingSoap
                  ? "Memuat konfigurasi..."
                  : "Simpan Semua"}
            </button>
          </div>
        </form>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit">close</button>
      </form>
    </dialog>
  );
}

function Field({ label, icon: Icon, children }) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1">
        {Icon && <Icon className="w-4 h-4 text-blue-950" />}
        {label}
      </label>
      {children}
    </div>
  );
}

function PickerBlock({ label, icon: Icon, emptyText, onOpen, items }) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1">
        {Icon && <Icon className="w-4 h-4 text-blue-950" />}
        {label}
      </label>
      <div
        onClick={onOpen}
        className="border rounded-xl bg-gray-50 px-4 py-3 cursor-pointer hover:border-blue-400"
      >
        {!items?.length ? (
          <span className="text-gray-400 text-sm">{emptyText}</span>
        ) : (
          <div className="flex flex-wrap gap-2">
            {items.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center bg-blue-100 text-blue-800 rounded-lg px-2 py-1 text-sm"
              >
                {item.label}
                {item.onRemove && (
                  <button
                    type="button"
                    className="ml-1 hover:text-red-500"
                    onClick={(e) => {
                      e.stopPropagation();
                      item.onRemove();
                    }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
            <span className="text-blue-600 text-sm font-medium">+ Add</span>
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Clock,
  CreditCard,
  FileText,
  Image as ImageIcon,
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
import toast from "react-hot-toast";
import { getAdConfig, saveAdConfig } from "@/api/adminApi";
import { getSoapConfigByOutlet, saveSoapConfigByOutlet } from "@/api/soapApi";
import {
  deleteExternalProductConfigByOutlet,
  getExternalProductConfigByOutlet,
  syncExternalProductByOutlet,
} from "@/api/externalProductReferenceApi";

const EMPTY_SOAP = {
  endpoint: "",
  usernameNTLM: "",
  passwordNTLM: "",
  timeoutMs: 30000,
  defaults: { noSeries: "", sellToCustNo: "", sellToCustName: "" },
};

const EMPTY_AD = {
  AD_HOST: "",
  AD_PORT: 389,
  AD_DOMAIN: "",
  AD_BASE_DN: "",
};

const EMPTY_EXTERNAL_PRODUCT = {
  url: "",
  searchKey: "",
  pageLimit: 1000,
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
  const [externalProductForm, setExternalProductForm] = useState(
    EMPTY_EXTERNAL_PRODUCT,
  );
  const [isSeedingCatalog, setIsSeedingCatalog] = useState(false);
  const [isDeletingExternalProduct, setIsDeletingExternalProduct] =
    useState(false);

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

    getSoapConfigByOutlet(outlet._id)
      .then((res) => {
        const data = res?.data;
        if (!data) return;
        setSoapForm({
          endpoint: data.endpoint || "",
          usernameNTLM: data.usernameNTLM || "",
          passwordNTLM: "",
          timeoutMs: data.timeoutMs || 30000,
          defaults: {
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
          },
        });
        setHasExistingSoapPassword(Boolean(data.hasPassword));
      })
      .catch(() => {
        setSoapForm({
          ...EMPTY_SOAP,
          defaults: {
            noSeries: outlet.defaultNoSeries || "",
            sellToCustNo: outlet.defaultSellToCustNo || "",
            sellToCustName: outlet.defaultSellToCustName || "",
          },
        });
        setHasExistingSoapPassword(false);
      });
  }, [outlet?._id]);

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
          url: (() => {
            const raw = data.url || "";
            try {
              const parsed = new URL(raw);
              parsed.search = "";
              return parsed.toString();
            } catch {
              return raw.split("?")[0];
            }
          })(),
          searchKey: data.searchKey || "",
          pageLimit: data.pageLimit || 1000,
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

  const stripUrlQuery = (rawUrl) => {
    const value = (rawUrl || "").trim();
    if (!value) return "";
    try {
      const parsed = new URL(value);
      parsed.search = "";
      return parsed.toString();
    } catch {
      return value.split("?")[0];
    }
  };

  const hasSeededCatalog = Boolean(externalProductForm.lastSyncedAt);

  const handleSeedOrRenewCatalog = async () => {
    if (!outlet._id) {
      toast.error("Simpan outlet dulu sebelum inisialisasi katalog");
      return;
    }
    const cleanUrl = stripUrlQuery(externalProductForm.url);
    if (!cleanUrl) {
      toast.error("URL sumber referensi produk wajib diisi");
      return;
    }

    setIsSeedingCatalog(true);
    try {
      const res = await syncExternalProductByOutlet(outlet._id, {
        url: cleanUrl,
        searchKey: externalProductForm.searchKey?.trim() || "",
        pageLimit: Number(externalProductForm.pageLimit) || 1000,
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
        `Katalog → InventoryRefrensi · fetch: ${summary?.totalFetched ?? 0}, baru: ${summary?.created || 0}, update: ${summary?.updated || 0}, skip: ${summary?.skipped || 0}` +
          (summary?.searchKeyUsed
            ? ` · filter: "${summary.searchKeyUsed}"`
            : " · full catalog"),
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

  const handleDeleteExternalProductConfig = async () => {
    if (!outlet._id) return;
    if (
      !window.confirm(
        "Hapus konfigurasi sumber referensi produk? Data InventoryRefrensi tidak ikut dihapus.",
      )
    ) {
      return;
    }

    setIsDeletingExternalProduct(true);
    try {
      const res = await deleteExternalProductConfigByOutlet(outlet._id);
      setExternalProductForm({
        ...EMPTY_EXTERNAL_PRODUCT,
      });
      toast.success(res?.message || "Konfigurasi sumber referensi dihapus");
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err.message ||
          "Gagal menghapus konfigurasi",
      );
    } finally {
      setIsDeletingExternalProduct(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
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

      if (outlet._id && soapForm.endpoint && soapForm.usernameNTLM) {
        await saveSoapConfigByOutlet(outlet._id, {
          endpoint: soapForm.endpoint,
          usernameNTLM: soapForm.usernameNTLM,
          timeoutMs: Number(soapForm.timeoutMs) || 30000,
          defaults: {
            noSeries: soapForm.defaults.noSeries || "",
            sellToCustNo: soapForm.defaults.sellToCustNo || "",
            sellToCustName: soapForm.defaults.sellToCustName || "",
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
    <dialog id="modalOutletEdit" className="modal">
      <div className="modal-box w-11/12 max-w-3xl max-h-[90vh] p-0 overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-lg flex items-center gap-2">
              <Settings2 className="w-5 h-5" />
              Konfigurasi Outlet
            </h3>
            <p className="text-blue-100 text-sm mt-0.5">
              {outlet.kodeOutlet} — {outlet.namaOutlet}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-circle btn-ghost text-white"
            onClick={() => document.getElementById("modalOutletEdit")?.close()}
          >
            ✕
          </button>
        </div>

        <div role="tablist" className="tabs tabs-boxed m-4 mb-0 shrink-0">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              className={`tab ${activeTab === tab.id ? "tab-active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto flex-1 px-6 py-4 space-y-4">
            {activeTab === "umum" && (
              <>
                <Field label="Kode Outlet (NAV Location)" icon={Store}>
                  <div
                    role="alert"
                    className="alert alert-warning flex items-start gap-2.5 py-2.5 px-3 mb-2 rounded-lg"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span className="text-xs text-gray-700 leading-relaxed">
                      Kode ini harus sesuai dengan{" "}
                      <strong>NAV location</strong> agar stok yang ditampilkan
                      benar.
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
                        Dipakai sekali saat outlet baru, atau saat Anda minta
                        perbarui katalog. Hasilnya disimpan ke InventoryRefrensi
                        (app tetap standalone setelah itu). Kosongkan searchKey
                        untuk katalog penuh; isi hanya jika ingin filter
                        (contoh: QRH092). Jangan pakai kodeOutlet.
                      </p>
                    </div>
                    {hasSeededCatalog && (
                      <span className="badge badge-success badge-outline shrink-0">
                        Sudah diinisialisasi
                      </span>
                    )}
                  </div>

                  <input
                    type="url"
                    placeholder="URL API sumber produk (tanpa ?searchKey=...)"
                    className="input input-bordered w-full bg-white"
                    value={externalProductForm.url}
                    onChange={(e) =>
                      setExternalProductForm((p) => ({
                        ...p,
                        url: e.target.value,
                      }))
                    }
                  />
                    <input
                      type="number"
                      min="1"
                      placeholder="Page limit"
                      className="input input-bordered bg-white w-full"
                      value={externalProductForm.pageLimit}
                      onChange={(e) =>
                        setExternalProductForm((p) => ({
                          ...p,
                          pageLimit: Number(e.target.value) || 1000,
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
                    <div className="rounded-lg bg-white/80 border border-amber-100 px-3 py-2 text-xs text-gray-700 space-y-1">
                      <p>
                        Terakhir diperbarui:{" "}
                        {new Date(
                          externalProductForm.lastSyncedAt,
                        ).toLocaleString("id-ID")}
                      </p>
                      {externalProductForm.lastSyncSummary && (
                        <p>
                          Baru:{" "}
                          {externalProductForm.lastSyncSummary.created || 0} ·
                          Update:{" "}
                          {externalProductForm.lastSyncSummary.updated || 0} ·
                          Skip:{" "}
                          {externalProductForm.lastSyncSummary.skipped || 0}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-warning flex-1"
                      disabled={isSeedingCatalog}
                      onClick={handleSeedOrRenewCatalog}
                    >
                      {isSeedingCatalog ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          Menulis ke InventoryRefrensi...
                        </>
                      ) : hasSeededCatalog ? (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          Perbarui Referensi Produk
                        </>
                      ) : (
                        <>
                          <Rocket className="w-4 h-4" />
                          Inisialisasi Katalog
                        </>
                      )}
                    </button>
                    {(externalProductForm.url ||
                      externalProductForm.hasApiKey ||
                      hasSeededCatalog) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-outline text-error"
                        disabled={isDeletingExternalProduct}
                        onClick={handleDeleteExternalProductConfig}
                      >
                        <Trash2 className="w-4 h-4" />
                        Hapus sumber
                      </button>
                    )}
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
                  <section className="rounded-xl border border-purple-100 bg-purple-50/40 p-4 space-y-3">
                    <h4 className="font-semibold text-purple-900">
                      SOAP NAV (transaksi / stock — bukan katalog)
                    </h4>
                    <input
                      type="url"
                      placeholder="Endpoint WSNav"
                      className="input input-bordered w-full bg-white"
                      value={soapForm.endpoint}
                      onChange={(e) =>
                        setSoapForm((p) => ({
                          ...p,
                          endpoint: e.target.value,
                        }))
                      }
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Username NTLM"
                        className="input input-bordered bg-white"
                        value={soapForm.usernameNTLM}
                        onChange={(e) =>
                          setSoapForm((p) => ({
                            ...p,
                            usernameNTLM: e.target.value,
                          }))
                        }
                      />
                      <input
                        type="password"
                        placeholder={
                          hasExistingSoapPassword
                            ? "Password (kosongkan jika tidak ubah)"
                            : "Password NTLM"
                        }
                        className="input input-bordered bg-white"
                        value={soapForm.passwordNTLM}
                        onChange={(e) =>
                          setSoapForm((p) => ({
                            ...p,
                            passwordNTLM: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="No Series (contoh: SO-MG2)"
                        className="input input-bordered w-full bg-white"
                        value={soapForm.defaults.noSeries}
                        onChange={(e) =>
                          setSoapForm((p) => ({
                            ...p,
                            defaults: {
                              ...p.defaults,
                              noSeries: e.target.value,
                            },
                          }))
                        }
                      />
                      <input
                        type="text"
                        placeholder="Sell-to Cust No (NAV)"
                        className="input input-bordered w-full bg-white"
                        value={soapForm.defaults.sellToCustNo}
                        onChange={(e) =>
                          setSoapForm((p) => ({
                            ...p,
                            defaults: {
                              ...p.defaults,
                              sellToCustNo: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Default Customer Name (Sell-to Contact)"
                      className="input input-bordered w-full bg-white"
                      value={soapForm.defaults.sellToCustName}
                      onChange={(e) =>
                        setSoapForm((p) => ({
                          ...p,
                          defaults: {
                            ...p.defaults,
                            sellToCustName: e.target.value,
                          },
                        }))
                      }
                    />
                    <p className="text-xs text-purple-700/80">
                      No Series + Customer No/Name dipakai NAV bila bill tidak
                      mengisi customer. Nilai dari seed/.env atau diubah di sini
                      — bukan fallback runtime.
                    </p>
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

          <div className="px-6 py-4 border-t bg-gray-50 flex gap-2 shrink-0">
            <button
              type="button"
              className="btn btn-ghost flex-1"
              onClick={() =>
                document.getElementById("modalOutletEdit")?.close()
              }
            >
              Batal
            </button>
            <button
              type="button"
              className="btn btn-error btn-outline"
              onClick={onDelete}
            >
              Hapus
            </button>
            <button
              type="submit"
              className="btn btn-primary flex-1"
              disabled={isSaving}
            >
              {isSaving ? "Menyimpan..." : "Simpan Semua"}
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

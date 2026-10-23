import {
  createNewUser,
  createRbacTemplate,
  deleteRbacTemplate,
  getRbacTemplates,
  updateRbacTemplate,
  updateUser,
} from "@/api/authApi";
import { deleteKasir } from "@/api/kasirApi";
import { getOuletList, getSimpleOuletList } from "@/api/outletApi";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { blockedAccess, mockBackend, mockPages } from "@/api/constant";
import {
  User,
  Lock,
  Store,
  Shield,
  Key,
  AlertCircle,
  UserPlus,
  Info,
  Eye,
  EyeOff,
  Save,
  Loader2,
  Search,
  ChevronDown,
  ChevronUp,
  Fingerprint,
  BookmarkPlus,
  Trash2,
  RefreshCw,
  CheckSquare,
  Square,
  Layers,
  Edit,
  Ban,
  ShieldCheck,
  Phone,
} from "lucide-react";

const DIALOG_ID = "accountModal";

const DEFAULT_FORM = {
  _id: "",
  username: "",
  password: "",
  roleName: "",
  blockedAccess: [...blockedAccess],
  accessProfileId: null,
  kodeKasir: "",
  outletId: "",
  currentOutlet: "",
  telepon: "",
  isDisabled: false,
};

const sameBlockedList = (a = [], b = []) => {
  const norm = (list) =>
    [...list].map(String).sort().join("\0");
  return norm(a) === norm(b);
};

const resolveProfileId = (user, profiles) => {
  if (!user) return "";
  const saved = user.accessProfileId
    ? String(
        typeof user.accessProfileId === "object"
          ? user.accessProfileId._id || user.accessProfileId
          : user.accessProfileId,
      )
    : "";
  if (saved && profiles.some((p) => String(p._id) === saved)) {
    return saved;
  }
  const match = profiles.find((p) =>
    sameBlockedList(p.blockedAccess || [], user.blockedAccess || []),
  );
  return match ? String(match._id) : "";
};

const PAGE_GROUPS = [
  {
    id: "ops",
    label: "Operasional",
    paths: [
      "/dashboard",
      "/sales_report",
      "/invoices",
      "/kwitansi_pembayaran_tertunda",
      "/customer_list",
      "/purchase_order_create",
      "/purchase_order_receive",
    ],
  },
  {
    id: "catalog",
    label: "Katalog & promosi",
    paths: [
      "/item_library",
      "/promo",
      "/diskon",
      "/voucher",
      "/voucher/generation",
      "/brands",
    ],
  },
  {
    id: "people",
    label: "Akun & outlet",
    paths: ["/all_account", "/spg_reference", "/outlet_list", "/profile"],
  },
  {
    id: "config",
    label: "Integrasi & config",
    paths: [
      "/payment_method",
      "/printer_config",
      "/email_config",
      "/whatsapp_config",
      "/midtrans_config",
      "/ldap_config",
    ],
  },
  {
    id: "misc",
    label: "Lainnya",
    paths: [
      "/downloads/apk",
      "/report_list",
      "/artikel_documentation",
      "/stack_trace",
      "/about",
    ],
  },
];

const apiNamespace = (path) => {
  const m = String(path).match(/^\/api\/v1\/([^/]+)/);
  return m ? m[1] : "other";
};

const outletIdOf = (value) => {
  if (!value) return "";
  return typeof value === "object" ? value._id?.toString() || "" : String(value);
};

const mapUserToForm = (user) => {
  if (!user) {
    return { ...DEFAULT_FORM, blockedAccess: [...blockedAccess] };
  }
  const current = outletIdOf(user.currentOutlet || user.outlet);
  return {
    _id: user._id || "",
    username: user.username || user.name || "",
    password: "",
    roleName: user.roleName || "",
    blockedAccess: Array.isArray(user.blockedAccess)
      ? [...user.blockedAccess]
      : [...blockedAccess],
    accessProfileId: user.accessProfileId
      ? String(
          typeof user.accessProfileId === "object"
            ? user.accessProfileId._id || user.accessProfileId
            : user.accessProfileId,
        )
      : null,
    kodeKasir: user.kodeKasir || "",
    outletId: current,
    currentOutlet: current,
    telepon: user.telepon || "",
    isDisabled: !!user.isDisabled,
  };
};

/**
 * Modal akun unified — create & edit.
 * @param {"create"|"edit"} mode
 * @param {object|null} initialUser — data user saat edit
 * @param {() => void} [onClose]
 */
const ModalAccount = ({ mode = "create", initialUser = null, onClose }) => {
  const isEdit = mode === "edit";
  const [form, setForm] = useState(() => mapUserToForm(initialUser));
  const [errorMessage, setErrorMessage] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [profileId, setProfileId] = useState("");
  const [accessOpen, setAccessOpen] = useState(true);
  const [accessTab, setAccessTab] = useState("pages");
  const [accessQuery, setAccessQuery] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileDesc, setProfileDesc] = useState("");
  const [overwriteId, setOverwriteId] = useState("");

  const queryClient = useQueryClient();
  const { data: simpleOutlets } = useQuery({
    queryKey: ["simpleOutletList"],
    queryFn: getSimpleOuletList,
  });
  const { data: fullOutlets } = useQuery({
    queryKey: ["outlet"],
    queryFn: getOuletList,
    enabled: isEdit,
  });
  const { data: profilesRes, isFetching: profilesLoading } = useQuery({
    queryKey: ["rbacTemplates"],
    queryFn: getRbacTemplates,
  });
  const profiles = profilesRes?.data || [];

  useEffect(() => {
    const next = mapUserToForm(isEdit ? initialUser : null);
    setForm(next);
    setProfileId(
      isEdit ? resolveProfileId(initialUser, profiles) : "",
    );
    setErrorMessage(null);
    setShowPassword(false);
    setAccessQuery("");
    setSaveOpen(false);
  }, [mode, initialUser]);

  // Templates load async — isi profil aktif sekali jika belum terpilih
  useEffect(() => {
    if (!isEdit || !initialUser || profileId || !profiles.length) return;
    const id = resolveProfileId(initialUser, profiles);
    if (!id) return;
    setProfileId(id);
    setForm((prev) => ({ ...prev, accessProfileId: id }));
  }, [profiles, isEdit, initialUser, profileId]);

  const authorizedOutlets = useMemo(() => {
    if (!isEdit || !form._id) return [];
    const list = fullOutlets?.data || [];
    return list.filter((outlet) =>
      (outlet.kasirList || []).some((kasir) => {
        const id = typeof kasir === "object" && kasir ? kasir._id : kasir;
        return String(id) === String(form._id);
      }),
    );
  }, [isEdit, form._id, fullOutlets]);

  const closeDialog = () => {
    document.getElementById(DIALOG_ID)?.close();
    onClose?.();
  };

  const resetAfterCreate = () => {
    setForm({ ...DEFAULT_FORM, blockedAccess: [...blockedAccess] });
    setProfileId("");
    setErrorMessage(null);
  };

  const { mutateAsync: handleCreate, isPending: creating } = useMutation({
    mutationFn: async () =>
      createNewUser({
        username: form.username,
        password: form.password,
        roleName: form.roleName,
        blockedAccess: form.blockedAccess || [],
        accessProfileId: form.accessProfileId || null,
        kodeKasir: form.kodeKasir,
        outletId: form.outletId,
      }),
    mutationKey: ["user"],
    onSuccess: () => {
      queryClient.invalidateQueries(["user", "kasir", "admin"]);
      closeDialog();
      resetAfterCreate();
      toast.success("Akun berhasil dibuat");
    },
    onError: (err) => {
      const msg = err?.response?.data?.message || err.message;
      setErrorMessage(msg);
      toast.error(msg);
    },
  });

  const { mutateAsync: handleUpdate, isPending: updating } = useMutation({
    mutationFn: async () =>
      updateUser({
        _id: form._id,
        username: form.username,
        password: form.password,
        roleName: form.roleName,
        blockedAccess: form.blockedAccess || [],
        accessProfileId: form.accessProfileId || null,
        kodeKasir: form.kodeKasir,
        currentOutlet: form.currentOutlet,
        telepon: form.telepon,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries(["user", "kasir", "outlet", "admin"]);
      closeDialog();
      toast.success("Akun berhasil diperbarui");
    },
    onError: (err) => {
      const msg = err?.response?.data?.message || err.message;
      setErrorMessage(msg);
      toast.error(msg);
    },
  });

  const { mutateAsync: handleDelete, isPending: deleting } = useMutation({
    mutationFn: (userId) => deleteKasir(userId),
    onSuccess: () => {
      queryClient.invalidateQueries(["user", "kasir"]);
      closeDialog();
      toast.success("Akun dihapus / dinonaktifkan");
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || err.message);
    },
  });

  const { mutateAsync: saveProfile, isPending: savingProfile } = useMutation({
    mutationFn: async () => {
      if (String(form.roleName || "").trim().toUpperCase() === "SPG") {
        throw new Error(
          "SPG bukan role akun. Kosongkan role atau pakai KASIR/ADMIN/MANAGER sebelum simpan profil.",
        );
      }
      const body = {
        name: profileName.trim(),
        description: profileDesc.trim(),
        suggestedRoleName: form.roleName,
        blockedAccess: form.blockedAccess || [],
      };
      if (overwriteId) return updateRbacTemplate(overwriteId, body);
      return createRbacTemplate(body);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries(["rbacTemplates"]);
      setProfileId(res?.data?._id || overwriteId || "");
      setSaveOpen(false);
      setProfileName("");
      setProfileDesc("");
      setOverwriteId("");
      toast.success(res?.message || "Access Profile disimpan");
    },
    onError: (err) => {
      toast.error(err?.response?.data?.message || err.message);
    },
  });

  const { mutateAsync: removeProfile, isPending: deletingProfile } =
    useMutation({
      mutationFn: (id) => deleteRbacTemplate(id),
      onSuccess: () => {
        queryClient.invalidateQueries(["rbacTemplates"]);
        setProfileId("");
        toast.success("Access Profile dihapus");
      },
      onError: (err) => {
        toast.error(err?.response?.data?.message || err.message);
      },
    });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: name === "roleName" ? value.toUpperCase() : value,
    }));
  };

  const clearActiveProfile = () => {
    setProfileId("");
    setForm((prev) => ({ ...prev, accessProfileId: null }));
  };

  const applyProfile = (id) => {
    setProfileId(id);
    const p = profiles.find((t) => String(t._id) === String(id));
    if (!p) return;
    const suggested = String(p.suggestedRoleName || "").toUpperCase();
    const roleSafe = suggested === "SPG" ? "" : suggested;
    setForm((prev) => ({
      ...prev,
      roleName: roleSafe || prev.roleName,
      blockedAccess: Array.isArray(p.blockedAccess) ? [...p.blockedAccess] : [],
      accessProfileId: String(p._id),
    }));
    if (suggested === "SPG") {
      toast.error(
        "Deny-list diterapkan; role SPG diabaikan (bukan akun login)",
      );
    } else {
      toast.success(`Access Profile “${p.name}” diterapkan`);
    }
  };

  const toggleBlockedAccess = (path) => {
    setForm((prev) => {
      const list = prev.blockedAccess || [];
      const blockedAccess = list.includes(path)
        ? list.filter((item) => item !== path)
        : [...list, path];
      const active = profiles.find((t) => String(t._id) === String(profileId));
      if (
        active &&
        !sameBlockedList(active.blockedAccess || [], blockedAccess)
      ) {
        setProfileId("");
        return { ...prev, blockedAccess, accessProfileId: null };
      }
      return { ...prev, blockedAccess };
    });
  };

  const setManyBlocked = (paths, blocked) => {
    setForm((prev) => {
      const set = new Set(prev.blockedAccess || []);
      paths.forEach((p) => {
        if (blocked) set.add(p);
        else set.delete(p);
      });
      const blockedAccess = [...set];
      const active = profiles.find((t) => String(t._id) === String(profileId));
      if (active && !sameBlockedList(active.blockedAccess || [], blockedAccess)) {
        setProfileId("");
        return { ...prev, blockedAccess, accessProfileId: null };
      }
      return { ...prev, blockedAccess };
    });
  };

  const filtered = useMemo(() => {
    const q = accessQuery.trim().toLowerCase();
    const match = (item) =>
      !q ||
      item.originalPath.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);

    const pages = mockPages.filter(match);
    const apis = mockBackend.filter(match);

    const pageGroups = PAGE_GROUPS.map((g) => ({
      ...g,
      items: pages.filter((p) => g.paths.includes(p.originalPath)),
    })).filter((g) => g.items.length);

    const ungroupedPages = pages.filter(
      (p) => !PAGE_GROUPS.some((g) => g.paths.includes(p.originalPath)),
    );
    if (ungroupedPages.length) {
      pageGroups.push({
        id: "extra",
        label: "Lain (unlisted)",
        items: ungroupedPages,
      });
    }

    const apiMap = new Map();
    apis.forEach((api) => {
      const ns = apiNamespace(api.originalPath);
      if (!apiMap.has(ns)) apiMap.set(ns, []);
      apiMap.get(ns).push(api);
    });
    const apiGroups = [...apiMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, items]) => ({ id, label: `/api/v1/${id}`, items }));

    return { pages, apis, pageGroups, apiGroups };
  }, [accessQuery]);

  const blockedCount = form.blockedAccess?.length || 0;
  const pageBlocked = mockPages.filter((p) =>
    form.blockedAccess?.includes(p.originalPath),
  ).length;
  const apiBlocked = mockBackend.filter((p) =>
    form.blockedAccess?.includes(p.originalPath),
  ).length;
  const saving = creating || updating;
  const activeProfileName = useMemo(() => {
    if (!profileId) return "";
    return (
      profiles.find((p) => String(p._id) === String(profileId))?.name || ""
    );
  }, [profileId, profiles]);

  const openSaveAs = () => {
    const selected = profiles.find((p) => p._id === profileId);
    setOverwriteId("");
    setProfileName(selected?.name ? `${selected.name} (copy)` : "");
    setProfileDesc(selected?.description || "");
    setSaveOpen(true);
  };

  const openOverwrite = () => {
    if (!profileId) {
      toast.error("Pilih Access Profile dulu, atau Simpan sebagai baru");
      return;
    }
    const selected = profiles.find((p) => p._id === profileId);
    setOverwriteId(profileId);
    setProfileName(selected?.name || "");
    setProfileDesc(selected?.description || "");
    setSaveOpen(true);
  };

  const submitAccount = () => {
    if (isEdit) handleUpdate();
    else handleCreate();
  };

  const renderAccessItem = (item, tone = "blue") => {
    const checked = (form.blockedAccess || []).includes(item.originalPath);
    return (
      <label
        key={item.originalPath + item.description}
        className={`flex items-start gap-2 text-xs border rounded-lg p-2 cursor-pointer transition-colors ${
          checked
            ? tone === "purple"
              ? "border-purple-200 bg-purple-50"
              : "border-red-200 bg-red-50/80"
            : "border-gray-100 hover:bg-gray-50"
        }`}
      >
        <input
          type="checkbox"
          className={`checkbox checkbox-xs mt-0.5 shrink-0 ${
            tone === "purple" ? "checkbox-secondary" : "checkbox-error"
          }`}
          checked={checked}
          onChange={() => toggleBlockedAccess(item.originalPath)}
        />
        <span className="min-w-0">
          <span className="font-mono font-medium break-all">
            {item.originalPath}
          </span>
          <span className="block text-gray-500 line-clamp-2">
            {item.description}
          </span>
          <span
            className={`inline-block mt-1 text-[10px] font-semibold uppercase tracking-wide ${
              checked ? "text-red-600" : "text-emerald-600"
            }`}
          >
            {checked ? "Diblokir" : "Diizinkan"}
          </span>
        </span>
      </label>
    );
  };

  const renderGroup = (group, tone) => {
    const paths = group.items.map((i) => i.originalPath);
    return (
      <div key={group.id} className="space-y-2">
        <div className="flex items-center justify-between gap-2 sticky top-0 bg-white/95 backdrop-blur py-1 z-[1]">
          <p className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-gray-400" />
            {group.label}
            <span className="badge badge-ghost badge-xs">
              {group.items.length}
            </span>
          </p>
          <div className="flex gap-1">
            <button
              type="button"
              className="btn btn-ghost btn-xs gap-1"
              onClick={() => setManyBlocked(paths, true)}
              title="Blokir semua di grup"
            >
              <CheckSquare className="w-3 h-3" />
              Blok
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs gap-1"
              onClick={() => setManyBlocked(paths, false)}
              title="Izinkan semua di grup"
            >
              <Square className="w-3 h-3" />
              Izinkan
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
          {group.items.map((item) => renderAccessItem(item, tone))}
        </div>
      </div>
    );
  };

  return (
    <dialog id={DIALOG_ID} className="modal">
      <Toaster position="top-center" />
      <div className="modal-box w-full max-w-5xl p-0 overflow-hidden rounded-xl shadow-xl">
        <div className="bg-slate-900 px-5 py-3 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="bg-white/10 rounded-lg p-1.5">
              {isEdit ? (
                <Edit className="w-5 h-5" />
              ) : (
                <UserPlus className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-lg leading-tight">
                {isEdit ? "Edit Akun" : "Akun Baru"}
              </h3>
              <p className="text-xs text-slate-300 truncate">
                {isEdit
                  ? form.username || "—"
                  : "Identity & Access — Access Profile + deny-list"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0 justify-end">
            <button
              type="button"
              className="btn btn-sm btn-ghost text-white"
              onClick={closeDialog}
            >
              Batal
            </button>
            {isEdit && (
              <button
                type="button"
                className={`btn btn-sm ${
                  form.isDisabled
                    ? "btn-success btn-outline"
                    : "btn-error btn-outline border-red-300 text-red-200"
                }`}
                disabled={deleting}
                onClick={() => {
                  if (
                    window.confirm(
                      `Yakin hapus / nonaktifkan “${form.username}”?`,
                    )
                  ) {
                    handleDelete(form._id);
                  }
                }}
              >
                {form.isDisabled ? (
                  <>
                    <ShieldCheck className="w-4 h-4" /> Enable
                  </>
                ) : (
                  <>
                    <Ban className="w-4 h-4" /> Hapus
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm bg-white text-slate-900 border-0 hover:bg-slate-100"
              onClick={submitAccount}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {isEdit ? "Simpan" : "Buat akun"}
            </button>
          </div>
        </div>

        <form
          className="p-4 md:p-5 space-y-4"
          style={{ maxHeight: "calc(100vh - 7rem)", overflowY: "auto" }}
          onSubmit={(e) => {
            e.preventDefault();
            submitAccount();
          }}
        >
          {errorMessage && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex gap-2 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              {errorMessage}
            </div>
          )}

          {/* Access Profile (IAM) */}
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 md:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-indigo-600" />
                  Access Profile
                  <span className="badge badge-sm badge-outline font-normal">
                    IAM
                  </span>
                  {activeProfileName ? (
                    <span className="badge badge-sm badge-primary font-normal">
                      Aktif: {activeProfileName}
                    </span>
                  ) : (
                    <span className="badge badge-sm badge-ghost font-normal">
                      Custom / tanpa profil
                    </span>
                  )}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5 max-w-xl">
                  Pilih profil untuk apply deny-list (+ role saran). Edit manual
                  melepas ikatan profil.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() =>
                  queryClient.invalidateQueries(["rbacTemplates"])
                }
                disabled={profilesLoading}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${profilesLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                className="select select-bordered select-sm w-full bg-white flex-1"
                value={profileId}
                onChange={(e) => {
                  if (!e.target.value) {
                    clearActiveProfile();
                    return;
                  }
                  applyProfile(e.target.value);
                }}
              >
                <option value="">— Tanpa Access Profile (custom) —</option>
                {profiles.map((t) => (
                  <option key={t._id} value={t._id}>
                    {String(t._id) === String(profileId) ? "✓ " : ""}
                    {t.name}
                    {t.suggestedRoleName ? ` · ${t.suggestedRoleName}` : ""}
                    {` · ${t.blockedAccess?.length || 0} blok`}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className="btn btn-sm btn-primary gap-1"
                  onClick={openSaveAs}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Simpan sebagai…
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline gap-1"
                  onClick={openOverwrite}
                  disabled={!profileId}
                >
                  <Save className="w-3.5 h-3.5" />
                  Timpa profil
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost text-red-600 gap-1"
                  disabled={!profileId || deletingProfile}
                  onClick={() => {
                    const p = profiles.find((x) => x._id === profileId);
                    if (
                      p &&
                      window.confirm(`Hapus Access Profile “${p.name}”?`)
                    ) {
                      removeProfile(profileId);
                    }
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              </div>
            </div>

            {!profiles.length && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                Belum ada Access Profile. Atur deny-list di bawah, lalu{" "}
                <strong>Simpan sebagai…</strong>.
              </p>
            )}

            {saveOpen && (
              <div className="rounded-lg border border-indigo-200 bg-white p-3 space-y-2">
                <p className="text-xs font-semibold text-indigo-900">
                  {overwriteId
                    ? "Timpa Access Profile"
                    : "Simpan Access Profile baru"}
                </p>
                <input
                  className="input input-bordered input-sm w-full"
                  placeholder="Nama profil (contoh: Kasir Outlet Mall)"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                />
                <input
                  className="input input-bordered input-sm w-full"
                  placeholder="Deskripsi singkat (opsional)"
                  value={profileDesc}
                  onChange={(e) => setProfileDesc(e.target.value)}
                />
                <p className=" text-border-2 text-red-200">
                  Akan menyimpan {blockedCount} path terblokir
                  {form.roleName ? ` · role saran: ${form.roleName}` : ""}.
                </p>
                <div className="flex gap-2 justify-end">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSaveOpen(false)}>Batal</button>
                  <button 
  type="button" 
  className="btn btn-sm btn-primary" 
  disabled={!profileName.trim() || savingProfile} 
  onClick={() => saveProfile()}
>
  {savingProfile ? (
    <Loader2 className="w-4 h-4 animate-spin" />
  ) : (
    "Simpan profil"
  )}
</button>

                </div>
              </div>
            )}
          </section>

          {/* Identity fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                <User className="w-3.5 h-3.5" /> Username *
              </label>
              <input
                type="text"
                name="username"
                value={form.username}
                onChange={handleChange}
                required
                disabled={isEdit}
                className={`input input-bordered input-sm w-full ${
                  isEdit ? "bg-gray-50 text-gray-500" : ""
                }`}
                placeholder="username"
              />
              {isEdit && (
                <p className="text-[11px] text-gray-500">
                  Username terkunci (FK invoice).
                </p>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />{" "}
                {isEdit ? "Password (opsional)" : "Password *"}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={handleChange}
                  required={!isEdit}
                  className="input input-bordered input-sm w-full pr-9"
                  placeholder={
                    isEdit ? "Kosongkan jika tidak diubah" : "password"
                  }
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" /> Role *
              </label>
              <input
                type="text"
                name="roleName"
                value={form.roleName}
                onChange={handleChange}
                required
                className="input input-bordered input-sm w-full uppercase"
                placeholder="KASIR / ADMIN / MANAGER"
              />
              <p className="text-[11px] text-gray-500">
                SPG bukan role akun — kelola di{" "}
                <a className="link link-primary" href="/spg_reference">
                  SPG Reference
                </a>
                .
              </p>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                <Key className="w-3.5 h-3.5" /> Kode Kasir (3)
              </label>
              <input
                type="text"
                name="kodeKasir"
                value={form.kodeKasir}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    kodeKasir: e.target.value.toUpperCase(),
                  }))
                }
                maxLength={3}
                className="input input-bordered input-sm w-full uppercase"
                placeholder={isEdit ? "3 karakter" : "auto jika kosong"}
              />
            </div>

            {isEdit && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> Telepon
                </label>
                <input
                  type="text"
                  name="telepon"
                  value={form.telepon}
                  onChange={handleChange}
                  className="input input-bordered input-sm w-full"
                  placeholder="08123456789"
                />
              </div>
            )}

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-gray-600 flex items-center gap-1">
                  <Store className="w-3.5 h-3.5" />{" "}
                  {isEdit ? "Current Login Outlet" : "Outlet (opsional)"}
                </label>
                {isEdit && (
                  <a href="/outlet_list" className="text-blue-500 text-xs">
                    Manage authorized outlet
                  </a>
                )}
              </div>
              {isEdit ? (
                <>
                  <select
                    className="select select-bordered select-sm w-full"
                    value={form.currentOutlet}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        currentOutlet: e.target.value,
                        outletId: e.target.value,
                      }))
                    }
                  >
                    <option value="">Pilih Outlet</option>
                    {authorizedOutlets.map((outlet) => (
                      <option key={outlet._id} value={outlet._id}>
                        {outlet.namaOutlet}
                      </option>
                    ))}
                  </select>
                  {!authorizedOutlets.length && (
                    <p className="text-[11px] text-amber-600">
                      User belum di kasirList outlet. Assign dulu di halaman
                      outlet.
                    </p>
                  )}
                </>
              ) : (
                <select
                  className="select select-bordered select-sm w-full"
                  value={form.outletId}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      outletId: e.target.value,
                    }))
                  }
                >
                  <option value="">Belum assign outlet</option>
                  {simpleOutlets?.data?.map((outlet) => (
                    <option key={outlet._id} value={outlet._id}>
                      {outlet.namaOutlet}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Deny-list matrix */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <button
              type="button"
              className="w-full flex items-center justify-between px-3 py-2.5 bg-gray-50 text-sm font-medium"
              onClick={() => setAccessOpen((v) => !v)}
            >
              <span className="flex flex-wrap items-center gap-2">
                Matriks akses (deny-list)
                <span className="badge badge-sm">{blockedCount} diblokir</span>
                <span className="badge badge-ghost badge-sm">
                  {pageBlocked}/{mockPages.length} page
                </span>
                <span className="badge badge-ghost badge-sm">
                  {apiBlocked}/{mockBackend.length} API
                </span>
              </span>
              {accessOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {accessOpen && (
              <div className="p-3 space-y-3">
                <div className="sticky top-0 z-10 -mx-3 px-3 pt-0 pb-2 bg-white/95 backdrop-blur border-b border-gray-100 space-y-2">
                  <div className="flex flex-col md:flex-row gap-2 md:items-center">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        className="input input-bordered input-sm w-full pl-8"
                        placeholder={
                          accessTab === "apis"
                            ? "Cari API path / deskripsi…"
                            : "Cari page path / deskripsi…"
                        }
                        value={accessQuery}
                        onChange={(e) => setAccessQuery(e.target.value)}
                      />
                    </div>
                    <div className="flex rounded-lg border border-gray-200 overflow-hidden shrink-0">
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-semibold ${
                          accessTab === "pages"
                            ? "bg-blue-600 text-white"
                            : "bg-white text-gray-600"
                        }`}
                        onClick={() => setAccessTab("pages")}
                      >
                        Pages ({filtered.pages.length})
                      </button>
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-semibold ${
                          accessTab === "apis"
                            ? "bg-purple-600 text-white"
                            : "bg-white text-gray-600"
                        }`}
                        onClick={() => setAccessTab("apis")}
                      >
                        API ({filtered.apis.length})
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {accessTab === "pages" ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            setManyBlocked(
                              filtered.pages.map((p) => p.originalPath),
                              true,
                            )
                          }
                        >
                          Blokir semua page (filter)
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            setManyBlocked(
                              filtered.pages.map((p) => p.originalPath),
                              false,
                            )
                          }
                        >
                          Izinkan semua page (filter)
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            setManyBlocked(
                              filtered.apis.map((p) => p.originalPath),
                              true,
                            )
                          }
                        >
                          Blokir semua API (filter)
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() =>
                            setManyBlocked(
                              filtered.apis.map((p) => p.originalPath),
                              false,
                            )
                          }
                        >
                          Izinkan semua API (filter)
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <p className="text-[11px] text-gray-500 flex items-start gap-1">
                  <Info className="w-3 h-3 mt-0.5 shrink-0" />
                  Centang = diblokir. Prefix API berlaku di mobile (
                  <code className="bg-gray-100 px-1 rounded">authorize.js</code>
                  ).
                </p>

                <div className="max-h-[min(52vh,28rem)] overflow-y-auto space-y-4 pr-1">
                  {accessTab === "pages"
                    ? filtered.pageGroups.map((g) => renderGroup(g, "blue"))
                    : filtered.apiGroups.map((g) => renderGroup(g, "purple"))}
                  {accessTab === "pages" && !filtered.pageGroups.length && (
                    <p className="text-sm text-gray-400 text-center py-8">
                      Tidak ada page cocok filter
                    </p>
                  )}
                  {accessTab === "apis" && !filtered.apiGroups.length && (
                    <p className="text-sm text-gray-400 text-center py-8">
                      Tidak ada API cocok filter
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit" onClick={() => onClose?.()}>
          close
        </button>
      </form>
    </dialog>
  );
};

export const ACCOUNT_MODAL_ID = DIALOG_ID;
export default ModalAccount;

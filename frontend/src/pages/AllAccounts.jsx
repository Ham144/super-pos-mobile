import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { getOuletList } from "../api/outletApi";
import {
  applyAccessProfile,
  getAllAccount,
  getRbacTemplates,
} from "@/api/authApi";
import {
  UserPlus,
  Download,
  Filter,
  Shield,
  ShieldQuestion,
  ShieldCheck,
  ShieldX,
  Fingerprint,
} from "lucide-react";
import ModalAccount, {
  ACCOUNT_MODAL_ID,
} from "@/components/ModalNewAccount";

const AllAccounts = () => {
  const [allAccounts, setAllAccounts] = useState([]);
  const [filteredAccounts, setFilteredAccounts] = useState([]);
  const [selectedRole, setSelectedRole] = useState("all");
  const [uniqueRoles, setUniqueRoles] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkProfileId, setBulkProfileId] = useState("");
  const [accountMode, setAccountMode] = useState("create");
  const [editingUser, setEditingUser] = useState(null);

  const queryClient = useQueryClient();

  const { data: outletList } = useQuery({
    queryFn: getOuletList,
    queryKey: ["outlet"],
  });

  const { data: userList } = useQuery({
    queryFn: getAllAccount,
    queryKey: ["user"],
  });

  const { data: profilesRes } = useQuery({
    queryKey: ["rbacTemplates"],
    queryFn: getRbacTemplates,
  });
  const accessProfiles = profilesRes?.data || [];

  const { mutateAsync: handleBulkApplyProfile, isPending: applyingProfile } =
    useMutation({
      mutationFn: () =>
        applyAccessProfile({
          profileId: bulkProfileId,
          userIds: selectedIds,
        }),
      onSuccess: (res) => {
        queryClient.invalidateQueries(["user", "kasir"]);
        setSelectedIds([]);
        toast.success(res?.message || "Access Profile diterapkan");
      },
      onError: (err) => {
        toast.error(err?.response?.data?.message || err.message);
      },
    });

  const toggleSelectUser = (id, e) => {
    e?.stopPropagation?.();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllFiltered = () => {
    const ids = filteredAccounts.map((u) => u._id);
    const allSelected =
      ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : ids);
  };

  const findOutletsForUser = (userId, outlets) => {
    if (!outlets || !userId) return [];
    return outlets.filter((outlet) =>
      (outlet.kasirList || []).some((kasir) => {
        const kasirId =
          typeof kasir === "object" && kasir ? kasir._id : kasir;
        return String(kasirId) === String(userId);
      }),
    );
  };

  const findOutletForUser = (userId, outlets) => {
    const matches = findOutletsForUser(userId, outlets);
    return matches[0] || null;
  };

  const getCurrentOutletId = (currentOutlet) => {
    if (!currentOutlet) return "";
    return typeof currentOutlet === "object"
      ? currentOutlet._id?.toString() || ""
      : currentOutlet.toString();
  };

  const openAccountModal = (mode, user = null) => {
    setAccountMode(mode);
    // clone supaya useEffect modal selalu reset form
    setEditingUser(user ? { ...user } : null);
    requestAnimationFrame(() => {
      document.getElementById(ACCOUNT_MODAL_ID)?.showModal();
    });
  };

  const handleEditClick = (user) => {
    openAccountModal("edit", user);
  };

  const handleCreateClick = () => {
    openAccountModal("create", null);
  };

  const handleDownloadAsCsv = () => {
    if (!filteredAccounts?.length) {
      return toast("tidak ada data untuk didownload");
    }
    const csvRows = [];
    const headers = ["username", "kodeKasir", "telepon", "outlet", "roleName"];
    csvRows.push(headers.join(","));
    filteredAccounts.forEach((user) => {
      const row = [
        user.username || user.name,
        user.kodeKasir || "-",
        user.telepon || "-",
        user.outlet,
        user.roleName,
      ];
      csvRows.push(row.join(","));
    });
    const csvContent = "data:text/csv;charset=utf-8," + csvRows.join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", "allAccounts.csv");
    link.click();
  };

  const filterAccountsByRole = (role, accounts = allAccounts) => {
    if (role === "all") {
      setFilteredAccounts(accounts);
    } else {
      setFilteredAccounts(
        accounts.filter((account) => account.roleName === role),
      );
    }
  };

  useEffect(() => {
    const all = userList?.data || [];
    setAllAccounts(all);
    const roles = new Set(
      all.map((account) => account.roleName).filter(Boolean),
    );
    setUniqueRoles(Array.from(roles));
    filterAccountsByRole(selectedRole, all);
  }, [userList, selectedRole]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50/30 to-gray-50 p-6">
      <div className="bg-white rounded-2xl shadow-xl border border-blue-100 mb-6 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-gradient-to-br from-blue-950 to-blue-600 rounded-xl shadow-lg shadow-blue-950/25">
              <Shield className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">
                Manajemen Akun Login
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Akun login (kasir/admin/dll) — session, role, dan deny-list. SPG
                bukan akun: kelola di{" "}
                <a className="link link-primary" href="/spg_reference">
                  SPG Reference
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-1 w-full gap-6">
        <div className="flex-1 w-full">
          <div className="bg-white rounded-2xl shadow-xl border border-blue-100 overflow-hidden">
            <div className="p-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-white">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleCreateClick}
                    className="btn bg-gradient-to-r from-blue-600 to-blue-700 text-white border-0 hover:from-blue-700 hover:to-blue-800 shadow-lg shadow-blue-950/25"
                  >
                    <UserPlus className="w-5 h-5 mr-2" />
                    Create App Account
                  </button>

                  <div className="relative">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <select
                      value={selectedRole}
                      onChange={(e) => setSelectedRole(e.target.value)}
                      className="pl-10 pr-8 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-200 focus:border-blue-950 transition-all duration-200 appearance-none bg-white"
                    >
                      <option value="all">Semua Role</option>
                      {uniqueRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={handleDownloadAsCsv}
                    className="btn btn-outline border-gray-300 hover:bg-blue-50 hover:border-blue-300 gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Download CSV
                  </button>

                  <div className="badge badge-lg bg-gradient-to-r from-blue-950 to-blue-600 text-white border-0 px-4 py-3">
                    <Filter className="w-4 h-4 mr-2" />
                    Total: {filteredAccounts.length}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-col lg:flex-row lg:items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                <div className="flex items-center gap-2 text-indigo-900 text-sm font-semibold shrink-0">
                  <Fingerprint className="w-4 h-4" />
                  Access Profile
                  <span className="badge badge-sm badge-ghost font-normal">
                    {selectedIds.length} dipilih
                  </span>
                </div>
                <select
                  className="select select-bordered select-sm bg-white flex-1 min-w-0"
                  value={bulkProfileId}
                  onChange={(e) => setBulkProfileId(e.target.value)}
                >
                  <option value="">— Pilih Access Profile —</option>
                  {accessProfiles.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                      {p.suggestedRoleName ? ` · ${p.suggestedRoleName}` : ""}
                      {` · ${p.blockedAccess?.length || 0} blok`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={
                    !bulkProfileId || !selectedIds.length || applyingProfile
                  }
                  onClick={() => {
                    const p = accessProfiles.find(
                      (x) => x._id === bulkProfileId,
                    );
                    const roleNote = p?.suggestedRoleName
                      ? ` Role diganti ke “${p.suggestedRoleName}”.`
                      : "";
                    if (
                      window.confirm(
                        `Terapkan Access Profile “${p?.name || ""}” ke ${selectedIds.length} akun? Deny-list diganti penuh (bukan merge).${roleNote}`,
                      )
                    ) {
                      handleBulkApplyProfile();
                    }
                  }}
                >
                  {applyingProfile ? "Menerapkan…" : "Terapkan ke terpilih"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[calc(100vh-300px)] overflow-y-auto">
              <table className="w-full">
                <thead className="bg-gradient-to-r from-blue-600 to-blue-700 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-4 text-center w-10">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-xs checkbox-primary bg-white"
                        checked={
                          filteredAccounts.length > 0 &&
                          filteredAccounts.every((u) =>
                            selectedIds.includes(u._id),
                          )
                        }
                        onChange={toggleSelectAllFiltered}
                        onClick={(e) => e.stopPropagation()}
                        title="Pilih semua (filter)"
                      />
                    </th>
                    <th className="px-4 py-4 text-left text-sm font-semibold text-white">
                      <div className="flex items-center gap-1">
                        Username
                        <div
                          className="tooltip tooltip-bottom"
                          data-tip="untuk login"
                        >
                          <ShieldQuestion className="w-4 h-4 text-blue-200" />
                        </div>
                      </div>
                    </th>
                    <th className="px-4 py-4 text-left text-sm font-semibold text-white">
                      <div className="flex items-center gap-1">
                        Kode Kasir
                        <div
                          className="tooltip tooltip-bottom"
                          data-tip="untuk format kodeInvoice"
                        >
                          <ShieldQuestion className="w-4 h-4 text-blue-200" />
                        </div>
                      </div>
                    </th>
                    <th className="px-4 py-4 text-left text-sm font-semibold text-white">
                      Status
                    </th>
                    <th className="px-4 py-4 text-center text-sm font-semibold text-white">
                      Outlet
                    </th>
                    <th className="px-4 py-4 text-center text-sm font-semibold text-white">
                      Role
                    </th>
                    <th className="px-4 py-4 text-center text-sm font-semibold text-white">
                      Access Profile
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredAccounts?.map((user) => (
                    <tr
                      key={user._id}
                      onClick={() => handleEditClick(user)}
                      className={`hover:bg-blue-50/50 transition-colors cursor-pointer group ${
                        selectedIds.includes(user._id) ? "bg-indigo-50/70" : ""
                      }`}
                    >
                      <td
                        className="px-3 py-3 text-center"
                        onClick={(e) => toggleSelectUser(user._id, e)}
                      >
                        <input
                          type="checkbox"
                          className="checkbox checkbox-xs checkbox-primary"
                          checked={selectedIds.includes(user._id)}
                          onChange={(e) => toggleSelectUser(user._id, e)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-950 to-blue-600 flex items-center justify-center text-white shadow-sm group-hover:scale-110 transition-transform">
                            <Shield className="w-4 h-4" />
                          </div>
                          <span className="font-medium text-gray-800">
                            {user.username || user.name || "N/A"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-sm">
                        <span className="px-2 py-1 bg-blue-50 text-blue-700 rounded-md">
                          {user.kodeKasir || "-"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600">
                        <div className="flex items-center gap-1.5">
                          {user.isDisabled ? "Nonaktif" : "Aktif"}
                          {user.isDisabled ? (
                            <ShieldX className="w-4 h-4 text-red-400" />
                          ) : (
                            <ShieldCheck className="w-4 h-4 text-green-500" />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {(() => {
                          const currentId = getCurrentOutletId(
                            user.currentOutlet,
                          );
                          const current = (outletList?.data || []).find(
                            (o) => String(o._id) === String(currentId),
                          );
                          const fallback = findOutletForUser(
                            user._id,
                            outletList?.data || [],
                          );
                          const outlet = current || fallback;
                          return outlet ? (
                            <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-md text-xs">
                              {outlet.namaOutlet}
                            </span>
                          ) : (
                            "-"
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                          {user.roleName || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {(() => {
                          const pid = user.accessProfileId
                            ? String(
                                typeof user.accessProfileId === "object"
                                  ? user.accessProfileId._id ||
                                      user.accessProfileId
                                  : user.accessProfileId,
                              )
                            : "";
                          let p = pid
                            ? accessProfiles.find(
                                (x) => String(x._id) === pid,
                              )
                            : null;
                          if (!p && user.blockedAccess?.length) {
                            const norm = (list = []) =>
                              [...list].map(String).sort().join("\0");
                            const u = norm(user.blockedAccess);
                            p = accessProfiles.find(
                              (x) => norm(x.blockedAccess) === u,
                            );
                          }
                          return p ? (
                            <span className="px-2 py-1 rounded-md text-xs font-medium bg-indigo-100 text-indigo-800">
                              {p.name}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">Custom</span>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredAccounts?.length === 0 && (
                <div className="text-center py-12">
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-3">
                      <Shield className="w-8 h-8 text-gray-400" />
                    </div>
                    <p className="text-gray-500">Tidak ada data akun</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ModalAccount
        mode={accountMode}
        initialUser={editingUser}
        onClose={() => {
          setEditingUser(null);
          setAccountMode("create");
        }}
      />
    </div>
  );
};

export default AllAccounts;

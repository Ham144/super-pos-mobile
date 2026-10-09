import React from "react";
import { CreditCard, Store } from "lucide-react";
import { Link } from "react-router-dom";

/**
 * Midtrans sekarang per-outlet (Outlet → Integrasi).
 * Halaman global hanya petunjuk migrasi.
 */
const MidtransConfig = () => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-950 to-blue-600 flex items-center justify-center shadow">
            <CreditCard className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-blue-950">
              Konfigurasi Midtrans
            </h1>
            <p className="text-sm text-gray-600">
              Key sekarang disimpan per outlet, bukan global.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            Simpan <strong>Client Key</strong> dan <strong>Server Key</strong>{" "}
            di halaman Outlet → edit outlet → tab <strong>Integrasi</strong> →
            bagian Midtrans.
          </p>
          <p className="text-sm text-slate-600">
            Notification URL Midtrans tetap mengarah ke backend publik:
            <br />
            <code className="text-xs bg-slate-100 px-2 py-1 rounded">
              /api/v1/payment/midtrans/notification
            </code>
          </p>
          <Link
            to="/outlet_list"
            className="btn btn-primary gap-2 inline-flex"
          >
            <Store className="w-4 h-4" />
            Buka daftar Outlet
          </Link>
        </div>
      </div>
    </div>
  );
};

export default MidtransConfig;

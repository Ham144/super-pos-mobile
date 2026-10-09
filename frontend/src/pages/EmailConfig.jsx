import React from "react";
import { Mail, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";

/**
 * SMTP email dinonaktifkan — notifikasi lewat WhatsApp (Fonnte).
 */
const EmailConfig = () => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-950 to-blue-600 flex items-center justify-center shadow">
            <Mail className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-blue-950">
              Konfigurasi Email
            </h1>
            <p className="text-sm text-gray-600">
              SMTP global sudah dinonaktifkan.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            Pengiriman kwitansi / notifikasi sekarang memakai{" "}
            <strong>WhatsApp (Fonnte)</strong>. Atur token di halaman WhatsApp
            Config.
          </p>
          <Link
            to="/whatsapp_config"
            className="btn btn-primary gap-2 inline-flex"
          >
            <MessageCircle className="w-4 h-4" />
            Buka WhatsApp Config
          </Link>
        </div>
      </div>
    </div>
  );
};

export default EmailConfig;

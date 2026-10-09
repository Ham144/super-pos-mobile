import mongoose from "mongoose";

// global settings untuk semua outlet
const systemConfigSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      default: "global",
    },
    PASS_DOWNLOAD_APK: {
      type: String,
      default: "",
    },
    //Active Directory
    AD_HOST: {
      type: String,
      default: "",
    },
    AD_PORT: {
      type: Number,
      default: 389,
    },
    AD_DOMAIN: {
      type: String,
      default: "",
    },
    AD_BASE_DN: {
      type: String,
      default: "",
    },
    // whatsapp global (Fonnte token)
    WHATSAPP_API_KEY: {
      type: String,
      default: "",
    },
    // Midtrans pindah ke Outlet (midtransClientKey / midtransServerKey).
    // Field lama di dokumen Mongo boleh tetap ada; tidak lagi dibaca sebagai sumber utama.
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const SystemConfig = mongoose.model("SystemConfig", systemConfigSchema);

export default SystemConfig;

import SystemConfig from "../models/SystemConfig.model.js";

const CONFIG_ID = "global";

const fallbackEnvConfig = () => ({
  PASS_DOWNLOAD_APK: process.env.PASS_DOWNLOAD_APK || "",
  AD_HOST: process.env.AD_HOST || "",
  AD_PORT: Number(process.env.AD_PORT) || 389,
  AD_DOMAIN: process.env.AD_DOMAIN || "",
  AD_BASE_DN: process.env.AD_BASE_DN || "",
  WHATSAPP_API_KEY:
    process.env.WHATSAPP_API_KEY || process.env.FONNTE_TOKEN || "",
});

const toBoolean = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value === "boolean") {
    return value;
  }

  return value === "true" || value === "1" || value === 1;
};

const toPort = (value, fallback = 587) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const preferValue = (value, fallback) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return value;
};

export const getSystemConfigDoc = async () => {
  return SystemConfig.findById(CONFIG_ID).lean();
};

export const getEffectiveSystemConfig = async () => {
  const fallback = fallbackEnvConfig();
  const doc = await getSystemConfigDoc();
  return {
    PASS_DOWNLOAD_APK: preferValue(
      doc?.PASS_DOWNLOAD_APK,
      fallback.PASS_DOWNLOAD_APK,
    ),
    AD_HOST: preferValue(doc?.AD_HOST, fallback.AD_HOST),
    AD_PORT: toPort(doc?.AD_PORT, fallback.AD_PORT),
    AD_DOMAIN: preferValue(doc?.AD_DOMAIN, fallback.AD_DOMAIN),
    AD_BASE_DN: preferValue(doc?.AD_BASE_DN, fallback.AD_BASE_DN),
    WHATSAPP_API_KEY: preferValue(
      doc?.WHATSAPP_API_KEY,
      fallback.WHATSAPP_API_KEY,
    ),
  };
};

export const getActiveDirectoryConfig = async () => {
  const config = await getEffectiveSystemConfig();

  if (!config.AD_HOST) {
    throw new Error("Konfigurasi Active Directory belum lengkap (AD_HOST)");
  }

  if (!config.AD_DOMAIN) {
    throw new Error(
      "Konfigurasi Active Directory belum lengkap (AD_DOMAIN / NetBIOS, mis. csi)",
    );
  }

  return {
    AD_HOST: config.AD_HOST,
    AD_PORT: config.AD_PORT || 389,
    AD_DOMAIN: config.AD_DOMAIN,
    AD_BASE_DN: config.AD_BASE_DN || "",
  };
};

export const getPublicSystemConfig = async () => {
  const config = await getEffectiveSystemConfig();

  return {
    passDownloadApk: "",
    hasDownloadApkPass: Boolean(config.PASS_DOWNLOAD_APK),
    fonnteToken: config.WHATSAPP_API_KEY,
    emailDisabled: true,
  };
};

export const saveSystemConfig = async (payload = {}) => {
  const fallback = fallbackEnvConfig();
  const update = { _id: CONFIG_ID };

  if (payload.PASS_DOWNLOAD_APK !== undefined) {
    update.PASS_DOWNLOAD_APK = preferValue(
      payload.PASS_DOWNLOAD_APK,
      fallback.PASS_DOWNLOAD_APK,
    );
  }
  if (payload.AD_HOST !== undefined) {
    update.AD_HOST = preferValue(payload.AD_HOST, fallback.AD_HOST);
  }
  if (payload.AD_PORT !== undefined) {
    update.AD_PORT = toPort(payload.AD_PORT, fallback.AD_PORT);
  }
  if (payload.AD_DOMAIN !== undefined) {
    update.AD_DOMAIN = preferValue(payload.AD_DOMAIN, fallback.AD_DOMAIN);
  }
  if (payload.AD_BASE_DN !== undefined) {
    update.AD_BASE_DN = preferValue(payload.AD_BASE_DN, fallback.AD_BASE_DN);
  }
  if (payload.WHATSAPP_API_KEY !== undefined) {
    update.WHATSAPP_API_KEY = preferValue(
      payload.WHATSAPP_API_KEY,
      fallback.WHATSAPP_API_KEY,
    );
  }

  return SystemConfig.findByIdAndUpdate(CONFIG_ID, update, {
    new: true,
    upsert: true,
    setDefaultsOnInsert: true,
  }).lean();
};

export const getPublicAdConfig = async () => {
  const config = await getEffectiveSystemConfig();
  return {
    AD_HOST: config.AD_HOST || "",
    AD_PORT: config.AD_PORT || 389,
    AD_DOMAIN: config.AD_DOMAIN || "",
    AD_BASE_DN: config.AD_BASE_DN || "",
  };
};

export const saveAdConfig = async (payload = {}) => {
  return saveSystemConfig({
    AD_HOST: payload.AD_HOST,
    AD_PORT: payload.AD_PORT,
    AD_DOMAIN: payload.AD_DOMAIN,
    AD_BASE_DN: payload.AD_BASE_DN,
  });
};

export const clearAdConfig = async () => {
  return SystemConfig.findByIdAndUpdate(
    CONFIG_ID,
    {
      _id: CONFIG_ID,
      AD_HOST: "",
      AD_PORT: 389,
      AD_DOMAIN: "",
      AD_BASE_DN: "",
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
};

export const getPublicWhatsappConfig = async () => {
  const config = await getEffectiveSystemConfig();
  const token = config.WHATSAPP_API_KEY || "";
  return {
    WHATSAPP_API_KEY: token,
    hasToken: Boolean(token),
    maskedToken: token
      ? `${token.slice(0, 4)}${"*".repeat(Math.max(token.length - 8, 0))}${token.slice(-4)}`
      : "",
  };
};

export const saveWhatsappConfig = async (payload = {}) => {
  const token =
    payload.WHATSAPP_API_KEY !== undefined
      ? String(payload.WHATSAPP_API_KEY)
      : undefined;

  if (token === undefined) {
    throw new Error("WHATSAPP_API_KEY wajib dikirim");
  }

  return SystemConfig.findByIdAndUpdate(
    CONFIG_ID,
    {
      _id: CONFIG_ID,
      WHATSAPP_API_KEY: token,
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
};

export const clearWhatsappConfig = async () => {
  return SystemConfig.findByIdAndUpdate(
    CONFIG_ID,
    {
      _id: CONFIG_ID,
      WHATSAPP_API_KEY: "",
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
};

/** @deprecated Midtrans sekarang per-outlet. */
export const getPublicMidtransConfig = async () => {
  return {
    deprecated: true,
    message:
      "Midtrans dikonfigurasi per outlet (edit Outlet → Integrasi). Halaman global ini tidak lagi menyimpan key.",
    hasClientKey: false,
    hasServerKey: false,
    maskedClientKey: "",
    maskedServerKey: "",
    MIDTRANS_IS_PRODUCTION: false,
    keySource: "outlet",
  };
};

/** @deprecated */
export const saveMidtransConfig = async () => {
  const err = new Error(
    "Midtrans global dinonaktifkan. Simpan Client/Server Key di halaman Outlet (tab Integrasi).",
  );
  err.statusCode = 410;
  throw err;
};

/** @deprecated */
export const clearMidtransConfig = async () => {
  return getPublicMidtransConfig();
};

export const deleteSystemConfig = async () => {
  await SystemConfig.deleteOne({ _id: CONFIG_ID });
  return getPublicSystemConfig();
};

/** Email SMTP dinonaktifkan — pakai WhatsApp. */
export const buildCurrentSmtpOptions = async () => {
  throw new Error(
    "Konfigurasi email SMTP dinonaktifkan. Gunakan WhatsApp (WHATSAPP_API_KEY) untuk notifikasi.",
  );
};

export const createCurrentSmtpTransporter = async () => {
  throw new Error(
    "Pengiriman email dinonaktifkan. Gunakan WhatsApp untuk kwitansi/notifikasi.",
  );
};

export { toBoolean, toPort, preferValue };

/**
 * Email SMTP dinonaktifkan — notifikasi pakai WhatsApp (Fonnte).
 * Dipertahankan agar call-site lama tidak crash; selalu return error jelas.
 */
const emailSender = async ({ to, subject, html }) => {
  if (!to || !subject || !html) {
    return ["", "Gagal, diperlukan to subject dan html"];
  }

  console.warn(
    "emailSender: SMTP dinonaktifkan. Gunakan WhatsApp untuk notifikasi.",
  );
  return [
    "",
    "Pengiriman email dinonaktifkan. Gunakan WhatsApp (WHATSAPP_API_KEY).",
  ];
};

export default emailSender;

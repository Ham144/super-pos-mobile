import { Router } from "express";
import ReusableTemplateRBAC from "../models/ReusableTemplateRBAC.js";

const router = Router();

/**
 * Access Profile (IAM) — profil deny-list yang user buat sendiri.
 * Tidak ada seed/template hardcode; koleksi boleh kosong.
 */
router.get("/templates", async (_req, res) => {
  try {
    const data = await ReusableTemplateRBAC.find({}).sort({ name: 1 }).lean();
    return res.json({ message: "berhasil", data });
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ message: "Gagal mengambil Access Profile" });
  }
});

const normalizeSuggestedRole = (value) =>
  String(value || "").trim().toUpperCase();

router.post("/templates", async (req, res) => {
  try {
    const { name, description, suggestedRoleName, blockedAccess } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ message: "Nama Access Profile wajib" });
    }
    const role = normalizeSuggestedRole(suggestedRoleName);
    if (role === "SPG") {
      return res.status(400).json({
        message:
          "SPG bukan role akun login. Kosongkan role saran atau pakai KASIR/ADMIN/MANAGER.",
      });
    }
    const created = await ReusableTemplateRBAC.create({
      name: name.trim(),
      description: description || "",
      suggestedRoleName: role,
      blockedAccess: Array.isArray(blockedAccess) ? blockedAccess : [],
      isSystem: false,
    });
    return res.json({ message: "Access Profile disimpan", data: created });
  } catch (error) {
    if (error?.code === 11000) {
      return res
        .status(400)
        .json({ message: "Nama Access Profile sudah dipakai" });
    }
    console.error(error);
    return res.status(400).json({ message: error.message || "Gagal membuat" });
  }
});

router.put("/templates/:id", async (req, res) => {
  try {
    const existing = await ReusableTemplateRBAC.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Access Profile tidak ditemukan" });
    }
    const { name, description, suggestedRoleName, blockedAccess } = req.body;
    if (name !== undefined) existing.name = String(name).trim();
    if (description !== undefined) existing.description = description;
    if (suggestedRoleName !== undefined) {
      const role = normalizeSuggestedRole(suggestedRoleName);
      if (role === "SPG") {
        return res.status(400).json({
          message:
            "SPG bukan role akun login. Kosongkan role saran atau pakai KASIR/ADMIN/MANAGER.",
        });
      }
      existing.suggestedRoleName = role;
    }
    if (Array.isArray(blockedAccess)) existing.blockedAccess = blockedAccess;
    existing.isSystem = false;
    await existing.save();
    return res.json({ message: "Access Profile diperbarui", data: existing });
  } catch (error) {
    if (error?.code === 11000) {
      return res
        .status(400)
        .json({ message: "Nama Access Profile sudah dipakai" });
    }
    console.error(error);
    return res.status(400).json({ message: error.message || "Gagal update" });
  }
});

router.delete("/templates/:id", async (req, res) => {
  try {
    const existing = await ReusableTemplateRBAC.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Access Profile tidak ditemukan" });
    }
    await existing.deleteOne();
    return res.json({ message: "Access Profile dihapus" });
  } catch (error) {
    console.error(error);
    return res.status(400).json({ message: "Gagal hapus Access Profile" });
  }
});

export default router;

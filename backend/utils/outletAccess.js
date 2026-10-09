import Outlet from "../models/Outlet.model.js";

export const hasOutletAccess = async (userId, outletId) => {
  if (!userId || !outletId) return false;
  return Boolean(
    await Outlet.exists({
      _id: outletId,
      kasirList: userId,
    }),
  );
};

export const repairCurrentOutletIfNeeded = async (user) => {
  if (!user) return user;

  const stillValid = await hasOutletAccess(user._id, user.currentOutlet);
  if (stillValid) return user;

  const fallback = await Outlet.findOne({ kasirList: user._id }).select("_id");
  if (!fallback) {
    // currentOutlet stale / dicabut dan tidak ada outlet lain → kosongkan
    // supaya authorize mengembalikan OUTLET_REQUIRED (bukan REVOKED loop)
    if (user.currentOutlet) {
      user.currentOutlet = null;
      await user.save();
    }
    return user;
  }

  user.currentOutlet = fallback._id;
  await user.save();
  return user;
};

/**
 * Pastikan currentOutlet valid di kasirList (repair saja).
 * Jangan auto-assign ke outlet default — LDAP/kasir tanpa kasirList
 * harus OUTLET_REQUIRED agar admin assign manual (IT sudah di-push ke semua outlet saat create).
 */
export const ensureUserOutletAccess = async (user) => {
  if (!user?._id) return user;
  await repairCurrentOutletIfNeeded(user);
  return user;
};

import mongoose from "mongoose";
import Outlet from "../models/Outlet.model.js";

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Match invoice milik satu outlet.
 *
 * Jangan filter `kodeInvoice: ^kodeOutlet` penuh — mobile hanya pakai
 * 2 karakter pertama kodeOutlet di kodeInvoice (ExtDoc NAV max 20).
 * Pakai field `outlet` (ObjectId) + fallback `_id` lokal `kodeOutlet-...`.
 *
 * @param {string} outletRef kodeOutlet atau ObjectId
 * @returns {Promise<object>} Mongo $match fragment ({} jika all/kosong)
 */
export const buildInvoiceOutletMatch = async (outletRef) => {
  if (
    !outletRef ||
    outletRef === "all" ||
    outletRef === "undefined" ||
    outletRef === "null"
  ) {
    return {};
  }

  const ref = String(outletRef).trim();
  let outlet = null;

  if (mongoose.isValidObjectId(ref)) {
    outlet = await Outlet.findById(ref).select("_id kodeOutlet").lean();
  }
  if (!outlet) {
    outlet = await Outlet.findOne({ kodeOutlet: ref })
      .select("_id kodeOutlet")
      .lean();
  }

  if (!outlet) {
    // Legacy: treat as kodeInvoice prefix (2-char / short code)
    return {
      kodeInvoice: { $regex: `^${escapeRegex(ref)}`, $options: "i" },
    };
  }

  const kode = escapeRegex(outlet.kodeOutlet);
  return {
    $or: [
      { outlet: outlet._id },
      // Bill mobile: _id = `${kodeOutlet}-${user}-${timestamp}`
      { _id: { $regex: `^${kode}-` } },
    ],
  };
};

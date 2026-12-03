import mongoose from "mongoose";

const InventoryRefrensiSchema = new mongoose.Schema(
  {
    sku: {
      type: String,
      required: true,
    },
    isDisabled: {
      type: Boolean,
      default: false,
    },
    quantity: {
      type: Number,
      required: true,
      default: 0,
    },
    RpHargaDasar: {//harga retail
      type: mongoose.Schema.Types.Decimal128,
      required: true,
    },
    RpHargaLowest: {//harga dealer (floor / refrensi paling bawah)
      type: mongoose.Schema.Types.Decimal128,
      default: 0,
    },
    barcodeItem: {
      type: String,
    },
    description: {
      type: String,
      required: true,
    },
    brand: {
      type: String,
    },
    terjual: {
      type: Number,
      default: 0,
    },
    /** Terakhir qty diisi dari NAV (cache list stateless). */
    navStockSyncedAt: {
      type: Date,
    },
    outlet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Outlet",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

// SKU unik per outlet (bukan global)
InventoryRefrensiSchema.index({ sku: 1, outlet: 1 }, { unique: true });
// List mobile stateless: filter qty > 0 per outlet
InventoryRefrensiSchema.index({ outlet: 1, quantity: -1, updatedAt: -1 });

const InventoryRefrensi = mongoose.model(
  "InventoryRefrensi",
  InventoryRefrensiSchema,
);

export default InventoryRefrensi;

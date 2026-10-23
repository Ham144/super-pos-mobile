import mongoose from "mongoose";

const purcahseOrderSchema = new mongoose.Schema(
  {
    Erp: {
      type: String,
      required: true,
    },
    /** Multi-tenant: PO milik outlet (wajib untuk list/filter). Legacy null = global lama. */
    outlet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Outlet",
      index: true,
      default: null,
    },
    plat: String,
    dipenuhiOleh: String, //User.username aja
    dibuatOleh: String, //User.username aja
    items: [
      {
        sku: String,
        barcodeItem: String,
        request: {
          type: Number,
          required: true,
          default: 0,
        },
        received: {
          type: Number,
          default: 0,
        },
        keterangan: {
          type: String,
        },
        tanggalTerpenuhi: {
          type: Date,
        },
      },
    ],
  },
  { timestamps: true }
);

// Unik per outlet (bukan global Erp)
purcahseOrderSchema.index({ Erp: 1, outlet: 1 }, { unique: true });

const purchaseOrder = mongoose.model("PurchaseOrder", purcahseOrderSchema);
export default purchaseOrder;

import mongoose from "mongoose";

const externalProductReferenceSchema = new mongoose.Schema(
  {
    outlet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Outlet",
      required: true,
      unique: true,
    },
    method: {
      type: String,
      default: "GET",
      enum: ["GET"],
    },
    /** Base URL sumber — boleh berisi organization=ril; jangan strip query org */
    url: {
      type: String,
      required: true,
      trim: true,
    },
    /** Filter teks API sumber; kosong = searchKey= (katalog penuh per organization) */
    searchKey: {
      type: String,
      default: "",
      trim: true,
    },
    pageLimit: {
      type: Number,
      default: 1000,
    },
    x_api_key: {
      type: String,
      default: "",
    },
    lastSyncedAt: {
      type: Date,
    },
    lastSyncSummary: {
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);

const ExternalProductReference = mongoose.model(
  "ExternalProductReference",
  externalProductReferenceSchema,
);

export default ExternalProductReference;

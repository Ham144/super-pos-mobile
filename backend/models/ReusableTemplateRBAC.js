import mongoose from "mongoose";

/**
 * Access Profile (IAM) — profil akses reusable / shared.
 * blockedAccess = deny-list path web + prefix API (User.blockedAccess / authorize.js).
 * Dibuat & dikelola user; tidak ada seed default.
 */
const reusableTemplateRBACSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    /** Role login yang disarankan saat apply (KASIR / ADMIN / MANAGER…) — bukan SPG */
    suggestedRoleName: {
      type: String,
      default: "",
    },
    blockedAccess: {
      type: [String],
      default: [],
    },
    /** Legacy field — Access Profile user selalu editable/deletable */
    isSystem: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

const ReusableTemplateRBAC = mongoose.model(
  "ReusableTemplateRBAC",
  reusableTemplateRBACSchema,
);

export default ReusableTemplateRBAC;

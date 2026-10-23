import UserRefrensi from "../models/User.model.js";
import { noAuthOriginalUrl } from "./authenticate.js";
import {
  hasOutletAccess,
  repairCurrentOutletIfNeeded,
} from "../utils/outletAccess.js";

const AUTH_USER_FIELDS =
  "_id username roleName blockedAccess currentOutlet isDisabled";

const normalizeUrl = (url) =>
  url.split("?")[0].replace(/\/$/, "").toLowerCase();

const skipOutletAccessCheck = (url) => {
  const path = normalizeUrl(url);
  return (
    path === "/api/v1/auth/logout" ||
    path === "/api/v1/auth/getuserinfo" ||
    path === "/api/v1/auth/getuserinfocomplete" ||
    path === "/api/v1/outlet/simple-outlet-list" ||
    path.startsWith("/api/v1/outlet/switch-outlet/")
  );
};

const authorize = async (req, res, next) => {
  if (noAuthOriginalUrl?.includes(req?.originalUrl)) {
    return next();
  }

  try {
    if (!req?.userId) {
      return res.status(403).json({
        message: "Anda Tidak ditemukan di Database, coba login ulang",
        code: "USER_NOT_FOUND",
      });
    }

    const userDB = await UserRefrensi.findById(req.userId).select(
      AUTH_USER_FIELDS,
    );
    if (!userDB) {
      return res.status(403).json({
        message: "Anda Tidak ditemukan di Database, coba login ulang",
        code: "USER_NOT_FOUND",
      });
    }
    req.userDB = userDB;

    if (userDB.isDisabled) {
      return res.status(403).json({ message: "Akun anda telah dinonaktifkan" });
    }

    const allowWithoutOutlet = skipOutletAccessCheck(req.originalUrl);

    if (!allowWithoutOutlet) {
      // Auto-repair: missing / revoked currentOutlet → first outlet in kasirList
      if (
        !userDB.currentOutlet ||
        !(await hasOutletAccess(userDB._id, userDB.currentOutlet))
      ) {
        await repairCurrentOutletIfNeeded(userDB);
      }

      if (!userDB.currentOutlet) {
        return res.status(403).json({
          message:
            "Akun belum terhubung ke outlet. Assign user ke kasirList outlet dulu.",
          code: "OUTLET_REQUIRED",
        });
      }
        
      const allowed = await hasOutletAccess(userDB._id, userDB.currentOutlet);
      if (!allowed) {
        return res.status(403).json({
          message: "Anda tidak memiliki akses ke outlet ini",
          code: "OUTLET_ACCESS_REVOKED",
        });
      }
    }

    const normalizedRequestUrl = normalizeUrl(req.originalUrl);
    const matchedBlock = (userDB.blockedAccess || []).find((blockedPath) =>
      normalizedRequestUrl.startsWith(normalizeUrl(blockedPath)),
    );

    if (matchedBlock) {
      return res.status(403).json({
        message: `Anda tidak diizinkan oleh administrator IT melakukan tindakan barusan. Minta buka block ${matchedBlock}`,
        code: "ACCESS_BLOCKED",
        blockedPath: matchedBlock,
      });
    }

    next();
  } catch (error) {
    console.log("authorized endpoint failed : ", req.originalUrl);
    return res
      .status(500)
      .json({ message: "authorized endpoint failed ", error });
  }
};

export default authorize;

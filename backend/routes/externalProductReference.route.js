import { Router } from "express";
import {
  getExternalProductConfigByOutlet,
  saveExternalProductConfigByOutlet,
  deleteExternalProductConfigByOutlet,
  syncExternalProductByOutlet,
  clearOutletInventory,
} from "../controllers/externalProductReference.controller.js";

const router = Router();

router.get("/outlet/:outletId", getExternalProductConfigByOutlet);
router.put("/outlet/:outletId", saveExternalProductConfigByOutlet);
router.delete("/outlet/:outletId", deleteExternalProductConfigByOutlet);
router.post("/outlet/:outletId/sync", syncExternalProductByOutlet);
router.post("/outlet/:outletId/clear-inventory", clearOutletInventory);

export default router;
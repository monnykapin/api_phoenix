const express = require("express");
const router = express.Router();
const requireRole = require("../middleware/require-role");
const {
  browse,
  startScan,
  getScan,
  stopScan,
} = require("../controllers/poster");

router.use(requireRole("Admin", "media"));
router.get("/browse", browse);
router.route("/scan").get(getScan).post(startScan);
router.post("/scan/stop", stopScan);

module.exports = router;

const express = require("express");
const router = express.Router();

const {
  getAllItems,
  createTask,
  getTask,
  deleteTask,
  updateTask,
  createTaskBulk,
} = require("../controllers/task");

router.route("/").get(getAllItems).post(createTask);
// "/bulk" must be registered before "/:id" or the param route shadows it.
router.route("/bulk").post(createTaskBulk);
router.route("/:id").get(getTask).delete(deleteTask).patch(updateTask);

module.exports = router;

// const express = require("express");
// const {
//   allMessages,
//   sendMessage,
// } = require("../controllers/messageControllers");
// const { protect } = require("../middleware/authMiddleware");

// //console.log("typeof protect is:", typeof protect); // 🔍 Add this

// const router = express.Router();

// router.route("/:chatId").get(protect, allMessages);
// router.route("/").post(protect, sendMessage);

// module.exports = router;

const express = require("express");
const {
  allMessages,
  sendMessage,
  uploadMessageFile, // ✅ Add this
} = require("../controllers/messageControllers");

const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware"); // ✅ multer middleware

const router = express.Router();

// Existing Routes
router.route("/:chatId").get(protect, allMessages);
router.route("/").post(protect, sendMessage);

// ✅ New Route: Upload image/video/file message
router.post("/upload", protect, upload.single("file"), uploadMessageFile);

module.exports = router;

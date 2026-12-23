const express = require("express");
const cors = require("cors");
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, ".env"),
});

const enquiryRoutes = require("./routes/enquiryRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const followUpRoutes = require("./routes/followUpRoutes");
const authRoutes = require("./routes/authRoutes");
const authenticateToken = require("./middleware/authMiddleware");

const app = express();
const PORT = process.env.PORT || 3000;

// MIDDLEWARE
app.use(
  cors({
    origin: ["http://localhost:5173", process.env.FRONTEND_URL].filter(Boolean),
  }),
);

app.use(express.json());

// PUBLIC ROUTES
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: " SandBox Institute Manager Backend is running.",
  });
});

app.use("/api/auth", authRoutes);

// PROTECTED ROUTES
app.use("/api/enquiries", authenticateToken, enquiryRoutes);
app.use("/api/payments", authenticateToken, paymentRoutes);
app.use("/api/follow-ups", authenticateToken, followUpRoutes);

// START SERVER
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

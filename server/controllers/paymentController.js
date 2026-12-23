const { callGoogleScript } = require("../services/googleSheetsService");

// ADD PAYMENT
async function addPayment(req, res) {
  try {
    const result = await callGoogleScript("addPayment", req.body);

    res.status(201).json({
      success: true,
      result,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
}

module.exports = {
  addPayment,
};

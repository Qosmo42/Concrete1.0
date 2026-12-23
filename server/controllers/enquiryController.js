const { callGoogleScript } = require("../services/googleSheetsService");

// GET ALL DATA
async function getAllData(req, res) {
  try {
    const data = await callGoogleScript("getAll");

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
}

// CREATE ENQUIRY
async function createEnquiry(req, res) {
  try {
    const result = await callGoogleScript("createEnquiry", req.body);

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

// UPDATE ENQUIRY
async function updateEnquiry(req, res) {
  try {
    const { studentId } = req.params;
    const { employeeId, updates } = req.body;

    const result = await callGoogleScript("updateEnquiry", {
      studentId,
      employeeId,
      updates,
    });

    res.json({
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

// DELETE ENQUIRY (SOFT DELETE)
async function deleteEnquiry(req, res) {
  try {
    const { studentId } = req.params;
    const { employeeId } = req.body;

    const result = await callGoogleScript("deleteEnquiry", {
      studentId,
      employeeId,
    });

    res.json({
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
  getAllData,
  createEnquiry,
  updateEnquiry,
  deleteEnquiry,
};

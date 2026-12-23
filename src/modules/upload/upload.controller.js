import { uploadImageToImgbb } from "./upload.service.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export const uploadImage = asyncHandler(async (req, res) => {
  const { image, name } = req.body || {};
  const uploaded = await uploadImageToImgbb(image, name);
  sendData(res, uploaded, "Image uploaded to ImgBB", 201);
});

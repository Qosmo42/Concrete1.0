import { Batch } from "../batch/batch.model.js";
import { askGemini, hasGeminiKey } from "../../config/gemini.js";

function formatBatch(batch, index) {
  return `${index + 1}. ${batch.title} | crop: ${batch.cropName} | district: ${batch.district} | harvest: ${batch.harvestDate.toISOString().slice(0, 10)} | price: ${batch.pricePerKg} BDT/kg | available: ${batch.availableKg} kg | farm: ${batch.farmName} | id: ${batch._id}`;
}

async function liveContext() {
  const batches = await Batch.find({ status: "open", availableKg: { $gt: 0 } })
    .sort({ harvestDate: 1 })
    .limit(12)
    .lean();
  return { batches, text: batches.map(formatBatch).join("\n") || "No open batches right now." };
}

function localGroundedAnswer(question, batches) {
  if (!batches.length) {
    return "There are no open harvest batches right now. Please check /batches again soon — new batches are added every season.";
  }
  const query = question.toLowerCase();
  const matched = batches.filter((batch) => {
    const haystack = `${batch.title} ${batch.cropName} ${batch.district} ${batch.farmName}`.toLowerCase();
    return query.split(/\s+/).some((word) => word.length > 2 && haystack.includes(word));
  });
  const picks = (matched.length ? matched : batches).slice(0, 3);

  const lines = picks.map(
    (batch) =>
      `• ${batch.title} in ${batch.district} — ${batch.pricePerKg} BDT/kg, ${batch.availableKg} kg left, harvest ${batch.harvestDate.toISOString().slice(0, 10)}.`,
  );
  return `Here is what is currently open on KrishiHaat:\n${lines.join("\n")}\n\nOpen a batch from /batches to pre-order in kilograms. (Live local recommendations — add a Gemini key for richer answers.)`;
}

export async function harvestAssistant(question) {
  const { batches, text } = await liveContext();

  if (!hasGeminiKey()) {
    return { answer: localGroundedAnswer(question, batches), suggestions: batches.slice(0, 3), mode: "local" };
  }

  const answer = await askGemini(question, text);
  return { answer, suggestions: batches.slice(0, 3), mode: "gemini" };
}

export async function writeBatchDescription({ crop, district, keywords }) {
  const prompt = `Write a short, attractive marketplace description (2-3 sentences, under 60 words) for a harvest batch of ${crop} grown in ${district}. Focus on quality, freshness and packing. Keywords: ${keywords || "fresh, farm direct"}. Do not invent a price or a farmer name.`;

  if (!hasGeminiKey()) {
    return {
      description: `Fresh ${crop} from the fields of ${district}, packed with care by a verified grower group. Harvested at peak ripeness and reserved for you before it reaches the city. ${keywords ? `Highlights: ${keywords}.` : ""}`,
      mode: "local",
    };
  }

  const description = await askGemini(prompt, "KrishiHaat batch description writer.");
  return { description, mode: "gemini" };
}

export async function storageTips(cropName) {
  const prompt = `Give 3 short storage tips and 1 simple recipe idea for ${cropName}, in plain language, under 80 words.`;
  if (!hasGeminiKey()) {
    return {
      tips: `Keep ${cropName} in a cool, shaded place and avoid washing until just before use. Store ripe produce in the refrigerator and consume within a few days. Simple idea: slice, add a pinch of salt and enjoy fresh with rice.`,
      mode: "local",
    };
  }
  const tips = await askGemini(prompt, `Crop: ${cropName}`);
  return { tips, mode: "gemini" };
}

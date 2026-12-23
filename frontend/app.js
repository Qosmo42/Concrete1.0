const $ = (id) => document.getElementById(id);
const scenarioNames = {
  arp_identity_change: "Changement d'identité ARP",
  unexpected_dhcp_server: "Serveur DHCP inattendu",
  dns_resolver_change: "Changement de résolveur DNS",
  unknown_wifi_access_point: "Point d'accès Wi-Fi inconnu",
  certificate_validation_failure: "Échec de validation TLS",
  llmnr_nbns_mdns_anomaly: "Anomalie de résolution locale",
  smb_relay_indicator: "Indicateur de relais SMB",
  bgp_route_anomaly: "Anomalie de route BGP",
  unauthorized_traffic_exposure: "Exposition de trafic",
  session_integrity_anomaly: "Intégrité de session"
};
const pct = (v) => (Number(v) * 100).toFixed(1) + "%";

async function loadOverview() {
  const [health, evaluation, model] = await Promise.all([
    fetch("/health").then((r) => { if (!r.ok) throw new Error("API indisponible"); return r.json(); }),
    fetch("/api/v1/ai/evaluation-synthetic").then((r) => { if (!r.ok) throw new Error("Évaluation indisponible"); return r.json(); }),
    fetch("/api/v1/ai/research-model").then((r) => { if (!r.ok) throw new Error("Fiche du modèle indisponible"); return r.json(); })
  ]);
  $("api-status").textContent = health.status === "ok" ? "API disponible" : "API indisponible";
  document.querySelector(".status-dot").classList.toggle("ok", health.status === "ok");
  $("sample-count").textContent = evaluation.sample_count;
  $("accuracy").textContent = pct(evaluation.accuracy);
  $("recall").textContent = pct(evaluation.recall);
  $("specificity").textContent = pct(evaluation.specificity);
  $("model-status").textContent = model.status === "implemented_waiting_for_authorized_dataset"
    ? "Code du modèle disponible — entraînement sur un jeu de données terrain autorisé encore en attente."
    : "État du modèle : " + model.status;
  $("model-features").replaceChildren();
  for (const feature of model.input_features) {
    const li = document.createElement("li");
    li.textContent = feature.replaceAll("_", " ");
    $("model-features").append(li);
  }

  $("scenario-rows").replaceChildren();
  for (const item of evaluation.by_scenario) {
    const tr = document.createElement("tr");
    const values = [
      scenarioNames[item.scenario] || item.scenario,
      item.sample_count,
      pct(item.precision),
      pct(item.recall),
      pct(item.f1_score)
    ];
    for (const value of values) {
      const td = document.createElement("td");
      td.textContent = String(value);
      tr.append(td);
    }
    $("scenario-rows").append(tr);
  }
}

function showAnalysis(result) {
  $("empty-result").hidden = true;
  $("analysis-result").hidden = false;
  $("result-score").textContent = pct(result.anomaly_score);
  $("result-status").textContent = result.status.replaceAll("_", " ");
  $("result-summary").textContent = result.reasons.join(" ");
  $("breakdown").replaceChildren();
  for (const item of result.score_breakdown) {
    const row = document.createElement("div");
    row.className = "breakdown-row";
    const label = document.createElement("span");
    label.textContent = item.name.replaceAll("_", " ");
    const value = document.createElement("span");
    value.textContent = pct(item.contribution);
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("i");
    fill.style.width = pct(item.contribution);
    bar.append(fill);
    row.append(label, value, bar);
    $("breakdown").append(row);
  }
  $("limitations").replaceChildren();
  for (const item of result.limitations) {
    const li = document.createElement("li");
    li.textContent = item;
    $("limitations").append(li);
  }
}

$("analysis-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("analysis-error").hidden = true;
  $("analyze-button").disabled = true;
  $("analyze-button").textContent = "Analyse en cours…";
  const payload = {
    scenario: $("scenario").value,
    asset_id: $("asset-id").value,
    source_is_authorized: true,
    trusted_baseline_available: true,
    deviation_score: Number($("deviation").value),
    baseline_sample_count: Number($("baseline").value),
    corroborating_signal_count: Number($("corroboration").value),
    repeated_observations: Number($("repeats").value)
  };
  try {
    const response = await fetch("/api/v1/ai/analyze-synthetic", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload)
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.detail || "L'analyse a été refusée.");
    showAnalysis(body);
  } catch (error) {
    $("analysis-error").textContent = error.message || "Erreur de connexion à l'API.";
    $("analysis-error").hidden = false;
  } finally {
    $("analyze-button").disabled = false;
    $("analyze-button").textContent = "Analyser l'exemple";
  }
});

$("refresh-button").addEventListener("click", () => {
  loadOverview().catch((error) => {
    $("api-status").textContent = error.message;
    document.querySelector(".status-dot").classList.remove("ok");
  });
});

loadOverview().catch((error) => {
  $("api-status").textContent = error.message;
  document.querySelector(".status-dot").classList.remove("ok");
  $("scenario-rows").innerHTML = '<tr><td colspan="5">Impossible de charger les résultats.</td></tr>';
});

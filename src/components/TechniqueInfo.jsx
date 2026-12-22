const metricLabels = [
  { key: "brightness", label: "Brightness", unit: "percent" },
  { key: "contrast", label: "Contrast", unit: "percent" },
  { key: "saturation", label: "Color spread", unit: "percent" },
  { key: "sharpness", label: "Edge sharpness proxy", unit: "variance" },
];

function formatMetric(value, unit) {
  if (unit === "variance") return Math.round(value).toLocaleString();
  return `${Math.round(value * 100)}%`;
}

function describeChanges(metrics) {
  return metricLabels.map(({ key, label, unit }) => {
    const original = metrics.original[key];
    const enhanced = metrics.enhanced[key];
    const delta = enhanced - original;

    if (unit === "variance") {
      const direction = delta > 0 ? "increased" : delta < 0 ? "decreased" : "was unchanged";
      return `${label} ${direction} (${formatMetric(original, unit)} to ${formatMetric(enhanced, unit)})`;
    }

    const points = Math.round(Math.abs(delta) * 100);
    const direction = delta > 0 ? "increased" : delta < 0 ? "decreased" : "was unchanged";
    return `${label} ${direction}${points ? ` by ${points} percentage points` : ""}`;
  }).join("; ");
}

export default function TechniqueInfo({
  dataset,
  profile,
  metrics,
  recordedObservation,
  outputSrc,
  fileName,
}) {
  return (
    <section className="technique panel">
      <div className="technique-title">
        <div>
          <span className="eyebrow">ENHANCEMENT PROFILE</span>
          <h2>Technique notes</h2>
        </div>
        <span className="profile-chip">{profile.shortName}</span>
      </div>
      <label className="field-label" htmlFor="profile-select">Technique selection</label>
      <select
        className="profile-select"
        id="profile-select"
        onChange={(event) => dataset.onProfileChange(event.target.value)}
        value={profile.id}
      >
        {dataset.profiles.map((item) => (
          <option key={item.id} value={item.id}>{item.name}</option>
        ))}
      </select>

      <div className="note-block">
        <h3>What it does</h3>
        <p>{profile.description}</p>
      </div>
      <div className="note-block">
        <h3>Why this technique</h3>
        <p>{profile.reason}</p>
      </div>
      <div className="note-block observation">
        <h3>{recordedObservation ? "Recorded observation" : "Measured outcome"}</h3>
        {recordedObservation && <p>{recordedObservation}</p>}
        {metrics ? (
          <>
            <p>{describeChanges(metrics)}.</p>
            <p className="metric-footnote">
              Edge sharpness is Laplacian variance, a detail proxy that can also rise with noise. Metrics do not prove improved visibility; confirm color realism and object visibility in the comparison.
            </p>
          </>
        ) : (
          <p>Measurements and an image-specific observation will appear after an image is loaded.</p>
        )}
      </div>

      {metrics && (
        <div className="metrics">
          <div className="metrics-heading">
            <h3>Image measurements</h3>
            <span>Original → enhanced</span>
          </div>
          {metricLabels.map(({ key, label, unit }) => (
            <div className="metric-row" key={key}>
              <span>{label}</span>
              <strong>{formatMetric(metrics.original[key], unit)}</strong>
              <span aria-hidden="true">→</span>
              <strong>{formatMetric(metrics.enhanced[key], unit)}</strong>
            </div>
          ))}
          <p className="metric-footnote">
            Brightness is mean luminance, contrast is luminance standard deviation, and color spread is mean RGB range. These statistics are comparison aids, not perceptual-quality scores.
          </p>
        </div>
      )}

      {outputSrc && (
        <a
          className="download-button"
          download={`${fileName.replace(/\.[^.]+$/, "")}-enhanced.jpg`}
          href={outputSrc}
        >
          Download enhanced image <span aria-hidden="true">↓</span>
        </a>
      )}
    </section>
  );
}

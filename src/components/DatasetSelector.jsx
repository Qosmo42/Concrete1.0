export default function DatasetSelector({ datasets, selectedId, onSelect }) {
  return (
    <div className="dataset-grid" role="group" aria-label="Choose a dataset">
      {datasets.map((dataset) => (
        <button
          aria-pressed={selectedId === dataset.id}
          className={`dataset-card ${selectedId === dataset.id ? "is-selected" : ""}`}
          key={dataset.id}
          onClick={() => onSelect(dataset.id)}
          type="button"
        >
          <span className="dataset-number">DATASET {dataset.number}</span>
          <span className="dataset-name">{dataset.name}</span>
          <span className="dataset-fullname">{dataset.fullName}</span>
        </button>
      ))}
    </div>
  );
}

export default function ImageViewer({
  dataset,
  images,
  isSampleLoading,
  selectedIndex,
  onSelectImage,
  onUpload,
}) {
  const selectedImage = images[selectedIndex];

  return (
    <section className="image-controls panel">
      <div>
        <span className="eyebrow">IMAGE LIBRARY</span>
        <h2>Select a frame</h2>
        <p className="muted">{dataset.description}</p>
        <div className="issue-prompt" aria-label="Visual issues to inspect">
          <span className="field-label">Visual issues to inspect</span>
          <ul className="issue-tags">
            {dataset.knownProblems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <p>These are inspection prompts, not confirmed findings for every image.</p>
        </div>
      </div>
      <div className="control-row">
        <label className="field-label" htmlFor="image-select">Image</label>
        <select
          disabled={!images.length}
          id="image-select"
          onChange={(event) => onSelectImage(Number(event.target.value))}
          value={images.length ? selectedIndex : ""}
        >
          {!images.length && (
            <option value="">
              {isSampleLoading ? "Loading sample images…" : "No bundled samples available"}
            </option>
          )}
          {images.map((image, index) => (
            <option key={`${image.name}-${index}`} value={index}>
              {image.name}
            </option>
          ))}
        </select>
        <label
          aria-disabled={isSampleLoading}
          className="upload-button"
          htmlFor="image-upload"
        >
          <span aria-hidden="true">＋</span> Add images
        </label>
        <input
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="visually-hidden"
          id="image-upload"
          multiple
          onChange={onUpload}
          disabled={isSampleLoading}
          type="file"
        />
      </div>
      <div className="library-footer">
        <span>{images.length} {images.length === 1 ? "image" : "images"} loaded</span>
        <a href={dataset.source} rel="noreferrer" target="_blank">
          Dataset source ↗
        </a>
      </div>
      {selectedImage?.source && (
        <div className="sample-attribution">
          Sample image: {selectedImage.sourcePath || selectedImage.name}{" "}
          <a href={selectedImage.source} rel="noreferrer" target="_blank">
            Source ↗
          </a>
        </div>
      )}
    </section>
  );
}

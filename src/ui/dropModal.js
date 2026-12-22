/**
 * Native `<dialog>` loader modal supporting drag-and-drop & file pickers for
 * `.dawproject`, master audio, optional extra stems, optional `patch.json`,
 * plus 1-click Built-In Demo loading.
 */

export function createDropModal({ onExtractFiles, onLoadDemo }) {
  const dialog = document.getElementById('load-dialog');
  const dropZone = document.getElementById('drop-zone');
  const inputDaw = document.getElementById('input-daw');
  const inputMaster = document.getElementById('input-master');
  const inputStems = document.getElementById('input-stems');
  const inputPatch = document.getElementById('input-patch');
  const chkWaves = document.getElementById('chk-include-waves');

  const statusDaw = document.getElementById('status-daw');
  const statusMaster = document.getElementById('status-master');
  const statusStems = document.getElementById('status-stems');
  const statusPatch = document.getElementById('status-patch');

  const btnExtract = document.getElementById('btn-dialog-extract');
  const btnDemo = document.getElementById('btn-dialog-demo');
  const progressWrap = document.getElementById('extract-progress-wrap');
  const progressBar = document.getElementById('extract-progress');
  const progressText = document.getElementById('extract-status');

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) dialog.close();
    });
  }

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });

  const state = {
    dawFile: null,
    masterFile: null,
    stemFiles: [],
    patchFile: null,
  };

  function syncLabels() {
    statusDaw.textContent = state.dawFile ? `Selected: ${state.dawFile.name}` : 'Optional — enables MIDI, drums, automation & markers';
    statusMaster.textContent = state.masterFile ? `Selected: ${state.masterFile.name}` : 'Required for audio playback & 16-band FFT';
    statusStems.textContent =
      state.stemFiles.length > 0
        ? `Selected: ${state.stemFiles.map((f) => f.name).join(', ')}`
        : 'e.g. bounced vocals.wav for live oscilloscope';
    statusPatch.textContent = state.patchFile ? `Selected: ${state.patchFile.name}` : 'Restore a saved patch.json';

    btnExtract.disabled = !state.masterFile && !state.dawFile;
  }

  function assignFiles(fileList) {
    for (const file of fileList) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.dawproject') || lower.endsWith('.zip')) {
        state.dawFile = file;
      } else if (lower.endsWith('.json')) {
        state.patchFile = file;
      } else if (/\.(wav|mp3|flac|ogg|m4a)$/.test(lower) || file.type.startsWith('audio/')) {
        if (!state.masterFile) state.masterFile = file;
        else state.stemFiles.push(file);
      }
    }
    syncLabels();
  }

  inputDaw.addEventListener('change', () => {
    state.dawFile = inputDaw.files?.[0] || null;
    syncLabels();
  });
  inputMaster.addEventListener('change', () => {
    state.masterFile = inputMaster.files?.[0] || null;
    syncLabels();
  });
  inputStems.addEventListener('change', () => {
    state.stemFiles = Array.from(inputStems.files || []);
    syncLabels();
  });
  inputPatch.addEventListener('change', () => {
    state.patchFile = inputPatch.files?.[0] || null;
    syncLabels();
  });

  ['dragenter', 'dragover'].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add('is-dragover');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
    });
  });
  dropZone.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files?.length) {
      assignFiles(e.dataTransfer.files);
    }
  });

  function setProgress(pct, label) {
    progressWrap.hidden = false;
    progressBar.value = Math.max(0, Math.min(100, pct));
    progressBar.textContent = `${Math.round(pct)}%`;
    progressText.textContent = label;
  }

  function resetProgress() {
    progressWrap.hidden = true;
    progressBar.value = 0;
    progressText.textContent = 'Ready';
  }

  btnExtract.addEventListener('click', async () => {
    btnExtract.disabled = true;
    btnDemo.disabled = true;
    try {
      await onExtractFiles({
        dawFile: state.dawFile,
        masterFile: state.masterFile,
        stemFiles: state.stemFiles,
        patchFile: state.patchFile,
        includeWaves: chkWaves.checked,
        onProgress: setProgress,
      });
      dialog.close();
      resetProgress();
    } catch (err) {
      setProgress(0, `Error: ${err?.message || err}`);
    } finally {
      btnExtract.disabled = !state.masterFile && !state.dawFile;
      btnDemo.disabled = false;
    }
  });

  btnDemo.addEventListener('click', async () => {
    btnDemo.disabled = true;
    btnExtract.disabled = true;
    try {
      await onLoadDemo({ onProgress: setProgress });
      dialog.close();
      resetProgress();
    } catch (err) {
      setProgress(0, `Error: ${err?.message || err}`);
    } finally {
      btnDemo.disabled = false;
      btnExtract.disabled = !state.masterFile && !state.dawFile;
    }
  });

  return {
    open() {
      resetProgress();
      syncLabels();
      if (!dialog.open) dialog.showModal();
    },
    close() {
      if (dialog.open) dialog.close();
    },
  };
}

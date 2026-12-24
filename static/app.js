const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const uploadStatus = document.getElementById("uploadStatus");
const documentList = document.getElementById("documentList");
const documentScopeSelect = document.getElementById("documentScopeSelect");
const refreshDocsBtn = document.getElementById("refreshDocsBtn");
const providerBadge = document.getElementById("providerBadge");
const indexStatsBadge = document.getElementById("indexStatsBadge");
const chatMessages = document.getElementById("chatMessages");
const askForm = document.getElementById("askForm");
const questionInput = document.getElementById("questionInput");
const topKSelect = document.getElementById("topKSelect");
const askBtn = document.getElementById("askBtn");
const clearChatBtn = document.getElementById("clearChatBtn");

function showUploadStatus(message, type = "info") {
  uploadStatus.textContent = message;
  uploadStatus.className = `status-banner ${type}`;
}

async function fetchHealth() {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return;
    const data = await res.json();
    providerBadge.textContent = `LLM: ${data.llm_provider} (${data.llm_model})`;
    indexStatsBadge.textContent = `${data.total_documents} docs · ${data.total_chunks} chunks`;
  } catch (err) {
    providerBadge.textContent = "Backend unreachable";
  }
}

async function loadDocuments() {
  try {
    const res = await fetch("/api/documents");
    if (!res.ok) return;
    const data = await res.json();

    indexStatsBadge.textContent = `${data.total_documents} docs · ${data.total_chunks} chunks`;

    const previousScope = documentScopeSelect.value;
    documentScopeSelect.innerHTML = "";
    const allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = "All uploaded documents";
    documentScopeSelect.appendChild(allOption);

    documentList.innerHTML = "";
    if (data.documents.length === 0) {
      const emptyItem = document.createElement("li");
      emptyItem.className = "empty-state";
      emptyItem.textContent = "No documents indexed yet.";
      documentList.appendChild(emptyItem);
      return;
    }

    for (const doc of data.documents) {
      const option = document.createElement("option");
      option.value = doc.document_id;
      option.textContent = `${doc.filename} (${doc.chunk_count} chunks)`;
      if (doc.document_id === previousScope) {
        option.selected = true;
      }
      documentScopeSelect.appendChild(option);

      const li = document.createElement("li");
      li.className = "doc-item";

      const meta = document.createElement("div");
      meta.className = "doc-meta";

      const name = document.createElement("div");
      name.className = "doc-name";
      name.textContent = doc.filename;
      name.title = doc.filename;

      const sub = document.createElement("div");
      sub.className = "doc-sub";
      sub.textContent = `${doc.file_type.toUpperCase()} · ${doc.chunk_count} chunks · ID ${doc.document_id}`;

      meta.appendChild(name);
      meta.appendChild(sub);

      const delBtn = document.createElement("button");
      delBtn.className = "btn-delete";
      delBtn.type = "button";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteDocument(doc.document_id, doc.filename));

      li.appendChild(meta);
      li.appendChild(delBtn);
      documentList.appendChild(li);
    }
  } catch (err) {
    showUploadStatus("Failed to load indexed documents.", "error");
  }
}

async function uploadFile(file) {
  if (!file) return;
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith(".pdf") && !lowerName.endsWith(".txt")) {
    showUploadStatus("Only .pdf and .txt files are supported.", "error");
    return;
  }

  const formData = new FormData();
  formData.append("file", file);

  showUploadStatus(`Uploading & indexing "${file.name}" into ChromaDB...`, "info");

  try {
    const res = await fetch("/api/documents/upload", {
      method: "POST",
      body: formData,
    });
    const payload = await res.json();

    if (!res.ok) {
      showUploadStatus(payload.detail || "Upload failed.", "error");
      return;
    }

    showUploadStatus(
      `Indexed "${payload.filename}" (${payload.page_count} section(s), ${payload.chunk_count} chunks).`,
      "success"
    );
    await loadDocuments();
  } catch (err) {
    showUploadStatus(`Upload error: ${err.message}`, "error");
  } finally {
    fileInput.value = "";
  }
}

async function deleteDocument(documentId, filename) {
  try {
    const res = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
      method: "DELETE",
    });
    const payload = await res.json();
    if (!res.ok) {
      showUploadStatus(payload.detail || "Failed to delete document.", "error");
      return;
    }
    showUploadStatus(`Removed "${filename}" (${payload.deleted_chunks} chunks).`, "info");
    await loadDocuments();
  } catch (err) {
    showUploadStatus(`Delete error: ${err.message}`, "error");
  }
}

function appendMessage(role, text, sources = [], metaNote = "") {
  const welcome = chatMessages.querySelector(".welcome-card");
  if (welcome) {
    welcome.remove();
  }

  const wrapper = document.createElement("div");
  wrapper.className = `message message-${role}`;

  const roleEl = document.createElement("div");
  roleEl.className = "message-role";
  roleEl.textContent =
    role === "user"
      ? "You"
      : role === "error"
      ? "Error"
      : metaNote || "RAG Assistant";

  const bodyEl = document.createElement("div");
  bodyEl.className = "message-body";
  bodyEl.textContent = text;

  wrapper.appendChild(roleEl);
  wrapper.appendChild(bodyEl);

  if (sources && sources.length > 0) {
    const sourcesBlock = document.createElement("div");
    sourcesBlock.className = "sources-block";

    const title = document.createElement("div");
    title.className = "sources-title";
    title.textContent = `Source References (${sources.length})`;
    sourcesBlock.appendChild(title);

    const grid = document.createElement("div");
    grid.className = "sources-grid";

    for (const src of sources) {
      const card = document.createElement("div");
      card.className = "source-card";

      const header = document.createElement("div");
      header.className = "source-header";

      const locParts = [src.filename];
      if (src.page !== null && src.page !== undefined) {
        locParts.push(`Page ${src.page}`);
      }
      locParts.push(`Chunk ${src.chunk_index}`);

      const locSpan = document.createElement("span");
      locSpan.textContent = locParts.join(" · ");

      const scoreSpan = document.createElement("span");
      scoreSpan.textContent = src.score !== null && src.score !== undefined ? `Score ${src.score}` : "";

      header.appendChild(locSpan);
      header.appendChild(scoreSpan);

      const excerpt = document.createElement("div");
      excerpt.className = "source-excerpt";
      excerpt.textContent = src.excerpt;

      card.appendChild(header);
      card.appendChild(excerpt);
      grid.appendChild(card);
    }

    sourcesBlock.appendChild(grid);
    wrapper.appendChild(sourcesBlock);
  }

  chatMessages.appendChild(wrapper);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return wrapper;
}

async function submitQuestion(questionText) {
  const question = questionText.trim();
  if (!question) return;

  appendMessage("user", question);
  questionInput.value = "";
  askBtn.disabled = true;
  askBtn.textContent = "Thinking...";

  const pendingEl = appendMessage("assistant", "Searching ChromaDB & generating answer...");

  try {
    const body = {
      question,
      top_k: Number(topKSelect.value),
    };
    if (documentScopeSelect.value) {
      body.document_id = documentScopeSelect.value;
    }

    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await res.json();
    pendingEl.remove();

    if (!res.ok) {
      appendMessage("error", payload.detail || "Failed to generate an answer.");
      return;
    }

    const meta = `RAG Assistant · ${payload.llm_provider} (${payload.llm_model})`;
    appendMessage("assistant", payload.answer, payload.sources || [], meta);
  } catch (err) {
    pendingEl.remove();
    appendMessage("error", `Network error: ${err.message}`);
  } finally {
    askBtn.disabled = false;
    askBtn.textContent = "Ask AI";
    questionInput.focus();
  }
}

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (file) uploadFile(file);
});

dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropZone.classList.remove("dragover");
  const [file] = event.dataTransfer.files;
  if (file) uploadFile(file);
});

refreshDocsBtn.addEventListener("click", () => {
  fetchHealth();
  loadDocuments();
});

askForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitQuestion(questionInput.value);
});

questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submitQuestion(questionInput.value);
  }
});

clearChatBtn.addEventListener("click", () => {
  chatMessages.innerHTML = "";
  const welcome = document.createElement("div");
  welcome.className = "welcome-card";
  welcome.innerHTML = `
    <h3>Chat Cleared</h3>
    <p>Ask a new question about your uploaded documents.</p>
  `;
  chatMessages.appendChild(welcome);
});

document.querySelectorAll(".prompt-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    questionInput.value = chip.textContent;
    questionInput.focus();
  });
});

fetchHealth();
loadDocuments();

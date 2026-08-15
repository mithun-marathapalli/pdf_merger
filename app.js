const { PDFDocument } = PDFLib;

const state = {
  files: [],
  downloadUrl: null,
};

const els = {
  fileInput: document.querySelector("#fileInput"),
  addMoreButton: document.querySelector("#addMoreButton"),
  clearButton: document.querySelector("#clearButton"),
  dropZone: document.querySelector("#dropZone"),
  fileList: document.querySelector("#fileList"),
  emptyState: document.querySelector("#emptyState"),
  mergeButton: document.querySelector("#mergeButton"),
  downloadLink: document.querySelector("#downloadLink"),
  statusText: document.querySelector("#statusText"),
  fileCount: document.querySelector("#fileCount"),
  pageCount: document.querySelector("#pageCount"),
  totalSize: document.querySelector("#totalSize"),
  outputName: document.querySelector("#outputName"),
};

function renderIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function formatSize(bytes) {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

function cleanFileName(value) {
  const trimmed = value.trim() || "combined.pdf";
  const safe = trimmed.replace(/[\\/:*?"<>|]+/g, "-");
  return safe.toLowerCase().endsWith(".pdf") ? safe : `${safe}.pdf`;
}

function revokeDownload() {
  if (state.downloadUrl) {
    URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = null;
  }

  els.downloadLink.classList.add("hidden");
  els.downloadLink.removeAttribute("href");
}

function setStatus(message) {
  els.statusText.textContent = message;
}

function getReadyFiles() {
  return state.files.filter((item) => item.status === "ready");
}

function updateSummary() {
  const totalSize = state.files.reduce((sum, item) => sum + item.file.size, 0);
  const pageCount = state.files.reduce((sum, item) => sum + (item.pageCount || 0), 0);
  const hasBusyFiles = state.files.some((item) => item.status === "loading");
  const hasErroredFiles = state.files.some((item) => item.status === "error");
  const hasReadyFiles = getReadyFiles().length > 0;

  els.fileCount.textContent = state.files.length.toString();
  els.pageCount.textContent = hasBusyFiles ? "..." : pageCount.toString();
  els.totalSize.textContent = formatSize(totalSize);
  els.clearButton.disabled = state.files.length === 0;
  els.mergeButton.disabled = !hasReadyFiles || hasBusyFiles || hasErroredFiles;
  els.emptyState.classList.toggle("hidden", state.files.length > 0);
}

function describeFile(item) {
  if (item.status === "loading") return "Reading pages";
  if (item.status === "error") return item.error || "Unsupported PDF";
  return `${item.pageCount} ${item.pageCount === 1 ? "page" : "pages"}`;
}

function renderList() {
  els.fileList.innerHTML = "";

  state.files.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "file-card";
    li.draggable = item.status !== "loading";
    li.dataset.id = item.id;

    const rank = document.createElement("div");
    rank.className = "file-rank";
    rank.textContent = `${index + 1}`;

    const details = document.createElement("div");
    details.className = "file-details";

    const name = document.createElement("p");
    name.className = "file-name";
    name.title = item.file.name;
    name.textContent = item.file.name;

    const meta = document.createElement("p");
    meta.className = "file-meta";

    const size = document.createElement("span");
    size.textContent = formatSize(item.file.size);

    const status = document.createElement("span");
    status.className = `file-status ${item.status}`;
    status.textContent = describeFile(item);

    meta.append(size, status);
    details.append(name, meta);

    const controls = document.createElement("div");
    controls.className = "file-controls";

    controls.append(
      makeIconButton("grip-vertical", "Drag to reorder", "drag-handle", item.status === "loading"),
      makeControlButton("arrow-up", "Move up", () => moveFile(index, index - 1), index === 0),
      makeControlButton("arrow-down", "Move down", () => moveFile(index, index + 1), index === state.files.length - 1),
      makeControlButton("x", "Remove", () => removeFile(item.id), false),
    );

    li.append(rank, details, controls);
    els.fileList.append(li);
  });

  renderIcons();
  updateSummary();
}

function makeIconButton(icon, label, extraClass = "", disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `icon-button ${extraClass}`.trim();
  button.disabled = disabled;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = `<i data-lucide="${icon}" aria-hidden="true"></i>`;
  return button;
}

function makeControlButton(icon, label, handler, disabled) {
  const button = makeIconButton(icon, label, "", disabled);
  button.addEventListener("click", handler);
  return button;
}

async function addFiles(fileList) {
  const pdfs = Array.from(fileList).filter((file) => {
    return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  });

  if (!pdfs.length) {
    setStatus("Select at least one PDF file.");
    return;
  }

  revokeDownload();

  const items = pdfs.map((file) => ({
    id: crypto.randomUUID(),
    file,
    pageCount: 0,
    status: "loading",
    error: "",
  }));

  state.files.push(...items);
  renderList();
  setStatus(`Added ${pdfs.length} ${pdfs.length === 1 ? "PDF" : "PDFs"}.`);

  await Promise.all(items.map(readPageCount));
  renderList();
  els.fileInput.value = "";

  if (items.some((item) => item.status === "error")) {
    setStatus("Remove unreadable PDFs before merging.");
  }
}

async function readPageCount(item) {
  try {
    const bytes = await item.file.arrayBuffer();
    const pdf = await PDFDocument.load(bytes);
    item.pageCount = pdf.getPageCount();
    item.status = "ready";
    item.error = "";
  } catch (error) {
    item.status = "error";
    item.error = "Cannot read this PDF";
  }
}

function moveFile(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= state.files.length) return;
  revokeDownload();
  const [item] = state.files.splice(fromIndex, 1);
  state.files.splice(toIndex, 0, item);
  renderList();
  setStatus("Queue updated.");
}

function removeFile(id) {
  revokeDownload();
  state.files = state.files.filter((item) => item.id !== id);
  renderList();
  setStatus(state.files.length ? "PDF removed." : "Ready");
}

function clearFiles() {
  revokeDownload();
  state.files = [];
  els.fileInput.value = "";
  renderList();
  setStatus("Ready");
}

async function mergePdfs() {
  const readyFiles = getReadyFiles();
  if (!readyFiles.length) {
    setStatus("Select at least one readable PDF.");
    return;
  }

  revokeDownload();
  els.mergeButton.disabled = true;
  setStatus("Merging PDFs...");

  try {
    const mergedPdf = await PDFDocument.create();

    for (const item of readyFiles) {
      const bytes = await item.file.arrayBuffer();
      const sourcePdf = await PDFDocument.load(bytes);
      const pageIndexes = sourcePdf.getPageIndices();
      const pages = await mergedPdf.copyPages(sourcePdf, pageIndexes);
      pages.forEach((page) => mergedPdf.addPage(page));
    }

    const mergedBytes = await mergedPdf.save();
    const blob = new Blob([mergedBytes], { type: "application/pdf" });
    const fileName = cleanFileName(els.outputName.value);

    state.downloadUrl = URL.createObjectURL(blob);
    els.downloadLink.href = state.downloadUrl;
    els.downloadLink.download = fileName;
    els.downloadLink.classList.remove("hidden");
    els.outputName.value = fileName;

    setStatus(`Merged ${readyFiles.length} ${readyFiles.length === 1 ? "PDF" : "PDFs"} into ${formatSize(blob.size)}.`);
  } catch (error) {
    setStatus("Merge failed. Remove protected or damaged PDFs and try again.");
  } finally {
    updateSummary();
  }
}

function getDropAfterElement(container, y) {
  const candidates = [...container.querySelectorAll(".file-card:not(.dragging)")];

  return candidates.reduce(
    (closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;

      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }

      return closest;
    },
    { offset: Number.NEGATIVE_INFINITY, element: null },
  ).element;
}

function setupDragSorting() {
  els.fileList.addEventListener("dragstart", (event) => {
    const card = event.target.closest(".file-card");
    if (!card) return;
    card.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
  });

  els.fileList.addEventListener("dragover", (event) => {
    event.preventDefault();
    const dragging = els.fileList.querySelector(".dragging");
    if (!dragging) return;
    const afterElement = getDropAfterElement(els.fileList, event.clientY);
    if (afterElement) {
      els.fileList.insertBefore(dragging, afterElement);
    } else {
      els.fileList.appendChild(dragging);
    }
  });

  els.fileList.addEventListener("dragend", () => {
    const cardOrder = [...els.fileList.querySelectorAll(".file-card")].map((card) => card.dataset.id);
    state.files.sort((a, b) => cardOrder.indexOf(a.id) - cardOrder.indexOf(b.id));
    revokeDownload();
    renderList();
    setStatus("Queue updated.");
  });

  els.fileList.addEventListener("drop", (event) => {
    event.preventDefault();
  });
}

function setupDropZone() {
  ["dragenter", "dragover"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.remove("drag-over");
    });
  });

  els.dropZone.addEventListener("drop", (event) => {
    addFiles(event.dataTransfer.files);
  });
}

els.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
els.addMoreButton.addEventListener("click", () => els.fileInput.click());
els.clearButton.addEventListener("click", clearFiles);
els.mergeButton.addEventListener("click", mergePdfs);
els.outputName.addEventListener("input", revokeDownload);

setupDropZone();
setupDragSorting();
renderList();
renderIcons();

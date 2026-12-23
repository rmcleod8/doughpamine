import { box, button, byId, details, el } from "../dom";
import { bytes } from "../validator";
import { checkPhoto } from "./photo";
export function setupScanner(accept: (text: string) => boolean) {
  const scanCamera = byId<HTMLInputElement>("scan-camera");
  const scanFiles = byId<HTMLInputElement>("scan-files");
  const scanPreview = byId("scan-preview");
  const scanExtract = byId<HTMLButtonElement>("scan-extract");
  const scanCancel = byId<HTMLButtonElement>("scan-cancel");
  const scanStatus = byId("scan-status");
  const scanResult = byId("scan-result");
  const scanText = byId<HTMLTextAreaElement>("scan-text");
  const scanUse = byId<HTMLButtonElement>("scan-use");
  let photos: { file: File; turns: number; url: string }[] = [];
  let selection = 0;
  let scanController: AbortController | undefined;
  function stopScan() {
    scanController?.abort();
    scanController = undefined;
    scanCancel.hidden = true;
    scanExtract.disabled = !photos.length;
  }
  function clearResult() {
    stopScan();
    scanText.value = "";
    byId("scan-raw").textContent = "";
    scanResult.hidden = true;
  }
  async function setPhotos(files: File[]) {
    const version = ++selection;
    stopScan();
    scanCamera.value = scanFiles.value = "";
    if (!files.length) return;
    try {
      if (photos.length + files.length > 3)
        throw Error("Choose no more than 3 photos.");
      scanExtract.disabled = true;
      for (const file of files) await checkPhoto(file);
      if (version !== selection) return;
      photos.push(
        ...files.map((file) => ({
          file,
          turns: 0,
          url: URL.createObjectURL(file),
        })),
      );
      scanStatus.textContent = `${photos.length} photo(s) ready in the order shown.`;
    } catch (err) {
      if (version !== selection) return;
      scanStatus.textContent =
        (err instanceof Error && err.constructor === Error
          ? err.message
          : "Could not read this photo.") +
        " Try a JPEG, screenshot, or Live Text and paste.";
    }
    renderPhotos();
  }
  function renderPhotos() {
    scanExtract.disabled = !photos.length;
    byId("scan-reset").hidden = !photos.length && !scanText.value;
    scanPreview.replaceChildren();
    photos.forEach((photo, index) => {
      const label = `Page ${index + 1}`;
      const image = el("img", "scan-thumbnail turn-" + photo.turns);
      image.src = photo.url;
      image.alt = label;
      const change = (act: () => void, message: string) => {
        ++selection;
        stopScan();
        act();
        renderPhotos();
        scanStatus.textContent = message;
        (scanPreview.querySelector("button") ?? scanFiles).focus();
      };
      const rotate = button(
        "Rotate 90°",
        () =>
          change(() => {
            photo.turns = (photo.turns + 1) % 4;
          }, label + " rotated clockwise."),
        "plain",
        "Rotate 90° clockwise: " + label,
      );
      const earlier = button(
        "Move earlier",
        () =>
          change(() => {
            photos.splice(index - 1, 0, ...photos.splice(index, 1));
          }, label + " moved earlier."),
        "plain",
        "Move earlier: " + label,
      );
      earlier.disabled = !index;
      const remove = button(
        "Remove",
        () =>
          change(() => {
            photos.splice(index, 1);
            URL.revokeObjectURL(photo.url);
          }, label + " removed."),
        "plain",
        "Remove " + label,
      );
      scanPreview.append(
        box(
          "scan-photo",
          label,
          image,
          details(
            "Enlarge " + label,
            Object.assign(el("img", "scan-large turn-" + photo.turns), {
              src: photo.url,
              alt: label,
            }),
          ),
          rotate,
          earlier,
          remove,
        ),
      );
    });
  }
  for (const picker of [scanCamera, scanFiles])
    picker.addEventListener(
      "change",
      () => void setPhotos(Array.from(picker.files ?? [])),
    );
  function reset() {
    ++selection;
    clearResult();
    photos.forEach((photo) => URL.revokeObjectURL(photo.url));
    photos = [];
    renderPhotos();
    scanStatus.textContent = "";
  }
  window.addEventListener("pagehide", reset);
  byId("scan-reset").addEventListener("click", () => {
    if (
      scanText.value &&
      !window.confirm("Clear the scan photos and extracted text?")
    )
      return;
    reset();
    scanStatus.textContent = "Scan cleared.";
    scanFiles.focus();
  });
  scanCancel.addEventListener("click", () => {
    stopScan();
    scanStatus.textContent = "Scan cancelled. Your recipe text is unchanged.";
    scanExtract.focus();
  });
  scanExtract.addEventListener("click", async () => {
    if (!photos.length || scanController) return;
    const controller = new AbortController();
    scanController = controller;
    const timeout = setTimeout(() => {
      if (scanController === controller) {
        stopScan();
        scanStatus.textContent =
          "Reading timed out. Retry with a smaller photo or use Live Text.";
      }
    }, 120000);
    scanExtract.disabled = true;
    scanCancel.hidden = false;
    scanStatus.textContent = "Starting the on-device reader…";
    try {
      const base = document.documentElement.dataset.base!;
      const entry = new URL(base + "assets/ocr/entry.js", location.href).href;
      const { readPhotos } = await import(entry);
      const text = await readPhotos(
        photos.map((p) => p.file),
        photos.map((p) => p.turns),
        new URL(base + "assets/ocr/7.0.0/", location.href).href,
        (message: string) => {
          if (!controller.signal.aborted) scanStatus.textContent = message;
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        if (
          scanText.value !== byId("scan-raw").textContent &&
          !window.confirm("Replace your edited extraction with this scan?")
        ) {
          scanStatus.textContent = "Kept your edited text.";
          return;
        }
        byId("scan-raw").textContent = text;
        scanText.value = text;
        scanResult.hidden = false;
        scanText.focus();
        scanStatus.textContent = text
          ? "Text extracted. Check it against the photo."
          : "No text was found. Try a clearer photo or use Live Text and paste.";
      }
    } catch (error) {
      if (!controller.signal.aborted)
        scanStatus.textContent =
          error instanceof Error && error.message.startsWith("No text found")
            ? error.message
            : "Could not read these photos. Try another image, or use Live Text and paste.";
    } finally {
      clearTimeout(timeout);
      if (scanController === controller) stopScan();
    }
  });
  scanUse.addEventListener("click", () => {
    if (bytes(scanText.value) > 128 * 1024) {
      scanStatus.textContent = "Shorten or split the text to fit 128 KiB.";
      return;
    }
    if (!scanText.value.trim()) {
      scanStatus.textContent =
        "No text to use yet. Edit the extracted text or try another photo.";
      return;
    }
    if (accept(scanText.value)) {
      stopScan();
      scanStatus.textContent =
        "Text is in the recipe form. Review it when you are ready.";
    }
  });
}

// Own the pinned Tesseract 7 worker from construction so even initialization can be cancelled.
export async function readPhotos(
  files: File[],
  turns: number[],
  assetBase: string,
  report: (message: string) => void,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted();
  const worker = new Worker(assetBase + "worker.min.js");
  let rejectJob: ((error: Error) => void) | undefined;
  const abort = () => {
    worker.terminate();
    rejectJob?.(new DOMException("Cancelled", "AbortError"));
  };
  signal.addEventListener("abort", abort, { once: true });
  let page = 0;
  let lastPercent = -1;
  async function job(
    action: string,
    payload: object,
  ): Promise<{ text: string }> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      rejectJob = reject;
      worker.onerror = () => reject(Error("Reader unavailable"));
      worker.onmessage = ({ data }) => {
        if (data.status === "reject") reject(Error("Reader unavailable"));
        if (data.status === "resolve") resolve(data.data);
        if (
          data.status === "progress" &&
          data.data.status === "recognizing text"
        ) {
          const percent = Math.floor(data.data.progress * 10) * 10;
          if (percent === lastPercent) return;
          lastPercent = percent;
          report(`Reading page ${page + 1} of ${files.length}… ${percent}%`);
        }
      };
      worker.postMessage({ workerId: "scan", jobId: action, action, payload });
    });
  }
  try {
    report("Loading the English reading model…");
    await job("load", { options: { corePath: assetBase, lstmOnly: true } });
    await job("loadLanguage", {
      langs: "eng",
      options: {
        langPath: assetBase,
        gzip: true,
        cacheMethod: "none",
        lstmOnly: true,
      },
    });
    await job("initialize", { langs: "eng", oem: 1, config: {} });
    const pages = [];
    for (const file of files) {
      lastPercent = -1;
      report(`Preparing page ${page + 1} of ${files.length}…`);
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      const canvas = document.createElement("canvas");
      try {
        signal.throwIfAborted();
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale)),
          h = Math.max(1, Math.round(bitmap.height * scale));
        canvas.width = turns[page] % 2 ? h : w;
        canvas.height = turns[page] % 2 ? w : h;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw Error();
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((turns[page] * Math.PI) / 2);
        ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(Error()))),
        );
        const result = await job("recognize", {
          image: new Uint8Array(await blob.arrayBuffer()),
          options: {},
          output: { text: true },
        });
        if (!result.text.trim())
          throw Error(
            `No text found on page ${page + 1}. Try a clearer photo or Live Text.`,
          );
        pages.push(result.text.trim());
      } finally {
        bitmap.close();
        canvas.width = canvas.height = 0;
      }
      page++;
    }
    return pages.join("\n\n");
  } finally {
    signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}

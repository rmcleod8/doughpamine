import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPhoto } from "../src/ocr/photo";
import { readPhotos } from "../src/ocr/entry";

afterEach(() => vi.unstubAllGlobals());
describe("photo validation before decoding", () => {
  it.each([
    ["empty", new Uint8Array(0)],
    ["oversize", new Uint8Array(12 * 1024 * 1024 + 1)],
    ["PDF", new TextEncoder().encode("%PDF-1.7")],
    ["SVG", new TextEncoder().encode("<svg width='20'/>")],
    ["corrupt", new Uint8Array([255, 216, 255, 192])],
  ] as const)("rejects %s regardless of the claimed MIME", async (_, data) => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    await expect(
      checkPhoto(new File([data], "test.png", { type: "image/png" })),
    ).rejects.toThrow();
    expect(decode).not.toHaveBeenCalled();
  });
});
describe("reader lifecycle", () => {
  it("cancels a stalled initialization and terminates the worker", async () => {
    const terminate = vi.fn();
    vi.stubGlobal(
      "Worker",
      class {
        terminate = terminate;
        postMessage() {}
      },
    );
    const controller = new AbortController();
    const scan = readPhotos([], [], "/", () => {}, controller.signal);
    controller.abort();
    await expect(scan).rejects.toMatchObject({ name: "AbortError" });
    expect(terminate).toHaveBeenCalled();
  });
  it("never starts a worker for a cancelled lazy import", async () => {
    const Worker = vi.fn();
    vi.stubGlobal("Worker", Worker);
    await expect(
      readPhotos([], [], "/", () => {}, AbortSignal.abort()),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(Worker).not.toHaveBeenCalled();
  });
});

describe("recognition jobs", () => {
  function mockReader(onRecognize: (reply: (text: string) => void) => void) {
    const close = vi.fn(),
      terminate = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({
      width: 100,
      height: 80,
      close,
    }));
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({
          fillRect() {},
          translate() {},
          rotate() {},
          drawImage() {},
        }),
        toBlob: (done: (b: Blob) => void) => done(new Blob(["raster"])),
      }),
    });
    vi.stubGlobal(
      "Worker",
      class {
        onmessage!: (event: object) => void;
        terminate = terminate;
        postMessage({ action }: { action: string }) {
          const reply = (text: string) =>
            this.onmessage({ data: { status: "resolve", data: { text } } });
          if (action === "recognize") onRecognize(reply);
          else reply("");
        }
      },
    );
    return { close, terminate };
  }
  it("fails visibly if any page is empty and releases resources", async () => {
    let page = 0;
    const resources = mockReader((reply) =>
      reply(page++ === 0 ? "front" : " "),
    );
    const file = new File([], "page");
    await expect(
      readPhotos(
        [file, file],
        [0, 1],
        "/",
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow("No text found on page 2");
    expect(resources.close).toHaveBeenCalledTimes(2);
    expect(resources.terminate).toHaveBeenCalled();
  });
  it("cancels during recognition without waiting for a worker reply", async () => {
    const controller = new AbortController();
    const resources = mockReader(() => controller.abort());
    await expect(
      readPhotos([new File([], "page")], [0], "/", () => {}, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(resources.close).toHaveBeenCalledOnce();
    expect(resources.terminate).toHaveBeenCalled();
  });
});

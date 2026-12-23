// Read container metadata before asking the browser to allocate a bitmap.
export async function checkPhoto(file: File) {
  if (!file.size || file.size > 12 * 1024 * 1024)
    throw Error("Each photo must be 12 MiB or smaller.");
  const data = new DataView(await file.arrayBuffer());
  const u8 = (i: number) => data.getUint8(i);
  const u16 = (i: number) => data.getUint16(i);
  const u32 = (i: number) => data.getUint32(i);
  const tag = (i: number) =>
    String.fromCharCode(u8(i), u8(i + 1), u8(i + 2), u8(i + 3));
  let w = 0,
    h = 0;
  if (u32(0) === 0x89504e47 && u32(4) === 0x0d0a1a0a && tag(12) === "IHDR") {
    w = u32(16);
    h = u32(20);
    for (let i = 8; i + 12 <= data.byteLength; i += 12 + u32(i)) {
      if (tag(i + 4) === "acTL") throw Error("Choose a still photo.");
      if (tag(i + 4) === "IDAT") break;
    }
  } else if (u16(0) === 0xffd8) {
    for (let i = 2; i + 4 <= data.byteLength && u8(i) === 255;) {
      const marker = u8(++i);
      if (marker === 255) continue;
      if ([192, 193, 194].includes(marker)) {
        h = u16(i + 4);
        w = u16(i + 6);
        break;
      }
      const size = u16(i + 1);
      if (size < 2 || marker === 218) break;
      i += 1 + size;
    }
  } else if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    for (let i = 12; i + 8 <= data.byteLength;) {
      const kind = tag(i),
        p = i + 8;
      if (kind === "ANIM" || kind === "ANMF")
        throw Error("Choose a still photo.");
      if (kind === "VP8 ") {
        w = data.getUint16(p + 6, true) & 16383;
        h = data.getUint16(p + 8, true) & 16383;
      }
      if (kind === "VP8L") {
        const bits = data.getUint32(p + 1, true);
        w = 1 + (bits & 16383);
        h = 1 + ((bits >>> 14) & 16383);
      }
      const size = data.getUint32(i + 4, true);
      i = p + size + (size % 2);
    }
  }
  if (tag(4) === "ftyp" && ["heic", "heix", "mif1"].includes(tag(8))) {
    // Still HEIF stores image dimensions under meta/iprp/ipco. Reject sequences.
    function inspect(start: number, end: number, depth: number) {
      for (let i = start; i + 8 <= end;) {
        const size = u32(i),
          kind = tag(i + 4);
        if (size < 8 || size > end - i || kind === "moov")
          throw Error("Choose a still photo.");
        if (kind === "ispe" && depth === 3 && size >= 20) {
          const width = u32(i + 12),
            height = u32(i + 16);
          if (width * height > w * h) {
            w = width;
            h = height;
          }
        }
        if (kind === ["meta", "iprp", "ipco"][depth])
          inspect(i + (depth === 0 ? 12 : 8), i + size, depth + 1);
        i += size;
      }
    }
    inspect(0, data.byteLength, 0);
  }
  if (!w || !h || w * h > 60000000)
    throw Error(
      "Choose a still JPEG, PNG or WebP under 60 megapixels, or take a screenshot.",
    );
  const bitmap = await createImageBitmap(file, {
    resizeWidth: Math.max(1, Math.round((64 * w) / Math.max(w, h))),
    resizeHeight: Math.max(1, Math.round((64 * h) / Math.max(w, h))),
  });
  bitmap.close();
}

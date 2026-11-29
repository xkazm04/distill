import { describe, expect, it, vi } from "vitest";
import { LETTER_IMAGE_MAX_SIDE } from "@distill/engine";
import { CANNOT_OPEN, isImageFile, NOT_A_PHOTO, PhotoError, photoToJpeg, scaledSize } from "./photo";

/** A canvas stub: records its size and what was drawn, and answers toDataURL with the asked type. */
function stubCanvas(answer?: string) {
  const ctx = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
  const canvas = {
    width: 0, height: 0,
    getContext: vi.fn(() => ctx),
    toDataURL: vi.fn((type: string) => answer ?? `data:${type};base64,QUJD`),
  };
  return { canvas, ctx, make: () => canvas as unknown as HTMLCanvasElement };
}
const decodeAs = (width: number, height: number) => vi.fn(async () => ({ source: {} as CanvasImageSource, width, height, close: vi.fn() }));
const file = (name: string, type: string) => new File([new Uint8Array([1, 2, 3])], name, { type });

describe("photoToJpeg", () => {
  it("refuses a file that is not a picture, plainly, without decoding it", async () => {
    const decode = decodeAs(10, 10);
    await expect(photoToJpeg(file("letter.pdf", "application/pdf"), { decode })).rejects.toThrow(NOT_A_PHOTO);
    await expect(photoToJpeg(file("notes.txt", ""), { decode })).rejects.toBeInstanceOf(PhotoError);
    expect(decode).not.toHaveBeenCalled();
  });

  it("re-encodes as image/jpeg and scales the longest side to the cap", async () => {
    const { canvas, ctx, make } = stubCanvas();
    const decode = decodeAs(4000, 3000);
    const out = await photoToJpeg(file("IMG_1.heic", "image/heic"), { decode, canvas: make });
    expect(out).toEqual({ mimeType: "image/jpeg", data: "QUJD", width: LETTER_IMAGE_MAX_SIDE, height: 1200 });
    expect(canvas.toDataURL).toHaveBeenCalledWith("image/jpeg", expect.any(Number));
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
  });

  it("keeps a small photo at its own size and a portrait photo's shape", async () => {
    expect(await photoToJpeg(file("a.png", "image/png"), { decode: decodeAs(800, 600), canvas: stubCanvas().make })).toMatchObject({ width: 800, height: 600 });
    expect(await photoToJpeg(file("b.webp", "image/webp"), { decode: decodeAs(3024, 4032), canvas: stubCanvas().make })).toMatchObject({ width: 1200, height: 1600 });
  });

  it("takes a phone photo with no type by its name", async () => {
    expect(isImageFile({ type: "", name: "IMG_2041.HEIC" })).toBe(true);
    expect(await photoToJpeg(file("IMG_2041.HEIC", ""), { decode: decodeAs(100, 50), canvas: stubCanvas().make })).toMatchObject({ mimeType: "image/jpeg" });
  });

  it("says plainly when a picture cannot be opened, and frees the decoded image", async () => {
    await expect(photoToJpeg(file("x.heic", "image/heic"), { decode: vi.fn(async () => { throw new Error("DOMException: decode"); }) })).rejects.toThrow(CANNOT_OPEN);
    const decode = decodeAs(10, 10);
    await expect(photoToJpeg(file("x.jpg", "image/jpeg"), { decode, canvas: stubCanvas("data:image/gif;base64,R0").make })).rejects.toThrow(CANNOT_OPEN);
    const decoded = await decode.mock.results[0]!.value;
    expect(decoded.close).toHaveBeenCalled();
  });
});

describe("scaledSize", () => {
  it("never makes a photo larger and keeps its shape", () => {
    expect(scaledSize(1600, 900)).toEqual({ width: 1600, height: 900 });
    expect(scaledSize(3200, 1800)).toEqual({ width: 1600, height: 900 });
    expect(scaledSize(10, 20000)).toEqual({ width: 1, height: 1600 });
  });
});

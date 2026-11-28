import { validateTankerPhotoContent, validateAvatarContent } from "../../src/middleware/upload";

function run(file: { mimetype: string; buffer: Buffer }) {
  const next = jest.fn();
  validateTankerPhotoContent({ files: [file] } as never, {} as never, next);
  return next.mock.calls[0]?.[0];
}

describe("tanker photo content validation", () => {
  it("accepts supported image signatures that match the declared type", () => {
    expect(run({ mimetype: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]) })).toBeUndefined();
    expect(run({ mimetype: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) })).toBeUndefined();
    expect(run({ mimetype: "image/webp", buffer: Buffer.from("RIFF0000WEBP") })).toBeUndefined();
  });

  it("rejects a spoofed MIME type or mismatched image signature", () => {
    expect(run({ mimetype: "image/jpeg", buffer: Buffer.from("not an image") })).toMatchObject({ statusCode: 400 });
    expect(run({ mimetype: "image/png", buffer: Buffer.from([0xff, 0xd8, 0xff]) })).toMatchObject({ statusCode: 400 });
  });
});

describe("avatar photo content validation", () => {
  function runAvatar(file?: { mimetype: string; buffer: Buffer }) {
    const next = jest.fn();
    validateAvatarContent({ file } as never, {} as never, next);
    return next.mock.calls[0]?.[0];
  }

  it("requires an image file", () => {
    expect(runAvatar(undefined)).toMatchObject({ statusCode: 400 });
  });

  it("accepts supported image signatures that match the declared type", () => {
    expect(runAvatar({ mimetype: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]) })).toBeUndefined();
    expect(runAvatar({ mimetype: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) })).toBeUndefined();
    expect(runAvatar({ mimetype: "image/webp", buffer: Buffer.from("RIFF0000WEBP") })).toBeUndefined();
  });

  it("rejects spoofed or mismatched image content", () => {
    expect(runAvatar({ mimetype: "image/jpeg", buffer: Buffer.from("plain text data") })).toMatchObject({ statusCode: 400 });
    expect(runAvatar({ mimetype: "image/png", buffer: Buffer.from([0xff, 0xd8, 0xff]) })).toMatchObject({ statusCode: 400 });
  });
});

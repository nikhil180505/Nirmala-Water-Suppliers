const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

async function main() {
  const root = path.resolve(__dirname, "..");
  const assets = path.join(root, "assets");
  fs.mkdirSync(assets, { recursive: true });
  const source = fs.readFileSync(path.join(root, "public", "nws-mark.svg"));
  const mark = await sharp(source).resize(1024, 1024).png().toBuffer();
  await fs.promises.writeFile(path.join(assets, "icon-only.png"), mark);
  await fs.promises.writeFile(path.join(assets, "icon-foreground.png"), mark);
  await sharp({ create: { width: 1024, height: 1024, channels: 4, background: "#1672CE" } })
    .png().toFile(path.join(assets, "icon-background.png"));

  const splashMark = await sharp(source).resize(640, 640).png().toBuffer();
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: "#F8FAFC" } })
    .composite([{ input: splashMark, left: 1046, top: 760 }])
    .png().toFile(path.join(assets, "splash.png"));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

/* Renders icons/icon.svg to the PNG sizes the manifest needs. Run: node tests/make-icons.js <path to playwright module> */
const path = require("path"), fs = require("fs");
const { chromium } = require(process.argv[2] || "playwright");
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, "..", "icons", "icon.svg"), "utf8");
  const b = await chromium.launch();
  const out = [["icon-192.png", 192, 0], ["icon-512.png", 512, 0], ["icon-180.png", 180, 1], ["icon-maskable-512.png", 512, 2]];
  for (const [name, size, mode] of out) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    // mode 1: square corners for iPhone; mode 2: full-bleed with a safe margin for Android masks
    const inner = mode === 2 ? 78 : 100;
    await p.setContent(`<body style="margin:0;background:${mode ? "#0f1115" : "transparent"};display:grid;place-items:center;height:100vh"><div style="width:${inner}%;height:${inner}%">${svg}</div></body>`);
    await p.screenshot({ path: path.join(__dirname, "..", "icons", name), omitBackground: mode === 0 });
    await p.close();
  }
  await b.close();
})();

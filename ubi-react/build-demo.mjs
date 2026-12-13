import { build } from "vite";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { shapeRegions } from "./src/explorer/regions.js";

const shapes = shapeRegions(JSON.parse(await readFile("public/TL_SCCO_SIG_KDJ.json", "utf8")));
const logo = (await readFile("public/ubi.svg")).toString("base64");
const result = await build({
  configFile: false, publicDir: false, envFile: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    write: false, cssCodeSplit: false, minify: true,
    lib: { entry: "src/explorer/demo.jsx", formats: ["iife"], name: "UbiDemo" },
  },
});
const chunks = [result].flat().flatMap(r => r.output);
const script = chunks.find(c => c.type === "chunk" && c.isEntry)?.code;
const style = chunks.find(c => c.fileName.endsWith(".css"))?.source;
if (!script || !style || !shapes.length) throw new Error("미리보기 구성 요소 누락");
const html = `<!doctype html><html lang="ko"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>UBI · 우리 동네 복지 지도 미리보기</title>
<style>
body{margin:0;background:#f5f8fc;color:#182944;font:15px/1.5 "Malgun Gothic",sans-serif}
.brand{background:white;border-bottom:1px solid #dce4ee}
.brand>div{width:92%;max-width:1440px;margin:auto;display:flex;align-items:center;gap:11px;height:76px}
.brand b{color:#244db8;font:800 26px/1 Arial,sans-serif;letter-spacing:-1px}
.brand span{font-size:15px;font-weight:bold;border-left:1px solid #d8e0ed;padding-left:14px;margin-left:4px}
.brand small{margin-left:auto;display:flex;align-items:center;gap:8px;color:#74531d;background:#fff6df;border:1px solid #f3e6c7;border-radius:60px;padding:6px 12px;font-weight:600}
.brand small::before{content:"";width:7px;height:7px;background:#cd8918;border-radius:50%}
.foot{width:92%;max-width:1440px;padding:24px 0;margin:26px auto 0;color:#61738b;border-top:1px solid #dfe6ee;font-size:13px}
@media(max-width:600px){.brand span{display:none}.brand>div{height:60px}.brand small{font-size:12px}}
${style}
</style></head><body>
<header class="brand"><div><img src="data:image/svg+xml;base64,${logo}" width="39" height="35" alt=""><b>UBI</b>
<span>동네 복지 알리미</span><small>미리보기 · 예시 데이터</small></div></header>
<main id="root"></main>
<footer class="foot">복지 혜택과 치안 분포는 기능 확인용으로 만든 예시입니다. 실제 신청 자격이나 지역 안전도를 판단하는 데 사용하지 마세요.</footer>
<script id="boundaries" type="application/json">${JSON.stringify(shapes).replaceAll("<","\\u003c")}</script>
<script>${script.replace(/<\/script/gi,"<\\/script")}</script>
</body></html>`;
await mkdir("dist-demo", { recursive: true });
await writeFile("dist-demo/UBI-Welfare.html", html);
console.log("Built dist-demo/UBI-Welfare.html", shapes.length, "regions");

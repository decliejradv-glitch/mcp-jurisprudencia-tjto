// DIAGNÓSTICO TEMPORÁRIO (ramo investigacao-citacao): de onde vem a citação oficial?
import * as cheerio from "cheerio";
import { montarFormulario, BASE } from "../dist/tjto.js";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const pausa = (s) => new Promise((r) => setTimeout(r, s * 1000));
async function pedir(url, init = {}) {
  const t0 = Date.now();
  const r = await fetch(url, { ...init, headers: { "User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9", ...(init.headers ?? {}) } });
  const buf = Buffer.from(await r.arrayBuffer());
  console.log(`\n### ${init.method ?? "GET"} ${url} -> HTTP ${r.status} ${r.headers.get("content-type")} ${buf.length} bytes em ${Date.now() - t0} ms`);
  return buf.toString(/8859/i.test(r.headers.get("content-type") ?? "") ? "latin1" : "utf8");
}
const form = montarFormulario({ termo: "atraso E voo E dano", porPagina: 3 });
const html = await pedir(`${BASE}/consulta.php`, { method: "POST", body: form.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } });
const $ = cheerio.load(html);
const cards = $(".panel-document .container.align-self-center");
console.log("cards:", cards.length);
const card = cards.first();
console.log("=== HTML DO 1º CARD ===\n" + ($.html(card) ?? "").replace(/\s+/g, " ").slice(0, 9000));
for (const termo of ["juntado aos autos", "rodape", "Rel.", "julgado em", "citacao", "copiar"]) {
  const i = html.indexOf(termo);
  console.log(`--- "${termo}": ${i < 0 ? "não aparece" : html.slice(Math.max(0, i - 300), i + 300).replace(/\s+/g, " ")}`);
}
const scripts = $("script").map((_, s) => $(s).attr("src") ?? "inline:" + ($(s).html() ?? "").slice(0, 200).replace(/\s+/g, " ")).get();
console.log("scripts:", JSON.stringify(scripts).slice(0, 2500));
const ids = cards.map((_, c) => $(c).find("[data-id]").first().attr("data-id")).get();
console.log("ids:", ids);
await pausa(8);
const um = await pedir(`${BASE}/ementa.php?id=${ids[0]}`);
try {
  const j = JSON.parse(um);
  console.log("responseHeader:", JSON.stringify(j.responseHeader));
  console.log("numFound:", j.response?.numFound, "docs:", j.response?.docs?.length);
  const d = { ...j.response.docs[0] };
  for (const k of Object.keys(d)) if (typeof d[k] === "string" && d[k].length > 300) d[k] = d[k].slice(0, 300) + "…";
  console.log("doc:", JSON.stringify(d, null, 1));
} catch (e) { console.log("não é JSON:", um.slice(0, 500)); }
await pausa(8);
const dois = await pedir(`${BASE}/ementa.php?id=${ids[0]},${ids[1]}`);
try { const j = JSON.parse(dois); console.log("dois ids (vírgula): numFound", j.response?.numFound, "docs", j.response?.docs?.length); } catch { console.log("não é JSON:", dois.slice(0, 300)); }
await pausa(8);
const tres = await pedir(`${BASE}/ementa.php?id=${ids[0]}%20OR%20${ids[1]}%20OR%20${ids[2]}`);
try { const j = JSON.parse(tres); console.log("três ids (OR): numFound", j.response?.numFound, "docs", j.response?.docs?.length); } catch { console.log("não é JSON:", tres.slice(0, 300)); }

// DIAGNÓSTICO TEMPORÁRIO: filtros e contagens que o portal oferece.
import * as cheerio from "cheerio";
import { montarFormulario, BASE } from "../dist/tjto.js";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const form = montarFormulario({ termo: "atraso E voo E dano", porPagina: 1 });
const r = await fetch(`${BASE}/consulta.php`, { method: "POST", body: form.toString(), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } });
const html = await r.text();
console.log("HTTP", r.status, html.length);
const $ = cheerio.load(html);
const nomes = new Map();
$("input, select, textarea").each((_, el) => {
  const n = $(el).attr("name") ?? $(el).attr("id") ?? "(sem nome)";
  const tipo = el.tagName + ":" + ($(el).attr("type") ?? "");
  const k = `${n} [${tipo}]`;
  const v = $(el).attr("value") ?? $(el).find("option").map((_, o) => $(o).attr("value")).get().slice(0, 8).join("|");
  if (!nomes.has(k)) nomes.set(k, { qtd: 0, ex: [] });
  const x = nomes.get(k); x.qtd++; if (x.ex.length < 4) x.ex.push(String(v).slice(0, 80));
});
for (const [k, v] of nomes) console.log(`CAMPO ${k} x${v.qtd}: ${v.ex.join(" ; ")}`);
// blocos que parecem facetas (com contagem entre parênteses)
const facetas = new Set();
$("[class*=facet], [id*=facet], [class*=filtro], [id*=filtro], .accordion-item, .card-header").each((_, el) => {
  facetas.add(($(el).attr("id") ?? "") + " ." + ($(el).attr("class") ?? "") + " :: " + $(el).text().replace(/\s+/g, " ").slice(0, 200));
});
console.log("FACETAS:\n" + [...facetas].slice(0, 40).join("\n"));
const i = html.indexOf("panel-document");
console.log("HTML antes dos resultados (resumo):", html.slice(0, i).replace(/\s+/g, " ").replace(/<option[^>]*>[^<]*<\/option>/g, "").slice(0, 6000));
await new Promise((r) => setTimeout(r, 6000));
const js = await (await fetch(`${BASE}/js/jurisprudencia.js`, { headers: { "User-Agent": UA } })).text();
console.log("JS tamanho", js.length);
for (const m of js.matchAll(/["'`]([a-z_]{3,40})["'`]\s*[:,)]/g)) {}
const linhas = js.split("\n").filter((l) => /facet|filtro|competencia|assunto|classe|relator|orgao|append\(|serialize|\.val\(|name=/i.test(l));
console.log("JS LINHAS RELEVANTES:\n" + linhas.map((l) => l.trim().slice(0, 220)).slice(0, 120).join("\n"));

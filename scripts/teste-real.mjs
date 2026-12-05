// Teste com o portal de verdade: faz 1 busca, lê 1 ementa e 1 inteiro teor.
// Uso: npm run teste-real            (ou: npm run teste-real -- "termo da busca")
// Salva a página de resultados em test/fixtures/real-resultados.html para conferência.
import { writeFileSync } from "node:fs";
import { ClienteTJTO, montarFormulario, lerResultados, BASE } from "../dist/tjto.js";

const termo = process.argv[2] ?? "dano moral E negativação";
console.log(`Buscando "${termo}" no portal do TJTO...`);

const form = montarFormulario({ termo, porPagina: 5 });
const resp = await fetch(`${BASE}/consulta.php`, {
  method: "POST",
  body: form.toString(),
  headers: {
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
    "Accept-Language": "pt-BR,pt;q=0.9",
  },
});
console.log(`HTTP ${resp.status} ${resp.headers.get("content-type")}`);
const buf = Buffer.from(await resp.arrayBuffer());
writeFileSync(new URL("../test/fixtures/real-resultados.html", import.meta.url), buf);
const lido = lerResultados(buf.toString(/iso-8859-1/i.test(resp.headers.get("content-type") ?? "") ? "latin1" : "utf8"));
if (!lido) {
  console.error("FALHOU: a página não foi reconhecida como lista de resultados. Veja test/fixtures/real-resultados.html");
  process.exit(1);
}
console.log(`Total: ${lido.total}; nesta página: ${lido.julgados.length}`);
for (const j of lido.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.relator} | ${j.dataJulgamento} | id ${j.id}`);
const primeiro = lido.julgados[0];
if (!primeiro?.id) {
  console.error("FALHOU: nenhum julgado com id.");
  process.exit(1);
}
const c = new ClienteTJTO();
const e = await c.ementa(primeiro.id);
console.log(`\nEmenta (${e.ementa.length} caracteres): ${e.ementa.slice(0, 300)}...`);
console.log(`Citação: ${e.citacao}`);
const t = await c.inteiroTeor(primeiro.id);
console.log(`\nInteiro teor: ${t.length} caracteres. Início: ${t.slice(0, 200)}...`);
console.log("\nOK: busca, ementa e inteiro teor funcionaram.");

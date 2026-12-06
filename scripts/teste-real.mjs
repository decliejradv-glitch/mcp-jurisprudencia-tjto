// Teste com o portal de verdade (Padrão comum, item 10): 1 busca, 1 leitura e 1 verificação de citação.
// Uso: npm run teste-real            (ou: npm run teste-real -- "termo da busca")
// Guarda as respostas brutas em test/fixtures/real-*.{html,json} (o GitHub Actions as salva como artefato)
// e imprime cópias compactadas no log, entre marcadores, para virar fixtures de teste offline.
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { ClienteTJTO, lerResultados } from "../dist/tjto.js";
import { verificarCitacao, formatarVerificacao } from "../dist/verificar.js";

const termo = process.argv[2] ?? "dano moral E negativação";
const falhar = (msg) => {
  console.error(`FALHOU: ${msg}`);
  process.exit(1);
};
const brutos = {};
const gravar = (nome, texto) => {
  brutos[nome] = texto;
  writeFileSync(new URL(`../test/fixtures/${nome}`, import.meta.url), texto);
};
// fetch que guarda a resposta bruta de cada pedido
const fetchGravando = async (url, init) => {
  const resp = await fetch(url, init);
  const buf = Buffer.from(await resp.arrayBuffer());
  const tipo = resp.headers.get("content-type") ?? "";
  console.log(`  [portal] ${init?.method ?? "GET"} ${url.replace(/^https:\/\/[^/]+\//, "")} -> HTTP ${resp.status} ${tipo}`);
  const nome = url.includes("consulta.php") ? "real-resultados.html" : url.includes("ementa.php") ? "real-ementa.json" : "real-documento.html";
  gravar(nome, buf);
  return new Response(buf, { status: resp.status, headers: resp.headers });
};

const c = new ClienteTJTO(fetchGravando);

// 1. Busca
console.log(`1) Buscando "${termo}" no portal do TJTO...`);
const r = await c.buscar({ termo, porPagina: 5 }, c.novoPrazo());
console.log(`Total: ${r.total}; nesta página: ${r.julgados.length}; ${(r.tempoMs / 1000).toFixed(1)} s`);
for (const j of r.julgados) console.log(`- ${j.processo} | ${j.classe} | ${j.relator} | ${j.dataJulgamento} | id ${j.id}\n  citação: ${j.citacaoOficial || "(sem citação)"}`);
const comCitacao = r.julgados.filter((j) => j.citacaoOficial).length;
console.log(`Citações oficiais na própria busca: ${comCitacao} de ${r.julgados.length}`);
if (!lerResultados(brutos["real-resultados.html"].toString("utf8"))) falhar("a página não foi reconhecida como lista de resultados.");
if (comCitacao === 0) falhar("nenhuma citação oficial encontrada na página de resultados.");
const grupos = Object.keys(r.contagens);
console.log(`Contagens: ${grupos.map((g) => `${g} (${r.contagens[g].length})`).join(", ")}`);
if (grupos.length < 3) falhar("o portal não trouxe as contagens esperadas.");
const primeiro = r.julgados.find((j) => j.citacaoOficial && j.id);

// 2. Leitura (ementa.php)
console.log(`\n2) Lendo a ementa de ${primeiro.processo} (ementa.php)...`);
const e = await c.ementa(primeiro.id, c.novoPrazo());
console.log(`Ementa: ${e.ementa.length} caracteres. Citação: ${e.citacao}`);
const igual = e.citacao.replace(/\s+/g, " ") === primeiro.citacaoOficial.replace(/\s+/g, " ");
console.log(`Citação da busca = citação da ementa.php? ${igual ? "SIM" : "NÃO"}`);
if (!igual) falhar("a citação da busca difere da citação da ementa.php.");
console.log(`Campos do JSON da ementa.php: ${Object.keys(e.campos).join(", ")}`);
for (const [k, v] of Object.entries(e.campos)) {
  if (!/ementa|inteiro|texto|conteudo/i.test(k)) console.log(`  ${k}: ${JSON.stringify(v).slice(0, 160)}`);
}

// 3. Verificação de citação
const palavras = primeiro.ementa.replace(/\s+/g, " ").split(" ");
const trechoReal = palavras.slice(5, 17).join(" ");
console.log(`\n3a) Verificando trecho real da ementa: "${trechoReal}"`);
const v1 = await verificarCitacao(c, primeiro.id, trechoReal, c.novoPrazo());
console.log(formatarVerificacao(v1, trechoReal));
if (v1.valido !== "sim") falhar("trecho copiado da ementa não foi reconhecido.");
const trechoFalso = "o tribunal decidiu por unanimidade que a pretensão é manifestamente xyzinexistente";
console.log(`\n3b) Verificando trecho inexistente (lê o inteiro teor)...`);
const v2 = await verificarCitacao(c, primeiro.id, trechoFalso, c.novoPrazo());
console.log(formatarVerificacao(v2, trechoFalso));
if (v2.valido !== "não" || v2.cobertura.length !== 2) falhar("trecho inexistente deveria ser reprovado depois de conferir ementa e inteiro teor.");

for (const [nome, buf] of Object.entries(brutos)) {
  console.log(`\n===FIXTURE ${nome}===\n${gzipSync(buf, { level: 9 }).toString("base64")}\n===FIM ${nome}===`);
}
console.log("\nOK: busca, leitura e verificação de citação funcionaram no portal real (3 consultas).");

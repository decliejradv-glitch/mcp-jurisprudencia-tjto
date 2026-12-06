import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerResultados, montarFormulario, normalizarData, htmlParaTexto, ClienteTJTO } from "../dist/tjto.js";

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

test("lê os julgados da página de resultados", () => {
  const r = lerResultados(fixture("resultados.html"), "acordaos");
  assert.equal(r.total, 1234);
  assert.equal(r.julgados.length, 2);
  const j = r.julgados[0];
  assert.equal(j.id, "a1b2c3d4-0000-1111-2222-333344445555");
  assert.equal(j.processo, "0001234-56.2023.8.27.2729");
  assert.equal(j.classe, "APELAÇÃO CÍVEL");
  assert.equal(j.relator, "JOÃO DA SILVA");
  assert.equal(j.competencia, "1ª TURMA DA 2ª CÂMARA CÍVEL");
  assert.equal(j.dataJulgamento, "15/08/2023");
  assert.match(j.ementa, /^EMENTA: APELAÇÃO CÍVEL\. DANO MORAL\. Negativação/);
  assert.match(j.ementa, /provido\.\nI\. CASO EM EXAME$/);
  assert.doesNotMatch(j.ementa, /juntado aos autos/);
  assert.equal(j.citacaoOficial, "(TJTO , Apelação Cível, 0001234-56.2023.8.27.2729, Rel. JOÃO DA SILVA , julgado em 15/08/2023, juntado aos autos em 20/08/2023 10:00:00)");
  assert.equal(r.julgados[1].citacaoOficial, "");
  assert.equal(j.linkInteiroTeor, "https://jurisprudencia.tjto.jus.br/documento.php?uuid=a1b2c3d4-0000-1111-2222-333344445555");
  assert.match(j.linkProcesso, /eproc2\.tjto/);
  const k = r.julgados[1];
  assert.equal(k.id, "ffffeeee-0000-1111-2222-333344445555");
  assert.equal(k.relator, "MARIA SOUZA");
});

test("usa a contagem da aba do tipo pedido", () => {
  assert.equal(lerResultados(fixture("resultados.html"), "sentencas").total, 7);
});

test("busca vazia é reconhecida; página estranha não", () => {
  const r = lerResultados(fixture("vazio.html"));
  assert.equal(r.total, 0);
  assert.equal(r.julgados.length, 0);
  assert.equal(lerResultados("<html><body>Manutenção</body></html>"), null);
});

test("monta o formulário como o site", () => {
  const f = montarFormulario({ termo: "dano moral", tipo: "sentencas", instancia: "1", dataInicio: "2024-01-05", pagina: 3, porPagina: 20, somenteEmenta: true, ordenacao: "recentes" });
  assert.equal(f.get("q"), "dano moral");
  assert.equal(f.get("type_minuta_selected"), "3");
  assert.equal(f.get("tip_criterio_inst"), "1");
  assert.equal(f.get("tip_criterio_data"), "DESC");
  assert.equal(f.get("start"), "40");
  assert.equal(f.get("rows"), "20");
  assert.equal(f.get("tempo_julgados"), "pers");
  assert.equal(f.get("dat_jul_ini"), "05/01/2024");
  assert.equal(f.get("soementa"), "on");
  const g = montarFormulario({ termo: "x" });
  assert.equal(g.get("tempo_julgados"), "");
  assert.equal(g.get("tip_criterio_inst"), "");
  assert.equal(g.has("soementa"), false);
});

test("normaliza datas", () => {
  assert.equal(normalizarData("5/1/2024"), "05/01/2024");
  assert.equal(normalizarData("2024-12-31"), "31/12/2024");
  assert.throws(() => normalizarData("ontem"));
});

test("html para texto", () => {
  const t = htmlParaTexto("<html><head><style>x{}</style></head><body><p>Um</p><p>Dois<br>Três</p><script>1</script></body></html>");
  assert.equal(t, "Um\nDois\nTrês");
});

function fakeFetch(respostas) {
  const chamadas = [];
  const f = async (url, init) => {
    chamadas.push({ url, init });
    const r = respostas.shift();
    return new Response(r.body, { status: r.status ?? 200, headers: r.headers ?? { "content-type": "text/html; charset=utf-8" } });
  };
  f.chamadas = chamadas;
  return f;
}

test("cliente: busca envia POST com user agent de navegador e usa cache", async () => {
  const f = fakeFetch([{ body: fixture("resultados.html") }]);
  const c = new ClienteTJTO(f);
  const r1 = await c.buscar({ termo: "dano moral" });
  const r2 = await c.buscar({ termo: "dano moral" });
  assert.equal(r1.julgados.length, 2);
  assert.deepEqual(r1.julgados, r2.julgados);
  assert.ok(typeof r1.tempoMs === "number");
  assert.equal(r2.tempoMs, undefined);
  assert.equal(f.chamadas.length, 1);
  assert.equal(f.chamadas[0].init.method, "POST");
  assert.match(f.chamadas[0].url, /consulta\.php$/);
  assert.match(f.chamadas[0].init.headers["User-Agent"], /Mozilla/);
});

test("cliente: avisa sobre verificação anti-robô", async () => {
  const c = new ClienteTJTO(fakeFetch([{ body: "", status: 202 }]));
  await assert.rejects(c.buscar({ termo: "x" }), /anti-robô/);
});

test("cliente: ementa em JSON e decodificação ISO-8859-1", async () => {
  const json = JSON.stringify({ response: { docs: [{ ementa: "<p>EMENTA: Teste.</p>", rodape_ementa: "(TJTO, Apelação Cível, 0001, Rel. FULANO, julgado em 01/01/2024)" }] } });
  const latin1 = Buffer.from("<html><body><p>" + "Acórdão ".repeat(40) + "</p></body></html>", "latin1");
  const c = new ClienteTJTO(fakeFetch([
    { body: json, headers: { "content-type": "application/json" } },
    { body: latin1, headers: { "content-type": "text/html; charset=ISO-8859-1" } },
  ]));
  const e = await c.ementa("abc12345");
  assert.equal(e.ementa, "EMENTA: Teste.");
  assert.match(e.citacao, /Rel\. FULANO/);
  const t = await c.inteiroTeor("abc12345");
  assert.match(t, /^Acórdão Acórdão/);
});

test("cliente: depois do bloqueio não insiste no portal", async () => {
  const f = fakeFetch([{ body: "", status: 202 }]);
  const c = new ClienteTJTO(f);
  await assert.rejects(c.buscar({ termo: "x" }), /anti-robô/);
  await assert.rejects(c.buscar({ termo: "y" }), /não vai consultar o portal até as \d\d:\d\d/);
  assert.equal(f.chamadas.length, 1);
  assert.ok(c.bloqueioAte());
});

test("cliente: pedidos simultâneos saem um de cada vez, com pausa", async () => {
  const json = (t) => ({ body: JSON.stringify({ response: { docs: [{ ementa: t }] } }), headers: { "content-type": "application/json" } });
  const horas = [];
  const base = fakeFetch([json("A"), json("B")]);
  const f = async (...a) => { horas.push(Date.now()); return base(...a); };
  const c = new ClienteTJTO(f);
  const [a, b] = await Promise.all([c.ementa("id-aaaaaaaa"), c.ementa("id-bbbbbbbb")]);
  assert.equal(a.ementa, "A");
  assert.equal(b.ementa, "B");
  assert.ok(horas[1] - horas[0] >= 2900, `intervalo foi ${horas[1] - horas[0]} ms`);
});

test("datas: recusa impossíveis e invertidas; completa a ponta que falta", () => {
  assert.throws(() => normalizarData("31/02/2025"), /inexistente/);
  assert.throws(() => montarFormulario({ termo: "x", dataInicio: "10/05/2025", dataFim: "01/05/2025" }), /posterior/);
  const so_inicio = montarFormulario({ termo: "x", dataInicio: "01/01/2025" });
  assert.match(so_inicio.get("dat_jul_fim"), /^\d\d\/\d\d\/\d{4}$/);
  const so_fim = montarFormulario({ termo: "x", dataFim: "01/01/2025" });
  assert.equal(so_fim.get("dat_jul_ini"), "01/01/1900");
  assert.equal(montarFormulario({ termo: "x", porPagina: 50 }).get("rows"), "20");
});

test("cliente: acesso negado (403) também ativa a pausa", async () => {
  const f = fakeFetch([{ body: "Forbidden", status: 403 }]);
  const c = new ClienteTJTO(f);
  await assert.rejects(c.buscar({ termo: "x" }), /bloqueou as consultas temporariamente/);
  await assert.rejects(c.buscar({ termo: "y" }), /não vai consultar o portal/);
  assert.equal(f.chamadas.length, 1);
});

test("cliente: portal lento vira mensagem clara", async () => {
  const f = async () => { const e = new Error("t"); e.name = "TimeoutError"; throw e; };
  await assert.rejects(new ClienteTJTO(f).buscar({ termo: "x" }), /demorou mais de 20 segundos/);
});

test("cliente: orçamento de consultas avisa antes de estourar", async () => {
  const json = { body: JSON.stringify({ response: { docs: [{ ementa: "E" }] } }), headers: { "content-type": "application/json" } };
  const f = fakeFetch([json, json, json]);
  const c = new ClienteTJTO(f, 2);
  await c.ementa("id-1aaaaaaa");
  await c.ementa("id-2aaaaaaa");
  await assert.rejects(c.ementa("id-3aaaaaaa"), /limita as consultas a 2 a cada 2 minutos/);
  assert.equal(f.chamadas.length, 2);
});

test("resumir mantém começo e final da ementa e diz que o conector cortou", async () => {
  const { resumir } = await import("../dist/resumir.js");
  const t = "A".repeat(3000) + "MEIO".repeat(1000) + "DISPOSITIVO: R$ 4.000,00";
  const r = resumir(t, 1000);
  assert.ok(r.startsWith("AAA"));
  assert.ok(r.endsWith("DISPOSITIVO: R$ 4.000,00"));
  assert.match(r, /omitidos pelo conector/);
  assert.equal(resumir("curta", 1000), "curta");
});

test("resumoEmenta pega cabeçalho e dispositivo", async () => {
  const { resumoEmenta } = await import("../dist/resumir.js");
  const t = "EMENTA. DIREITO DO CONSUMIDOR. ATRASO DE VOO.\nI. CASO EM EXAME\n" + "x ".repeat(2000) + "\nIV. DISPOSITIVO E TESE\n6. Recurso parcialmente provido para reduzir a indenização a R$ 4.000,00.";
  const r = resumoEmenta(t);
  assert.ok(r.startsWith("EMENTA. DIREITO DO CONSUMIDOR. ATRASO DE VOO."));
  assert.match(r, /IV\. DISPOSITIVO E TESE\n6\. Recurso parcialmente provido para reduzir a indenização a R\$ 4\.000,00\.$/);
  assert.match(r, /omitido pelo conector/);
  assert.ok(r.length < 1000);
});

test("contagens do portal (facetas), sem duplicar e somando meses por ano", async () => {
  const { lerContagens } = await import("../dist/tjto.js");
  const c = lerContagens(fixture("resultados.html"));
  assert.deepEqual(c["Competência"], [{ nome: "TURMAS RECURSAIS", quantidade: 126 }, { nome: "TURMAS DAS CAMARAS CIVEIS", quantidade: 118 }]);
  assert.deepEqual(c["Assunto"], [{ nome: "Atraso de vôo", quantidade: 35 }]);
  assert.deepEqual(c["Ano do julgamento"], [{ nome: "2026", quantidade: 27 }, { nome: "2025", quantidade: 4 }]);
});

test("filtros do portal entram no formulário com o nome exato", () => {
  const f = montarFormulario({ termo: "x", assuntos: ["Atraso de vôo"], competencias: ["TURMAS RECURSAIS"], orgaosJulgadores: ["SEC. 2ª TURMA RECURSAL"], classes: ["Recurso Inominado Cível"], magistrados: ["CIRO ROSA DE OLIVEIRA"] });
  assert.equal(f.get("fq_assuntos[Atraso de vôo]"), "on");
  assert.equal(f.get("fq_competencia[TURMAS RECURSAIS]"), "on");
  assert.equal(f.get("fq_orgao_colegiado[SEC. 2ª TURMA RECURSAL]"), "on");
  assert.equal(f.get("fq_classe[Recurso Inominado Cível]"), "on");
  assert.equal(f.get("fq_magistrado[CIRO ROSA DE OLIVEIRA]"), "on");
});

test("descreverFiltros: busca genérica diz que não há filtros", async () => {
  const { descreverFiltros } = await import("../dist/filtros.js");
  assert.equal(descreverFiltros({ tipo: "acordaos", instancia: "todas", somente_ementa: false }), "Sem termo de pesquisa. Tipo: acórdãos. Sem filtros: busca em todo o portal.");
});

test("descreverFiltros: lista cada filtro aplicado", async () => {
  const { descreverFiltros } = await import("../dist/filtros.js");
  const t = descreverFiltros({ tipo: "sentencas", instancia: "1", data_inicio: "01/01/2024", competencias: ["TURMAS RECURSAIS"], somente_ementa: true });
  assert.match(t, /Tipo: sentenças/);
  assert.match(t, /1º grau/);
  assert.match(t, /de 01\/01\/2024/);
  assert.match(t, /competência: TURMAS RECURSAIS/);
  assert.match(t, /só na ementa/);
  assert.match(t, /refaça a busca sem ele/);
});

test("descreverFiltros mostra o termo exato e o lembrete proíbe deduções", async () => {
  const { descreverFiltros, LEMBRETE_RESPOSTA } = await import("../dist/filtros.js");
  assert.match(descreverFiltros({ termo: "atraso E voo" }), /^Termo pesquisado: atraso E voo\. Tipo: acórdãos\. Sem filtros/);
  assert.match(LEMBRETE_RESPOSTA, /SEM DEDUÇÕES/);
  assert.match(LEMBRETE_RESPOSTA, /número do processo/);
});

test("lembrete separa fatos de fora do portal e análise do Claude", async () => {
  const { LEMBRETE_RESPOSTA } = await import("../dist/filtros.js");
  assert.match(LEMBRETE_RESPOSTA, /Fora do portal \(conhecimento do Claude, conferir\)/);
  assert.match(LEMBRETE_RESPOSTA, /Análise do Claude \(não consta do portal\)/);
});

// ---------- v0.5.0: padrão comum ----------
import { verificarCitacao, normalizarTrecho, formatarVerificacao } from "../dist/verificar.js";
import { formatarBusca } from "../dist/formatar.js";
import { lerConfig, PADRAO } from "../dist/config.js";
import { ErroPrazo, periodoEfetivo, lerContagens as lerContagensReal } from "../dist/tjto.js";
import { SINTAXE_PORTAL, descreverFiltros as descrever, LEMBRETE_RESPOSTA as LEMBRETE } from "../dist/filtros.js";

const ID = "a1b2c3d4-0000-1111-2222-333344445555";
const jsonEmenta = (ementa, rodape = "") => ({
  body: JSON.stringify({ response: { docs: [{ ementa, rodape_ementa: rodape }] } }),
  headers: { "content-type": "application/json" },
});
const teor = (texto) => ({ body: `<html><body><p>${"Relatório. ".repeat(30)}</p><p>${texto}</p></body></html>` });
const rapido = { intervaloMs: 0 };

test("verificar: acha na ementa da busca recente, sem nova consulta", async () => {
  const f = fakeFetch([{ body: fixture("resultados.html") }]);
  const c = new ClienteTJTO(f, rapido);
  await c.buscar({ termo: "dano moral" });
  const r = await verificarCitacao(c, ID, "negativação indevida. recurso conhecido");
  assert.equal(r.valido, "sim");
  assert.equal(r.campo, "ementa");
  assert.equal(f.chamadas.length, 1);
  assert.match(r.cobertura[0], /sem nova consulta/);
});

test("verificar: acentos, maiúsculas, espaços e aspas não importam; palavra trocada reprova", async () => {
  assert.equal(normalizarTrecho("  “Negativação   INDEVIDA”\n"), '"negativacao indevida"');
  const c = new ClienteTJTO(fakeFetch([jsonEmenta("O dano moral é IN RE IPSA na negativação indevida."), teor("Nada aqui.")]), rapido);
  const ok = await verificarCitacao(c, ID, "o dano moral e in re ipsa na negativacao");
  assert.equal(ok.valido, "sim");
  const ruim = await verificarCitacao(c, ID, "o dano moral não é in re ipsa na negativação");
  assert.equal(ruim.valido, "não");
  assert.deepEqual(ruim.cobertura, ["ementa (ementa.php)", "inteiro teor (documento.php)"]);
});

test("verificar: acha só no inteiro teor", async () => {
  const c = new ClienteTJTO(fakeFetch([jsonEmenta("Ementa curta sem o trecho."), teor("Ante o exposto, dou provimento ao recurso para condenar a ré.")]), rapido);
  const r = await verificarCitacao(c, ID, "dou provimento ao recurso para condenar a ré");
  assert.equal(r.valido, "sim");
  assert.equal(r.campo, "inteiro teor");
  assert.match(formatarVerificacao(r, "x"), /Cobertura \(textos de fato conferidos\):\*\* ementa \(ementa\.php\); inteiro teor/);
});

test("verificar: sem orçamento para o inteiro teor, devolve 'não confirmado' dizendo o que foi conferido", async () => {
  const f = fakeFetch([jsonEmenta("Ementa sem o trecho procurado.")]);
  const c = new ClienteTJTO(f, { intervaloMs: 0, orcamento: 1 });
  const r = await verificarCitacao(c, ID, "trecho que só estaria no voto do relator");
  assert.equal(r.valido, "não confirmado");
  assert.deepEqual(r.cobertura, ["ementa (ementa.php)"]);
  assert.match(r.motivo, /inteiro teor NÃO foi conferido/);
  assert.equal(f.chamadas.length, 1);
});

test("verificar: trecho curto demais é recusado", async () => {
  await assert.rejects(verificarCitacao(new ClienteTJTO(fakeFetch([])), ID, "dano"), /curto demais/);
});

test("prazo total: não consulta o portal se a espera estourar o prazo, e não gasta o orçamento", async () => {
  const f = fakeFetch([jsonEmenta("A"), jsonEmenta("B")]);
  const c = new ClienteTJTO(f, { intervaloMs: 0 });
  await c.ementa("id-aaaaaaaa");
  const c2 = new ClienteTJTO(f, { intervaloMs: 20_000, orcamento: 2 });
  await c2.ementa("id-bbbbbbbb");
  await assert.rejects(c2.ementa("id-cccccccc", Date.now() + 5000), ErroPrazo);
  assert.equal(f.chamadas.length, 2);
});

test("prazo total: portal lento é cortado no prazo da chamada", async () => {
  const lento = (url, init) => new Promise((_, rej) => {
    const manter = setTimeout(() => {}, 10_000); // o AbortSignal.timeout não segura o processo vivo
    init.signal.addEventListener("abort", () => { clearTimeout(manter); rej(Object.assign(new Error("t"), { name: "TimeoutError" })); });
  });
  const c = new ClienteTJTO(lento, { intervaloMs: 0 });
  await assert.rejects(c.ementa("id-aaaaaaaa", Date.now() + 3500), ErroPrazo);
});

test("cabeçalho no padrão: total, tempo, filtros, sintaxe, ficha com Tribunal e fecho", () => {
  const lido = lerResultados(fixture("resultados.html"));
  const r = { ...lido, pagina: 1, porPagina: 10, contagens: {}, linkConsulta: "https://x/consulta.php?q=dano", tempoMs: 1500 };
  const filtros = descrever({ termo: "dano" });
  const t = formatarBusca(r, 4000, "completo", filtros, false);
  const linhas = t.split("\n");
  assert.match(linhas[0], /^\*\*\d+ julgado\(s\) encontrado\(s\)\*\* no portal do TJTO\. Mostrando 1 a 2/);
  assert.equal(linhas[1], "Consulta ao portal: 1.5 s.");
  assert.equal(linhas[2], filtros);
  assert.equal(linhas[3], SINTAXE_PORTAL);
  assert.match(t, /- \*\*Tribunal:\*\* TJTO\n- \*\*Classe:\*\*/);
  assert.ok(t.indexOf("Citação oficial") < t.indexOf("Ementa, como publicada") && t.indexOf("Ementa, como publicada") < t.indexOf("Inteiro teor"));
  assert.match(t, /Fonte: portal de jurisprudência do TJTO\. Ver a busca no site: https:\/\/x\/consulta\.php\?q=dano$/);
  const vazio = formatarBusca({ ...r, julgados: [], total: 0 }, 4000, "completo", filtros);
  assert.match(vazio, /Nenhum julgado encontrado/);
  assert.match(vazio, /Não refaça a busca por conta própria/);
  assert.ok(vazio.includes(SINTAXE_PORTAL));
});

test("linha de filtros mostra a data completada pelo conector", () => {
  assert.match(descrever({ termo: "x", data_inicio: "2024-01-01" }), /julgamento de 01\/01\/2024 até \d\d\/\d\d\/\d{4} \(completada pelo conector/);
  assert.match(descrever({ termo: "x", data_fim: "31-12-2020" }), /de 01\/01\/1900 \(completada pelo conector[^)]*\) até 31\/12\/2020/);
  assert.deepEqual(periodoEfetivo("05/03/2024", "06/03/2024"), { inicio: "05/03/2024", fim: "06/03/2024", completada: null });
  assert.throws(() => periodoEfetivo("31/02/2024"), /inexistente/);
});

test("lembrete cobre as regras (a) a (h) do padrão", () => {
  for (const r of ["(a)", "(b)", "(c)", "(d)", "(e)", "(f)", "(g)", "(h)"]) assert.ok(LEMBRETE.includes(r), r);
  assert.match(LEMBRETE, /verificar_citacao_tjto/);
  assert.match(LEMBRETE, /não refaça buscas por conta própria/);
});

test("configuração por ambiente, com padrões medidos e faixa segura", () => {
  assert.deepEqual(lerConfig({}), PADRAO);
  const c = lerConfig({ TJTO_INTERVALO_MS: "5000", TJTO_ORCAMENTO: "3", TJTO_JANELA_S: "180", TJTO_PAUSA_BLOQUEIO_MIN: "15", TJTO_TIMEOUT_S: "25", TJTO_PRAZO_S: "50" });
  assert.deepEqual(c, { intervaloMs: 5000, orcamento: 3, janelaMs: 180000, pausaBloqueioMs: 900000, timeoutMs: 25000, prazoMs: 50000 });
  assert.deepEqual(lerConfig({ TJTO_ORCAMENTO: "abc", TJTO_TIMEOUT_S: "999", TJTO_PRAZO_S: "${user_config.prazo_s}" }), PADRAO);
});

test("versão num lugar só: manifest.json e package-lock.json iguais ao package.json", () => {
  const ler = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
  const v = ler("package.json").version;
  assert.equal(ler("manifest.json").version, v);
  assert.equal(ler("package-lock.json").version, v);
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(index, /VERSAO\s*=\s*"\d/);
});

test("todas as ferramentas têm título e anotações de leitura", () => {
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  const nomes = [...index.matchAll(/registerTool\(\s*"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(nomes, ["buscar_jurisprudencia_tjto", "obter_ementa_tjto", "obter_inteiro_teor_tjto", "verificar_citacao_tjto"]);
  assert.equal((index.match(/readOnlyHint: true, openWorldHint: true, idempotentHint: true/g) ?? []).length, 4);
  assert.equal((index.match(/title: "/g) ?? []).length, 4);
});

// ---------- Respostas reais do portal (salvas pelo teste real de 06/12/2026) ----------
const bruto = (nome) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url));
const ID_REAL = "a5f78d81fb4d50919df7581c1d20ff1c";

test("portal real: lê os 5 julgados, todas as citações oficiais e as contagens", () => {
  const html = bruto("portal-resultados.html").toString("utf8");
  const r = lerResultados(html);
  assert.equal(r.julgados.length, 5);
  assert.equal(r.total, 6541);
  assert.ok(r.julgados.every((j) => /^\(TJTO , .*juntado aos autos em .*\)$/.test(j.citacaoOficial)));
  assert.ok(r.julgados.every((j) => !j.ementa.includes("(TJTO ,")), "a citação sai da ementa");
  const j = r.julgados[0];
  assert.equal(j.id, ID_REAL);
  assert.equal(j.processo, "0027636-98.2025.8.27.2729");
  assert.equal(j.relator, "ADOLFO AMARO MENDES");
  assert.ok(Object.keys(lerContagensReal(html)).length >= 5);
});

test("portal real: ementa.php e documento.php (ISO-8859-1), com a mesma citação da busca", async () => {
  const c = new ClienteTJTO(fakeFetch([
    { body: bruto("portal-ementa.json"), headers: { "content-type": "application/json; charset=UTF-8" } },
    { body: bruto("portal-documento.html"), headers: { "content-type": "text/html; charset=ISO-8859-1" } },
  ]), rapido);
  const e = await c.ementa(ID_REAL);
  const busca = lerResultados(bruto("portal-resultados.html").toString("utf8")).julgados[0];
  assert.equal(e.citacao.replace(/\s+/g, " "), busca.citacaoOficial.replace(/\s+/g, " "));
  const t = await c.inteiroTeor(ID_REAL);
  assert.ok(t.length > 5000);
  assert.doesNotMatch(t, /�/);
});

test("portal real: verificar acha na ementa e, para trecho do voto, no inteiro teor", async () => {
  const f = fakeFetch([
    { body: bruto("portal-resultados.html") },
    { body: bruto("portal-documento.html"), headers: { "content-type": "text/html; charset=ISO-8859-1" } },
  ]);
  const c = new ClienteTJTO(f, rapido);
  const busca = await c.buscar({ termo: "dano moral E negativação", porPagina: 5 });
  const ementa = busca.julgados[0].ementa.replace(/\s+/g, " ");
  const r1 = await verificarCitacao(c, ID_REAL, ementa.slice(100, 220));
  assert.equal(r1.valido, "sim");
  assert.equal(f.chamadas.length, 1);
  // um trecho que está no inteiro teor e não na ementa
  const { htmlParaTexto: h } = await import("../dist/tjto.js");
  const teor = h(new TextDecoder("iso-8859-1").decode(bruto("portal-documento.html"))).replace(/\s+/g, " ");
  const normal = (s) => normalizarTrecho(s);
  let trecho = "";
  for (let i = 2000; i < teor.length - 200 && !trecho; i += 500) {
    const cand = teor.slice(i, i + 120).replace(/^\S*\s/, "").replace(/\s\S*$/, "");
    if (!normal(busca.julgados[0].ementa).includes(normal(cand))) trecho = cand;
  }
  const r2 = await verificarCitacao(c, ID_REAL, trecho);
  assert.equal(r2.valido, "sim");
  assert.equal(r2.campo, "inteiro teor");
  assert.equal(f.chamadas.length, 2);
});

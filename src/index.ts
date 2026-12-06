#!/usr/bin/env node
/**
 * Servidor MCP "Jurisprudência TJTO".
 * Ferramentas: buscar_jurisprudencia_tjto, obter_ementa_tjto, obter_inteiro_teor_tjto.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { descreverFiltros, LEMBRETE_RESPOSTA } from "./filtros.js";
import { resumir, resumoEmenta } from "./resumir.js";
import { ClienteTJTO, ErroPortal, type Contagens, type Julgado, type ResultadoBusca } from "./tjto.js";

const VERSAO = "0.4.2";
const cliente = new ClienteTJTO();

const server = new McpServer(
  { name: "jurisprudencia-tjto", version: VERSAO },
  {
    instructions:
      "Pesquisa no portal oficial de jurisprudência do Tribunal de Justiça do Tocantins (jurisprudencia.tjto.jus.br). " +
      "Use buscar_jurisprudencia_tjto para encontrar julgados; a busca já traz a citação oficial e a ementa de cada julgado; obter_inteiro_teor_tjto traz o texto completo e obter_ementa_tjto, a ementa inteira quando ela vier cortada. " +
      "REGRA DE PRECISÃO: use somente informações oficiais devolvidas pelas ferramentas, exatamente como vieram do portal. Nunca monte, complete, corrija ou reformate citações. " +
      "Para citar um julgado, use apenas a 'Citação oficial' publicada pelo portal, transcrita literalmente. Ela já vem em cada resultado de buscar_jurisprudencia_tjto, então NÃO chame obter_ementa_tjto só para obter citações. Se um resultado vier sem citação oficial, diga isso claramente e apresente só os dados do portal, sem montar citação. " +
      "Não invente julgados, números, datas, relatores, valores ou teses: tudo o que afirmar sobre um julgado deve estar no texto devolvido pelas ferramentas. Ementas longas vêm com o começo e o final (dispositivo e valores) e um aviso de trecho omitido PELO CONECTOR, não pelo portal: nunca diga que o portal cortou a ementa. Se o trecho omitido for necessário, use obter_ementa_tjto ou aumente tamanho_maximo_ementa. " +
      "O portal bloqueia por cerca de 10 minutos quem faz muitas consultas seguidas, e o conector limita as consultas a 4 a cada 2 minutos. Por isso: prefira uma busca bem formulada (com E e aspas) a várias buscas parecidas; use obter_ementa_tjto só em último caso (ementa cortada que precise ser lida inteira); faça uma chamada por vez, nunca em paralelo. Se vier aviso de bloqueio ou de limite, não tente de novo: responda com o que já tem, deixando claro o que ficou sem citação oficial, e informe o horário para tentar outra vez. " +
      "FILTROS SÓ A PEDIDO: não restrinja a busca além do que a pessoa pediu. Use instância, datas, somente_ementa, assuntos, classes, competências, órgãos julgadores e magistrados apenas quando a pessoa pedir esse recorte (ex.: 'só da 2ª Turma Recursal', 'de 2024 para cá'). Num pedido genérico, busque em todo o portal, sem filtros. Se achar que um filtro ajudaria, sugira à pessoa em vez de aplicá-lo. Sempre informe à pessoa a linha de filtros aplicados que vem no topo do resultado. " +
      "TERMO: pesquise com as palavras da pessoa; não acrescente palavras ao termo (ex.: 'dano moral') sem ela pedir. Para refinar, sugira. " +
      "SEM DEDUÇÕES: afirme somente o que está escrito no texto devolvido pelo portal. Não deduza comarca, origem, vara, valores, resultado ou outro dado a partir do número do processo ou de qualquer outro dado. Não apresente tendências, padrões, médias ou posição do tribunal que não estejam escritos numa ementa; relate o que cada julgado diz, com a citação oficial. Se algo não estiver no texto, diga que o portal não traz essa informação. " +
      "Fatos de fora do portal (natureza jurídica de instituições, competência, leis ou temas não citados nas ementas) e argumentos, raciocínios a contrario ou estratégias para o caso da pessoa nunca podem aparecer misturados ao que o portal diz: só em seção separada e rotulada ('Fora do portal (conhecimento do Claude, conferir)' ou 'Análise do Claude (não consta do portal)').",
  },
);

const LIMITE_EMENTA = 15000;


function formatarJulgado(j: Julgado, n: number, maxEmenta: number, modo: "completo" | "resumo" = "completo"): string {
  const linhas = [`### ${n}. Processo ${j.processo || "(sem número)"}`];
  const add = (rotulo: string, valor: string) => valor && linhas.push(`- **${rotulo}:** ${valor}`);
  add("Classe", j.classe);
  add("Tipo de julgamento", j.tipoJulgamento);
  add("Relator(a)", j.relator);
  add("Órgão julgador", j.orgaoJulgador);
  add("Competência", j.competencia);
  add("Assunto", j.assunto);
  add("Data do julgamento", j.dataJulgamento);
  add("Data de autuação", j.dataAutuacao);
  for (const [k, v] of Object.entries(j.outrosCampos)) add(k, v);
  add("Inteiro teor", j.linkInteiroTeor);
  add("Processo no e-Proc", j.linkProcesso);
  add("id (para obter ementa/inteiro teor)", j.id);
  linhas.push(
    j.citacaoOficial
      ? `- **Citação oficial (publicada pelo portal, transcrever literalmente):** ${j.citacaoOficial}`
      : "- **Citação oficial:** o portal não publicou citação para este documento (comum em sentenças e decisões monocráticas). Não monte uma.",
  );
  if (j.ementa) {
    const texto = modo === "resumo" ? resumoEmenta(j.ementa) : resumir(j.ementa, maxEmenta);
    linhas.push("", modo === "resumo" ? "Ementa (cabeçalho e parte final, como publicadas no portal):" : "Ementa, como publicada no portal:", `> ${texto.replace(/\n/g, "\n> ")}`);
  }
  return linhas.join("\n");
}

function formatarBusca(r: ResultadoBusca, maxEmenta: number, modo: "completo" | "resumo" = "completo", filtros = ""): string {
  if (!r.julgados.length) {
    return `${filtros ? filtros + "\n\n" : ""}Nenhum julgado encontrado no portal do TJTO com esses critérios${r.total ? ` nesta página (total: ${r.total})` : ""}. Tente outros termos (o portal trata espaço como "OU"; use E para exigir todas as palavras e "aspas" para frase exata) ou outro tipo de documento.`;
  }
  const inicio = (r.pagina - 1) * r.porPagina + 1;
  const fim = inicio + r.julgados.length - 1;
  const totalPaginas = r.total ? Math.ceil(r.total / r.porPagina) : null;
  const cabecalho =
    `**${r.total ?? "?"} julgado(s) encontrado(s)** no portal do TJTO. Mostrando ${inicio} a ${fim}` +
    (totalPaginas ? ` (página ${r.pagina} de ${totalPaginas}).` : ".") +
    (r.tempoMs != null ? ` Consulta ao portal: ${(r.tempoMs / 1000).toFixed(1)} s.` : " Resultado reaproveitado de uma consulta recente (sem nova consulta ao portal).");
  return [cabecalho + (filtros ? `\n${filtros}` : ""), "", ...r.julgados.map((j, i) => formatarJulgado(j, inicio + i, maxEmenta, modo)), "", `Fonte: portal de jurisprudência do TJTO. Ver a busca no site (sem os filtros): ${r.linkConsulta}`].join("\n\n");
}

function formatarContagens(c: Contagens): string {
  const grupos = Object.entries(c);
  if (!grupos.length) return "## Contagens\nO portal não trouxe contagens para esta busca.";
  const partes = ["## Contagens do portal para toda a busca (não só esta página)", "Os nomes abaixo são os exatos que o portal aceita nos filtros."];
  for (const [grupo, lista] of grupos) {
    const max = grupo === "Ano do julgamento" ? 30 : 15;
    const itens = lista.slice(0, max).map((x) => `${x.nome} (${x.quantidade})`).join("; ");
    partes.push(`- **${grupo}:** ${itens}${lista.length > max ? `; e mais ${lista.length - max}` : ""}`);
  }
  return partes.join("\n");
}

function erro(e: unknown) {
  const msg = e instanceof ErroPortal ? e.message : `Erro inesperado: ${(e as Error)?.message ?? String(e)}`;
  return { content: [{ type: "text" as const, text: msg }], isError: true };
}

server.registerTool(
  "buscar_jurisprudencia_tjto",
  {
    title: "Buscar jurisprudência no TJTO",
    description:
      "Pesquisa acórdãos, decisões monocráticas ou sentenças no portal oficial de jurisprudência do TJ do Tocantins. " +
      "Devolve, para cada julgado, numa única consulta: número do processo, classe, relator, competência, assunto, datas, a CITAÇÃO OFICIAL publicada pelo portal, a ementa e links. " +
      'Sintaxe do termo: espaço = OU; "E" exige todas as palavras (ex.: dano E moral E bancário); "NÃO" exclui; "aspas" para frase exata. ' +
      'Atenção: é busca por texto e não entende negação nem sentido; "in re ipsa" também traz julgados que dizem que o dano NÃO é in re ipsa. Leia a ementa antes de classificar um julgado. ' +
      'Filtros (instância, datas, somente_ementa, assuntos, classes, competências, órgãos, magistrados) só quando a pessoa pedir esse recorte; num pedido genérico, não use nenhum. ' +
      'Use modo "resumo" para varrer muitos resultados com respostas curtas (cabeçalho e parte final da ementa, com a citação oficial).',
    inputSchema: {
      termo: z.string().optional().describe('Palavras ou expressão a pesquisar. Ex.: "plano de saúde" E negativa E cobertura'),
      tipo: z
        .enum(["acordaos", "decisoes_monocraticas", "sentencas"])
        .default("acordaos")
        .describe("Tipo de documento. Padrão: acordaos."),
      instancia: z.enum(["todas", "1", "2"]).default("todas").describe("Grau de jurisdição: 1, 2 ou todas (padrão)."),
      data_inicio: z.string().optional().describe("Data inicial do julgamento (DD/MM/AAAA)."),
      data_fim: z.string().optional().describe("Data final do julgamento (DD/MM/AAAA)."),
      numero_processo: z.string().optional().describe("Número do processo (formato CNJ), para achar julgados de um processo específico."),
      somente_ementa: z.boolean().default(false).describe("Se true, procura o termo só no texto da ementa. Use só se a pessoa pedir."),
      ordenacao: z.enum(["relevancia", "recentes", "antigos"]).default("relevancia").describe("Ordem dos resultados."),
      pagina: z.number().int().min(1).default(1).describe("Página de resultados (começa em 1)."),
      resultados_por_pagina: z.number().int().min(1).max(20).default(10).describe("Quantos julgados por página (1 a 20)."),
      assuntos: z.array(z.string()).optional().describe('Filtra por assunto da tabela do CNJ, com o nome EXATO usado pelo portal (ex.: "Atraso de vôo", "Cancelamento de vôo", "Overbooking"). Para descobrir os nomes, faça a busca com contagens=true.'),
      classes: z.array(z.string()).optional().describe('Filtra por classe processual, nome exato do portal (ex.: "Apelação Cível", "Recurso Inominado Cível").'),
      competencias: z.array(z.string()).optional().describe('Filtra por competência, nome exato do portal (ex.: "TURMAS DAS CAMARAS CIVEIS", "TURMAS RECURSAIS", "CAMARAS DE DIREITO PÚBLICO").'),
      orgaos_julgadores: z.array(z.string()).optional().describe('Filtra por órgão julgador, nome exato do portal (ex.: "SEC. 2ª TURMA RECURSAL", "1ª TURMA DA 2ª CÂMARA CÍVEL").'),
      magistrados: z.array(z.string()).optional().describe("Filtra por relator(a)/juiz(a), nome exato em maiúsculas como no portal."),
      contagens: z
        .boolean()
        .default(false)
        .describe("Se true, inclui as contagens do portal para TODA a busca (não só a página): por ano, competência, órgão julgador, classe, assunto e relator. Dá a visão de conjunto e os nomes exatos para filtrar, sem paginar."),
      modo: z
        .enum(["completo", "resumo"])
        .default("completo")
        .describe('"completo": ementa até tamanho_maximo_ementa. "resumo": só o cabeçalho e a parte final (dispositivo, tese, valores) de cada ementa, para varrer mais resultados com menos texto.'),
      tamanho_maximo_ementa: z
        .number()
        .int()
        .min(100)
        .max(8000)
        .default(4000)
        .describe("Tamanho máximo de cada ementa. Ementas maiores vêm com o começo e o final (dispositivo e valores), e o meio omitido com aviso."),
    },
    annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  },
  async (a) => {
    try {
      const r = await cliente.buscar({
        termo: a.termo,
        tipo: a.tipo,
        instancia: a.instancia,
        dataInicio: a.data_inicio,
        dataFim: a.data_fim,
        numeroProcesso: a.numero_processo,
        somenteEmenta: a.somente_ementa,
        ordenacao: a.ordenacao,
        pagina: a.pagina,
        porPagina: a.resultados_por_pagina,
        assuntos: a.assuntos,
        classes: a.classes,
        competencias: a.competencias,
        orgaosJulgadores: a.orgaos_julgadores,
        magistrados: a.magistrados,
      });
      let texto = formatarBusca(r, a.tamanho_maximo_ementa, a.modo, descreverFiltros(a));
      if (a.contagens) texto += "\n\n" + formatarContagens(r.contagens);
      texto += "\n\n" + LEMBRETE_RESPOSTA;
      return { content: [{ type: "text", text: texto }] };
    } catch (e) {
      return erro(e);
    }
  },
);

server.registerTool(
  "obter_ementa_tjto",
  {
    title: "Obter ementa completa (TJTO)",
    description:
      "Devolve a ementa completa e a citação oficial de um julgado do TJTO, exatamente como o portal as publica, a partir do id da busca. " +
      "A busca já traz a citação oficial de cada resultado; use esta ferramenta só quando a ementa da busca vier cortada e for preciso lê-la inteira.",
    inputSchema: { id: z.string().min(8).describe("O id do julgado, como aparece no resultado da busca.") },
    annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  },
  async ({ id }) => {
    try {
      const r = await cliente.ementa(id.trim());
      const partes = [
        r.processo ? `**Processo:** ${r.processo}` : "",
        "Fonte: portal oficial de jurisprudência do TJTO (ementa.php).",
        "**Ementa:**",
        r.ementa
          ? r.ementa.length > LIMITE_EMENTA
            ? `${r.ementa.slice(0, LIMITE_EMENTA).trimEnd()}…\n[Texto cortado em ${LIMITE_EMENTA} de ${r.ementa.length} caracteres. Em sentenças e decisões monocráticas, o portal põe a decisão inteira no lugar da ementa: use obter_inteiro_teor_tjto para ler tudo.]`
            : r.ementa
          : "(o portal não trouxe texto de ementa para este documento)",
        r.citacao
          ? `\n**Citação oficial (rodapé da ementa no portal, transcrever literalmente):** ${r.citacao}`
          : "\n**Citação oficial:** o portal não publicou citação para este documento. Não monte uma; cite apenas os dados acima, informando a fonte.",
        `\n**Inteiro teor:** https://jurisprudencia.tjto.jus.br/documento.php?uuid=${encodeURIComponent(id.trim())}`,
      ];
      return { content: [{ type: "text", text: partes.filter(Boolean).join("\n") }] };
    } catch (e) {
      return erro(e);
    }
  },
);

server.registerTool(
  "obter_inteiro_teor_tjto",
  {
    title: "Obter inteiro teor (TJTO)",
    description:
      "Devolve o texto completo (relatório, voto e acórdão) de um julgado do TJTO, a partir do id da busca. Textos longos vêm em partes: use 'a_partir_de' para continuar a leitura.",
    inputSchema: {
      id: z.string().min(8).describe("O id do julgado, como aparece no resultado da busca."),
      a_partir_de: z.number().int().min(0).default(0).describe("Posição (em caracteres) a partir da qual ler. Use o valor indicado no fim da parte anterior."),
      tamanho: z.number().int().min(1000).max(100000).default(30000).describe("Quantos caracteres devolver nesta parte."),
    },
    annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  },
  async ({ id, a_partir_de, tamanho }) => {
    try {
      const texto = await cliente.inteiroTeor(id.trim());
      const parte = texto.slice(a_partir_de, a_partir_de + tamanho);
      const fim = a_partir_de + parte.length;
      const rodape =
        fim < texto.length
          ? `\n\n[Parte de ${a_partir_de} a ${fim} de ${texto.length} caracteres. Para continuar, chame de novo com a_partir_de=${fim}.]`
          : `\n\n[Fim do documento: ${texto.length} caracteres.]`;
      const fonte = `Fonte: texto do portal do TJTO, https://jurisprudencia.tjto.jus.br/documento.php?uuid=${encodeURIComponent(id.trim())}\n\n`;
      return { content: [{ type: "text", text: fonte + parte + rodape }] };
    } catch (e) {
      return erro(e);
    }
  },
);

await server.connect(new StdioServerTransport());

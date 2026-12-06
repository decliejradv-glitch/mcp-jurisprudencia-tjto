#!/usr/bin/env node
/**
 * Servidor MCP "Jurisprudência TJTO".
 * Ferramentas: buscar_jurisprudencia_tjto, obter_ementa_tjto, obter_inteiro_teor_tjto, verificar_citacao_tjto.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createRequire } from "node:module";
import { lerConfig } from "./config.js";
import { descreverFiltros, LEMBRETE_RESPOSTA } from "./filtros.js";
import { formatarVerificacao, verificarCitacao } from "./verificar.js";
import { formatarBusca, formatarContagens } from "./formatar.js";
import { resumir } from "./resumir.js";
import { ClienteTJTO, ErroPortal, ErroPrazo } from "./tjto.js";

// A versão fica só no package.json (um teste confere o manifest.json).
const VERSAO: string = createRequire(import.meta.url)("../package.json").version;
const cliente = new ClienteTJTO(fetch, lerConfig());

const server = new McpServer(
  { name: "jurisprudencia-tjto", version: VERSAO },
  {
    instructions:
      "Pesquisa no portal oficial de jurisprudência do Tribunal de Justiça do Tocantins (jurisprudencia.tjto.jus.br). " +
      "Ferramentas: buscar_jurisprudencia_tjto encontra julgados e já traz, numa só consulta, a citação oficial e a ementa de cada um; obter_ementa_tjto traz a ementa inteira quando ela vier cortada; obter_inteiro_teor_tjto traz o texto completo; verificar_citacao_tjto confere se um trecho aparece literalmente no julgado. " +
      "REGRAS: " +
      "(a) Use somente o que as ferramentas devolveram, exatamente como veio do portal. Não invente julgados, números, datas, relatores, valores ou teses. Para citar, use apenas a 'Citação oficial' publicada pelo portal, transcrita literalmente; nunca monte, complete, corrija ou reformate citações. Ela já vem em cada resultado da busca: não chame obter_ementa_tjto só para obtê-la. Se um resultado vier sem citação oficial, diga isso e apresente só os dados do portal. Ementas longas vêm com começo e final e um aviso de trecho omitido PELO CONECTOR, não pelo portal: nunca diga que o portal cortou a ementa. " +
      "(b) SEM DEDUÇÕES: não deduza comarca, vara, origem, valor ou resultado a partir do número do processo ou de qualquer outro dado. Não afirme tendência, padrão, média ou 'o tribunal entende' que não esteja escrito numa ementa; relate o que cada julgado diz. Se algo não estiver no texto, diga que o portal não traz essa informação. " +
      "(c) FILTROS SÓ A PEDIDO: use instância, datas, somente_ementa, assuntos, classes, competências, órgãos julgadores e magistrados apenas quando a pessoa pedir esse recorte (ex.: 'só da 2ª Turma Recursal', 'de 2024 para cá'). Num pedido genérico, busque em todo o portal, sem filtros. Se um filtro ajudaria, sugira-o em vez de aplicá-lo. Informe sempre a linha de termo e filtros do topo do resultado. " +
      "(d) TERMO: pesquise com as palavras da pessoa, sem acrescentar termos (ex.: 'dano moral') que ela não pediu. Para refinar, sugira. Neste portal, espaço = OU; E exige todas; NÃO exclui; aspas = frase exata. " +
      "(e) ZERO RESULTADOS: diga que não houve resultado com aqueles critérios e sugira reformulações (sinônimos com o operador certo, menos filtros, outro tipo de documento). Não refaça buscas por conta própria. " +
      "(f) Conhecimento de fora do portal (natureza jurídica de instituições, competência, leis ou temas não citados nas ementas) só numa seção com o título 'Fora do portal (conhecimento do Claude, conferir)'. Argumentos, raciocínios a contrario, distinções e estratégia para o caso só se a pessoa pedir, numa seção 'Análise do Claude (não consta do portal)'. Nunca misture isso ao que o portal diz. " +
      "(g) Antes de pôr um trecho entre aspas numa peça, confira-o com verificar_citacao_tjto. " +
      "(h) ERRO, BLOQUEIO OU LIMITE: o portal bloqueia por cerca de 10 minutos quem faz muitas consultas seguidas, e o conector limita as consultas a 4 a cada 2 minutos. Prefira uma busca bem formulada a várias parecidas; faça uma chamada por vez, nunca em paralelo. Se vier aviso de erro, bloqueio, limite ou prazo, não insista nem invente: responda com o que já tem, deixando claro o que ficou sem conferir, e informe o horário para tentar de novo.",
  },
);

const LIMITE_EMENTA = 15000;


function erro(e: unknown) {
  if (e instanceof ErroPrazo) {
    return {
      content: [{ type: "text" as const, text: `${e.message} Nada foi devolvido por esta chamada. Espere cerca de 1 minuto e tente de novo; não refaça várias chamadas seguidas.` }],
      isError: true,
    };
  }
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
      const prazo = cliente.novoPrazo();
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
      }, prazo);
      const linhaFiltros = descreverFiltros(a);
      let texto = formatarBusca(r, a.tamanho_maximo_ementa, a.modo, linhaFiltros, linhaFiltros.includes("Filtros aplicados"));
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
      const r = await cliente.ementa(id.trim(), cliente.novoPrazo());
      const partes = [
        r.processo ? `**Processo:** ${r.processo}` : "",
        "Fonte: portal oficial de jurisprudência do TJTO (ementa.php).",
        "**Ementa:**",
        r.ementa
          ? resumir(
              r.ementa,
              LIMITE_EMENTA,
              "Em sentenças e decisões monocráticas, o portal põe a decisão inteira no lugar da ementa: use obter_inteiro_teor_tjto para ler tudo",
            )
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
      const texto = await cliente.inteiroTeor(id.trim(), cliente.novoPrazo());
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

server.registerTool(
  "verificar_citacao_tjto",
  {
    title: "Verificar citação (TJTO)",
    description:
      "Confere se um trecho aparece literalmente no texto oficial de um julgado do TJTO, antes de usá-lo entre aspas numa peça. " +
      "Procura na ementa (a da busca recente, sem nova consulta, ou ementa.php) e, se não achar, no inteiro teor. " +
      "Ignora só acentos, maiúsculas, espaços, aspas e travessões; troca ou omissão de palavras reprova. " +
      "Devolve: válido (sim, não ou não confirmado), onde achou, motivo, quais textos foram de fato conferidos e o link do inteiro teor.",
    inputSchema: {
      id: z.string().min(8).describe("O id do julgado, como aparece no resultado da busca."),
      trecho: z.string().min(1).describe("O trecho exato que se pretende citar entre aspas (mínimo de 15 caracteres)."),
    },
    annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
  },
  async ({ id, trecho }) => {
    try {
      const r = await verificarCitacao(cliente, id.trim(), trecho, cliente.novoPrazo());
      return { content: [{ type: "text", text: formatarVerificacao(r, trecho) }] };
    } catch (e) {
      return erro(e);
    }
  },
);

await server.connect(new StdioServerTransport());

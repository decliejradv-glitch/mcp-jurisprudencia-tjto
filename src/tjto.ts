/**
 * Cliente do portal de jurisprudência do TJTO (https://jurisprudencia.tjto.jus.br).
 *
 * O portal não tem API pública. A busca é um formulário (POST consulta.php) que
 * devolve HTML; a ementa sai em JSON (ementa.php) e o inteiro teor em HTML
 * (documento.php). O portal recusa (HTTP 403) quem não se apresenta como
 * navegador e, depois de muitas buscas seguidas do mesmo endereço, pede uma
 * verificação anti-robô (AWS WAF). Este cliente não tenta contornar essa
 * verificação: ele espera entre pedidos, guarda respostas recentes e avisa.
 */
import * as cheerio from "cheerio";
import { PADRAO, type Config } from "./config.js";

export const BASE = "https://jurisprudencia.tjto.jus.br";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
// Intervalo, orçamento, pausa após bloqueio, tempo-limite e prazo total ficam em
// config.ts (padrões medidos no portal, ajustáveis por variável de ambiente).
// Pedidos simultâneos entram numa fila e saem um de cada vez, com pausa e um
// pequeno sorteio, para não parecer robô.
const VARIACAO_MS = 1000;
const VALIDADE_CACHE_MS = 10 * 60 * 1000;

export type TipoDocumento = "acordaos" | "decisoes_monocraticas" | "sentencas";
export type Instancia = "todas" | "1" | "2";
export type Ordenacao = "relevancia" | "recentes" | "antigos";

const TIPO_PARA_PORTAL: Record<TipoDocumento, string> = {
  acordaos: "1",
  decisoes_monocraticas: "2",
  sentencas: "3",
};
const ORDENACAO_PARA_PORTAL: Record<Ordenacao, string> = {
  relevancia: "RELEV",
  recentes: "DESC",
  antigos: "ASC",
};

export interface FiltrosBusca {
  termo?: string;
  tipo?: TipoDocumento;
  instancia?: Instancia;
  dataInicio?: string;
  dataFim?: string;
  numeroProcesso?: string;
  somenteEmenta?: boolean;
  ordenacao?: Ordenacao;
  /** Filtros do próprio portal (facetas), pelos nomes exatos que o portal usa. */
  assuntos?: string[];
  classes?: string[];
  competencias?: string[];
  orgaosJulgadores?: string[];
  magistrados?: string[];
  pagina?: number;
  porPagina?: number;
}

export interface Julgado {
  id: string;
  processo: string;
  classe: string;
  tipoJulgamento: string;
  assunto: string;
  competencia: string;
  relator: string;
  orgaoJulgador: string;
  dataAutuacao: string;
  dataJulgamento: string;
  ementa: string;
  /** Citação oficial exatamente como o portal a publica no fim da ementa; vazia se não houver. */
  citacaoOficial: string;
  outrosCampos: Record<string, string>;
  linkInteiroTeor: string;
  linkProcesso: string;
}

/** Contagens que o portal mostra ao lado da busca (facetas), por grupo. */
export type Contagens = Record<string, { nome: string; quantidade: number }[]>;

const NOMES_FACETAS: Record<string, string> = {
  competencia: "Competência",
  orgao_colegiado: "Órgão julgador",
  classe: "Classe",
  tipo_julgamento: "Tipo de julgamento",
  assuntos: "Assunto",
  magistrado: "Relator(a) / Juiz(a)",
  data_julgamento: "Ano do julgamento",
};

/** Lê as facetas (filtros com contagem) da página de resultados. */
export function lerContagens(html: string): Contagens {
  const $ = cheerio.load(html);
  const grupos: Record<string, Map<string, number>> = {};
  const mesesVistos = new Set<string>();
  $("input.opt_add_filter").each((_, el) => {
    const nomeCampo = $(el).attr("name") ?? "";
    const id = $(el).attr("id");
    const rotulo = limpar((id ? $(`label[for="${id}"]`) : $(el).siblings("label")).first().text());
    const qtd = rotulo.match(/\((\d[\d.]*)\)\s*$/);
    if (!qtd) return;
    const quantidade = Number(qtd[1].replace(/\./g, ""));
    let grupo: string, nome: string;
    const m = nomeCampo.match(/^fq_(\w+)\[(.*)\]$/);
    if (m) [grupo, nome] = [m[1], m[2]];
    else if (nomeCampo === "fq_data_julgamento") {
      const ano = ($(el).attr("value") ?? "").match(/(\d{4})/)?.[1];
      if (!ano) return;
      [grupo, nome] = ["data_julgamento", ano];
    } else return;
    if (!NOMES_FACETAS[grupo]) return;
    const mapa = (grupos[grupo] ??= new Map());
    if (grupo === "data_julgamento") {
      // O portal agrupa por mês; somamos por ano. Cada mês aparece duas vezes (duas ordenações).
      const chaveMes = `${nome}|${$(el).attr("value")}`;
      if (mesesVistos.has(chaveMes)) return;
      mesesVistos.add(chaveMes);
      mapa.set(nome, (mapa.get(nome) ?? 0) + quantidade);
    } else if (!mapa.has(nome)) mapa.set(nome, quantidade);
  });
  const resultado: Contagens = {};
  for (const [grupo, mapa] of Object.entries(grupos)) {
    const lista = [...mapa.entries()].map(([nome, quantidade]) => ({ nome, quantidade }));
    lista.sort((a, b) => (grupo === "data_julgamento" ? Number(b.nome) - Number(a.nome) : b.quantidade - a.quantidade));
    resultado[NOMES_FACETAS[grupo]] = lista;
  }
  return resultado;
}

export interface ResultadoBusca {
  total: number | null;
  pagina: number;
  porPagina: number;
  julgados: Julgado[];
  linkConsulta: string;
  contagens: Contagens;
  /** Tempo da consulta ao portal, em ms; ausente quando veio do cache. */
  tempoMs?: number;
}

export class ErroPortal extends Error {}
/** O prazo total da chamada acabou antes de terminar: o chamador pode devolver resultado parcial. */
export class ErroPrazo extends ErroPortal {}

/** Converte DD/MM/AAAA, DD-MM-AAAA ou AAAA-MM-DD para DD/MM/AAAA, recusando datas impossíveis. */
export function normalizarData(valor: string | undefined): string {
  if (!valor) return "";
  const v = valor.trim();
  let d: number, m: number, a: number;
  let r = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (r) [d, m, a] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = v.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/))) [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else throw new ErroPortal(`Data inválida: "${valor}". Use o formato DD/MM/AAAA.`);
  const data = new Date(Date.UTC(a, m - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) {
    throw new ErroPortal(`Data inexistente: "${valor}". Confira dia e mês (formato DD/MM/AAAA).`);
  }
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}`;
}

const paraOrdenar = (ddmmaaaa: string) => ddmmaaaa.split("/").reverse().join("");

function hojeEmBrasilia(): string {
  return new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
}

/**
 * Período de julgamento efetivamente enviado ao portal. O portal só aplica o
 * período com as duas pontas, então a que faltar é completada (01/01/1900 ou
 * hoje em Brasília) e marcada, para aparecer na linha de filtros.
 */
export function periodoEfetivo(inicio?: string, fim?: string): { inicio: string; fim: string; completada: "inicio" | "fim" | null } {
  let ini = normalizarData(inicio);
  let fi = normalizarData(fim);
  let completada: "inicio" | "fim" | null = null;
  if (ini && !fi) [fi, completada] = [hojeEmBrasilia(), "fim"];
  if (fi && !ini) [ini, completada] = ["01/01/1900", "inicio"];
  if (ini && fi && paraOrdenar(ini) > paraOrdenar(fi)) {
    throw new ErroPortal(`A data inicial (${ini}) é posterior à data final (${fi}).`);
  }
  return { inicio: ini, fim: fi, completada };
}

/** Monta o corpo do formulário de busca, como o próprio site envia. */
export function montarFormulario(f: FiltrosBusca): URLSearchParams {
  const porPagina = Math.min(Math.max(f.porPagina ?? 10, 1), 20);
  const pagina = Math.max(f.pagina ?? 1, 1);
  const { inicio: dataIni, fim: dataFim } = periodoEfetivo(f.dataInicio, f.dataFim);
  const form = new URLSearchParams({
    start: String((pagina - 1) * porPagina),
    rows: String(porPagina),
    type_minuta_selected: TIPO_PARA_PORTAL[f.tipo ?? "acordaos"],
    q: f.termo ?? "",
    tip_criterio_inst: f.instancia && f.instancia !== "todas" ? f.instancia : "",
    tip_criterio_data: ORDENACAO_PARA_PORTAL[f.ordenacao ?? "relevancia"],
    numero_processo: f.numeroProcesso ?? "",
    tempo_julgados: dataIni || dataFim ? "pers" : "",
    dat_jul_ini: dataIni,
    dat_jul_fim: dataFim,
  });
  if (f.somenteEmenta) form.set("soementa", "on");
  const facetas: [string, string[] | undefined][] = [
    ["assuntos", f.assuntos],
    ["classe", f.classes],
    ["competencia", f.competencias],
    ["orgao_colegiado", f.orgaosJulgadores],
    ["magistrado", f.magistrados],
  ];
  for (const [campo, valores] of facetas) {
    for (const v of valores ?? []) if (v.trim()) form.append(`fq_${campo}[${v.trim()}]`, "on");
  }
  return form;
}

const limpar = (s: string) => s.replace(/ /g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

/** Lê a página de resultados da busca. Devolve null se não for a página esperada. */
export function lerResultados(html: string, tipo: TipoDocumento = "acordaos"): { total: number | null; julgados: Julgado[] } | null {
  const $ = cheerio.load(html);
  const painel = $(".panel-document").first();
  if (!painel.length) return null;

  let total: number | null = null;
  const aba = $(`li[type_minuta="${TIPO_PARA_PORTAL[tipo]}"] .num_minuta`).first();
  const textoTotal = aba.length ? aba.text() : (html.match(/\((\d[\d.]*)\s*resultados?\)/i)?.[0] ?? "");
  const numero = textoTotal.match(/(\d[\d.]*)/);
  if (numero) total = Number(numero[1].replace(/\./g, ""));

  const julgados: Julgado[] = [];
  painel.find(".container.align-self-center").each((_, el) => {
    const card = $(el);
    const id =
      card.find("[data-id]").first().attr("data-id") ??
      (card.find("[id^=content_]").first().attr("id") ?? "").replace(/^content_/, "");

    const campos: Record<string, string> = {};
    card.find("table tr").each((_, tr) => {
      const tds = $(tr).find("td");
      if (tds.length >= 2) {
        const chave = limpar($(tds[0]).text()).replace(/:$/, "");
        if (chave) campos[chave] = limpar($(tds[1]).text());
      }
    });

    const rotuloProcesso = limpar(card.find(".label-processo").first().text());
    const processo =
      rotuloProcesso.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/)?.[0] ??
      rotuloProcesso.match(/[\d.-]{10,}/)?.[0] ??
      rotuloProcesso;

    const ementaEl = id ? card.find(`#content_${id}`) : card.find(".content_ementa");
    const caixa = (ementaEl.length ? ementaEl : card.find(".content_ementa")).first();
    // O portal publica a citação oficial no fim da ementa, em negrito:
    // <b>(TJTO , Classe, número, Rel. NOME , julgado em ..., juntado aos autos em ...)</b>.
    // Ela é separada da ementa e repassada sem nenhuma alteração além de espaços.
    let citacaoOficial = "";
    caixa.find("b, strong").each((_, b) => {
      const t = limpar($(b).text());
      if (/^\(TJTO\b[\s\S]*\)$/.test(t)) {
        citacaoOficial = t;
        $(b).remove();
      }
    });
    caixa.find("br").replaceWith("\n");
    const ementa = limpar(caixa.text());

    const pegar = (...nomes: string[]) => {
      for (const n of nomes) if (campos[n]) return campos[n];
      return "";
    };
    const conhecidos = new Set([
      "Classe", "Tipo Julgamento", "Assunto(s)", "Assunto", "Competência", "Relator", "Relatora", "Relator(a)", "Juiz", "Juíza", "Juiz(a)",
      "Órgão Julgador", "Orgão Julgador", "Data Autuação", "Data Julgamento",
    ]);
    const outrosCampos = Object.fromEntries(Object.entries(campos).filter(([k]) => !conhecidos.has(k)));

    julgados.push({
      id,
      processo,
      classe: pegar("Classe"),
      tipoJulgamento: pegar("Tipo Julgamento"),
      assunto: pegar("Assunto(s)", "Assunto"),
      competencia: pegar("Competência"),
      relator: pegar("Relator", "Relatora", "Relator(a)", "Juiz", "Juíza", "Juiz(a)"),
      orgaoJulgador: pegar("Órgão Julgador", "Orgão Julgador"),
      dataAutuacao: pegar("Data Autuação"),
      dataJulgamento: pegar("Data Julgamento"),
      ementa,
      citacaoOficial,
      outrosCampos,
      linkInteiroTeor: id ? `${BASE}/documento.php?uuid=${encodeURIComponent(id)}` : "",
      linkProcesso: card.find('a[href*="eproc"]').first().attr("href") ?? "",
    });
  });

  if (!julgados.length && !$("#message_result_empty").length && total === null) return null;
  return { total: total ?? julgados.length, julgados };
}

/** Converte o HTML do inteiro teor em texto corrido, mantendo parágrafos. */
export function htmlParaTexto(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, head").remove();
  $("br").replaceWith("\n");
  $("p, div, section, tr, li, h1, h2, h3, h4, h5, h6").each((_, el) => {
    $(el).append("\n");
  });
  return limpar($("body").length ? $("body").text() : $.root().text()).replace(/\n{3,}/g, "\n\n");
}

function decodificar(buf: ArrayBuffer, contentType: string | null): string {
  const charset = contentType?.match(/charset=([^;]+)/i)?.[1]?.trim().toLowerCase();
  if (charset) {
    try {
      return new TextDecoder(charset).decode(buf);
    } catch {
      /* charset desconhecido: tenta abaixo */
    }
  }
  const utf8 = new TextDecoder("utf-8").decode(buf);
  return utf8.includes("�") ? new TextDecoder("iso-8859-1").decode(buf) : utf8;
}

export class ClienteTJTO {
  private ultimoPedido = 0;
  private fila: Promise<unknown> = Promise.resolve();
  private bloqueadoAte = 0;
  private cache = new Map<string, { quando: number; valor: unknown }>();

  private pedidosRecentes: number[] = [];
  readonly config: Config;

  /** `opcoes` pode ser só o orçamento (número) ou parte da configuração. */
  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    opcoes: number | Partial<Config> = {},
  ) {
    this.config = { ...PADRAO, ...(typeof opcoes === "number" ? { orcamento: opcoes } : opcoes) };
  }

  private get orcamento() {
    return this.config.orcamento;
  }

  /** Prazo absoluto (Date.now() + prazo total) para uma chamada de ferramenta. */
  novoPrazo(): number {
    return Date.now() + this.config.prazoMs;
  }

  /** Em bloqueio? Devolve a hora (HH:MM, horário de Brasília) em que pode tentar de novo. */
  bloqueioAte(): string | null {
    if (Date.now() >= this.bloqueadoAte) return null;
    return new Date(this.bloqueadoAte).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  }

  private erroBloqueio(): ErroPortal {
    return new ErroPortal(
      `O portal do TJTO bloqueou as consultas temporariamente (verificação anti-robô ou acesso negado, o que costuma acontecer depois de várias consultas seguidas). ` +
        `Para não prolongar o bloqueio, o conector não vai consultar o portal até as ${this.bloqueioAte()} (horário de Brasília). ` +
        `Até lá, não insista: use apenas os resultados oficiais que já vieram; depois, tente de novo. A busca manual em https://jurisprudencia.tjto.jus.br/ pode continuar funcionando no navegador.`,
    );
  }

  private pedir(caminho: string, init: RequestInit = {}, prazoAte?: number): Promise<string> {
    const vez = this.fila.then(() => this.pedirAgora(caminho, init, prazoAte));
    this.fila = vez.catch(() => undefined);
    return vez;
  }

  private async pedirAgora(caminho: string, init: RequestInit, prazoAte?: number): Promise<string> {
    if (this.bloqueioAte()) throw this.erroBloqueio();
    const { janelaMs, intervaloMs, timeoutMs } = this.config;
    const agora = Date.now();
    this.pedidosRecentes = this.pedidosRecentes.filter((t) => agora - t < janelaMs);
    if (this.pedidosRecentes.length >= this.orcamento) {
      const segundos = Math.ceil((this.pedidosRecentes[0] + janelaMs - agora) / 1000);
      throw new ErroPortal(
        `Para não acionar o bloqueio anti-robô do portal do TJTO, o conector limita as consultas a ${this.orcamento} a cada ${janelaMs % 60_000 === 0 ? `${janelaMs / 60_000} minuto${janelaMs === 60_000 ? "" : "s"}` : `${Math.round(janelaMs / 1000)} segundos`}, e esse limite foi atingido. ` +
          `Tente de novo em ${segundos} segundos. Enquanto isso, use apenas os resultados oficiais que já vieram.`,
      );
    }
    const espera = Math.max(0, this.ultimoPedido + intervaloMs + Math.random() * VARIACAO_MS - agora);
    // Prazo total da chamada: se a espera da fila e da pausa não deixarem ao menos
    // 3 s para o portal responder, não consulta (e não gasta o orçamento).
    if (prazoAte !== undefined && agora + espera + 3000 > prazoAte) {
      throw new ErroPrazo("O prazo desta chamada acabou antes de consultar o portal do TJTO (fila de consultas e pausa entre pedidos).");
    }
    this.pedidosRecentes.push(agora);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    this.ultimoPedido = Date.now();
    const limite = prazoAte !== undefined ? Math.min(timeoutMs, prazoAte - Date.now()) : timeoutMs;
    const cortadoPeloPrazo = limite < timeoutMs;

    let resp: Response;
    try {
      resp = await this.fetchFn(`${BASE}/${caminho}`, {
        ...init,
        redirect: "follow",
        signal: AbortSignal.timeout(limite),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9",
          Referer: `${BASE}/`,
          ...(init.headers ?? {}),
        },
      });
    } catch (e) {
      const nome = (e as Error)?.name;
      if ((nome === "TimeoutError" || nome === "AbortError") && cortadoPeloPrazo) {
        throw new ErroPrazo("O prazo desta chamada acabou enquanto o portal do TJTO ainda respondia.");
      }
      if (nome === "TimeoutError" || nome === "AbortError") {
        throw new ErroPortal(
          `O portal do TJTO demorou mais de ${timeoutMs / 1000} segundos para responder e a consulta foi cancelada. O site pode estar lento ou fora do ar; tente de novo em alguns minutos.`,
        );
      }
      throw new ErroPortal(
        `Não foi possível conectar ao portal do TJTO (${(e as Error).message}). Verifique a internet ou tente de novo em instantes.`,
      );
    }

    // 202/405 = desafio ou CAPTCHA do AWS WAF; 403 = acesso negado (bloqueio do WAF
    // ou do servidor). Em todos, insistir só prolonga o bloqueio: pausa de 10 min.
    if (resp.status === 202 || resp.status === 405 || resp.status === 403 || resp.headers.get("x-amzn-waf-action")) {
      this.bloqueadoAte = Date.now() + this.config.pausaBloqueioMs;
      throw this.erroBloqueio();
    }
    if (resp.status === 429) {
      this.bloqueadoAte = Date.now() + 2 * 60 * 1000;
      throw new ErroPortal(`O portal do TJTO pediu para diminuir o ritmo das consultas. Tente de novo depois das ${this.bloqueioAte()} (horário de Brasília).`);
    }
    if (!resp.ok) {
      throw new ErroPortal(`O portal do TJTO respondeu com erro HTTP ${resp.status}. Tente de novo em alguns minutos.`);
    }
    return decodificar(await resp.arrayBuffer(), resp.headers.get("content-type"));
  }

  private emCache<T>(chave: string): T | undefined {
    const item = this.cache.get(chave);
    if (item && Date.now() - item.quando < VALIDADE_CACHE_MS) return item.valor as T;
    return undefined;
  }

  private guardar(chave: string, valor: unknown) {
    if (this.cache.size >= 200) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(chave, { quando: Date.now(), valor });
  }

  /** Ementa e citação oficial de um julgado que já veio numa busca recente (sem nova consulta). */
  ementaDaBusca(id: string): { ementa: string; citacao: string; processo: string } | undefined {
    return this.emCache(`vista:${id}`);
  }

  async buscar(f: FiltrosBusca, prazoAte?: number): Promise<ResultadoBusca> {
    if (!f.termo?.trim() && !f.numeroProcesso?.trim()) {
      throw new ErroPortal("Informe um termo de busca ou um número de processo.");
    }
    const form = montarFormulario(f);
    const chave = `busca:${form.toString()}`;
    const salvo = this.emCache<ResultadoBusca>(chave);
    if (salvo) return salvo;

    const t0 = Date.now();
    const html = await this.pedir(
      "consulta.php",
      {
        method: "POST",
        body: form.toString(),
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      },
      prazoAte,
    );
    const lido = lerResultados(html, f.tipo ?? "acordaos");
    if (!lido) {
      throw new ErroPortal(
        "O portal do TJTO devolveu uma página diferente da lista de resultados (pode estar em manutenção ou ter mudado de formato). Tente de novo mais tarde.",
      );
    }
    const resultado: ResultadoBusca = {
      ...lido,
      contagens: lerContagens(html),
      pagina: Math.max(f.pagina ?? 1, 1),
      porPagina: Number(form.get("rows")),
      linkConsulta: `${BASE}/consulta.php?q=${encodeURIComponent(f.termo ?? "")}`,
    };
    this.guardar(chave, { ...resultado, tempoMs: undefined });
    for (const j of resultado.julgados) {
      if (j.id) this.guardar(`vista:${j.id}`, { ementa: j.ementa, citacao: j.citacaoOficial, processo: j.processo });
    }
    resultado.tempoMs = Date.now() - t0;
    return resultado;
  }

  async ementa(id: string, prazoAte?: number): Promise<{ ementa: string; citacao: string; processo: string; campos: Record<string, unknown> }> {
    const chave = `ementa:${id}`;
    const salvo = this.emCache<{ ementa: string; citacao: string; processo: string; campos: Record<string, unknown> }>(chave);
    if (salvo) return salvo;
    const texto = await this.pedir(`ementa.php?id=${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } }, prazoAte);
    let json: { response?: { docs?: Record<string, unknown>[] } };
    try {
      json = JSON.parse(texto);
    } catch {
      throw new ErroPortal("O portal do TJTO não devolveu a ementa no formato esperado. Confira o identificador do julgado.");
    }
    const doc = json.response?.docs?.[0];
    if (!doc) throw new ErroPortal(`Nenhum julgado encontrado com o identificador ${id}.`);
    const str = (v: unknown) => (Array.isArray(v) ? v.join("\n") : v == null ? "" : String(v));
    const resultado = {
      ementa: htmlParaTexto(str(doc.ementa)),
      citacao: htmlParaTexto(str(doc.rodape_ementa)),
      processo: str(doc.num_processo ?? doc.numero_processo ?? doc.processo),
      campos: doc,
    };
    this.guardar(chave, resultado);
    return resultado;
  }

  async inteiroTeor(id: string, prazoAte?: number): Promise<string> {
    const chave = `teor:${id}`;
    const salvo = this.emCache<string>(chave);
    if (salvo) return salvo;
    const html = await this.pedir(`documento.php?uuid=${encodeURIComponent(id)}`, {}, prazoAte);
    const texto = htmlParaTexto(html);
    if (texto.length < 200) {
      throw new ErroPortal(`O portal do TJTO não devolveu o inteiro teor do julgado ${id}. Confira o identificador.`);
    }
    this.guardar(chave, texto);
    return texto;
  }
}

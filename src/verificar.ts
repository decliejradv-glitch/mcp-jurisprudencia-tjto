/**
 * Verificação de citação: confere se um trecho aparece, palavra por palavra,
 * no texto oficial de um julgado do TJTO. Tolera só diferenças de acentos,
 * maiúsculas, espaços, aspas e travessões; troca ou omissão de palavras reprova.
 */
import { BASE, ErroPortal, ErroPrazo, type ClienteTJTO } from "./tjto.js";

/** Normaliza para comparar: sem acentos, minúsculas, espaços únicos, aspas e travessões simples. */
export function normalizarTrecho(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[“”«»„‟″]/g, '"')
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/ /g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface ResultadoVerificacao {
  /** "sim": achou literalmente; "não": não achou em nenhum texto conferido, todos conferidos; "não confirmado": faltou conferir algum texto. */
  valido: "sim" | "não" | "não confirmado";
  campo: string;
  motivo: string;
  cobertura: string[];
  linkInteiroTeor: string;
  processo: string;
}

const MINIMO_CARACTERES = 15;

export async function verificarCitacao(cliente: ClienteTJTO, id: string, trecho: string, prazoAte?: number): Promise<ResultadoVerificacao> {
  const alvo = normalizarTrecho(trecho.replace(/^["“'‘]+|["”'’]+$/g, ""));
  const linkInteiroTeor = `${BASE}/documento.php?uuid=${encodeURIComponent(id)}`;
  const cobertura: string[] = [];
  let processo = "";
  const base = { linkInteiroTeor, cobertura };
  if (alvo.length < MINIMO_CARACTERES) {
    throw new ErroPortal(`Trecho curto demais para verificar (mínimo de ${MINIMO_CARACTERES} caracteres). Envie a frase completa que pretende citar.`);
  }

  // 1. Ementa: primeiro a que veio numa busca recente (sem nova consulta); senão, ementa.php.
  let ementa = "";
  let citacao = "";
  const daBusca = cliente.ementaDaBusca(id);
  if (daBusca) {
    ({ ementa, citacao, processo } = daBusca);
    cobertura.push("ementa (da página de resultados da busca, sem nova consulta ao portal)");
  } else {
    try {
      const e = await cliente.ementa(id, prazoAte);
      ({ ementa, citacao, processo } = { ementa: e.ementa, citacao: e.citacao, processo: e.processo });
      cobertura.push("ementa (ementa.php)");
    } catch (e) {
      if (!(e instanceof ErroPortal)) throw e;
      if (/Nenhum julgado encontrado|formato esperado/.test(e.message)) throw e;
      return {
        ...base,
        processo,
        valido: "não confirmado",
        campo: "",
        motivo: `Nada foi conferido: ${e.message}`,
      };
    }
  }
  if (normalizarTrecho(ementa).includes(alvo)) {
    const dispositivo = ementa.search(/(IV\s*[.\-–]\s*)?DISPOSITIVO|\bTESE\b/i);
    const naParteFinal = dispositivo >= 0 && normalizarTrecho(ementa.slice(dispositivo)).includes(alvo);
    return {
      ...base,
      processo,
      valido: "sim",
      campo: naParteFinal ? "ementa (dispositivo e tese)" : "ementa",
      motivo: "O trecho aparece literalmente na ementa publicada pelo portal (diferenças só de acentos, maiúsculas ou espaços).",
    };
  }
  if (citacao && normalizarTrecho(citacao).includes(alvo)) {
    return { ...base, processo, valido: "sim", campo: "citação oficial", motivo: "O trecho aparece literalmente na citação oficial publicada pelo portal." };
  }

  // 2. Inteiro teor (relatório, voto, dispositivo do acórdão).
  try {
    const teor = await cliente.inteiroTeor(id, prazoAte);
    cobertura.push("inteiro teor (documento.php)");
    if (normalizarTrecho(teor).includes(alvo)) {
      return {
        ...base,
        processo,
        valido: "sim",
        campo: "inteiro teor",
        motivo: "O trecho não está na ementa, mas aparece literalmente no inteiro teor publicado pelo portal.",
      };
    }
  } catch (e) {
    if (!(e instanceof ErroPortal)) throw e;
    const razao = e instanceof ErroPrazo ? "o prazo da chamada acabou" : e.message;
    return {
      ...base,
      processo,
      valido: "não confirmado",
      campo: "",
      motivo: `Não encontrado na ementa. O inteiro teor NÃO foi conferido: ${razao} Não use o trecho entre aspas até conferir no inteiro teor.`,
    };
  }
  return {
    ...base,
    processo,
    valido: "não",
    campo: "",
    motivo:
      "O trecho não aparece literalmente na ementa nem no inteiro teor publicados pelo portal. Pode haver palavra trocada, omitida ou acrescentada, ou o trecho é de outro julgado. Não o use entre aspas.",
  };
}

export function formatarVerificacao(r: ResultadoVerificacao, trecho: string): string {
  return [
    `**Verificação de citação no portal do TJTO**${r.processo ? ` (processo ${r.processo})` : ""}`,
    `- **Válido:** ${r.valido}`,
    r.campo ? `- **Encontrado em:** ${r.campo}` : "",
    `- **Motivo:** ${r.motivo}`,
    `- **Cobertura (textos de fato conferidos):** ${r.cobertura.length ? r.cobertura.join("; ") : "nenhum"}`,
    `- **Inteiro teor:** ${r.linkInteiroTeor}`,
    `- **Trecho verificado:** "${trecho.trim()}"`,
    "A comparação ignora só acentos, maiúsculas, espaços, aspas e travessões; não tolera troca ou omissão de palavras.",
  ]
    .filter(Boolean)
    .join("\n");
}

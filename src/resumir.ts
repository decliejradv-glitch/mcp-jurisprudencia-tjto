/**
 * Encurta uma ementa longa mantendo o começo (ementa-síntese) e o final
 * (dispositivo, tese e valores), que é onde costuma estar o resultado.
 * O aviso deixa claro que quem cortou foi o conector, não o portal.
 */
export function resumir(
  texto: string,
  max: number,
  dica = "Para lê-la toda, use obter_ementa_tjto ou aumente tamanho_maximo_ementa",
): string {
  if (texto.length <= max) return texto;
  const fim = Math.floor(max * 0.4);
  const inicio = max - fim;
  const omitidos = texto.length - inicio - fim;
  return (
    `${texto.slice(0, inicio).trimEnd()}\n[… ${omitidos} caracteres do meio da ementa omitidos pelo conector para economizar espaço; o portal publica a ementa inteira. ${dica} …]\n` +
    texto.slice(texto.length - fim).trimStart()
  );
}

/**
 * Versão curta da ementa para o modo "resumo": o cabeçalho (verbetes) e a parte
 * final (dispositivo, tese, valores). Só recorta o texto publicado; não reescreve.
 */
export function resumoEmenta(texto: string, maxFinal = 1500): string {
  const linhas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  const cabecalho = (linhas[0] ?? "").slice(0, 1200);
  const marcador = texto.search(/\n\s*(IV\s*[.\-–]\s*)?(DISPOSITIVO|TESE)\b|\bIV\s*[.\-–]\s*DISPOSITIVO/i);
  let final = marcador >= 0 ? texto.slice(marcador).trim() : texto.slice(Math.max(0, texto.length - 800)).trim();
  if (final.length > maxFinal) final = `${final.slice(0, maxFinal).trimEnd()} […]`;
  if (!final || texto.indexOf(final) <= cabecalho.length) return resumir(texto, 1200 + maxFinal);
  return `${cabecalho}\n[… trecho omitido pelo conector no modo resumo …]\n${final}`;
}

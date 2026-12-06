/**
 * Encurta uma ementa longa mantendo o começo (ementa-síntese) e o final
 * (dispositivo, tese e valores), que é onde costuma estar o resultado.
 * O aviso deixa claro que quem cortou foi o conector, não o portal.
 */
export function resumir(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const fim = Math.floor(max * 0.4);
  const inicio = max - fim;
  const omitidos = texto.length - inicio - fim;
  return (
    `${texto.slice(0, inicio).trimEnd()}\n[… ${omitidos} caracteres do meio da ementa omitidos pelo conector para economizar espaço; o portal publica a ementa inteira. Para lê-la toda, use obter_ementa_tjto ou aumente tamanho_maximo_ementa …]\n` +
    texto.slice(texto.length - fim).trimStart()
  );
}

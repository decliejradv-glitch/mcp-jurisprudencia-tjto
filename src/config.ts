/**
 * Ajustes do conector. Os padrões vêm das medições no portal real (ver
 * docs/ENGENHARIA_REVERSA.md) e podem ser trocados por variável de ambiente ou,
 * no Claude Desktop, nas configurações da extensão (user_config do manifest).
 */
export interface Config {
  /** Pausa mínima entre dois pedidos ao portal (ms); soma-se um sorteio de até 1 s. */
  intervaloMs: number;
  /** Máximo de pedidos ao portal por janela. */
  orcamento: number;
  /** Tamanho da janela do orçamento (ms). */
  janelaMs: number;
  /** Pausa depois de um bloqueio anti-robô (ms). */
  pausaBloqueioMs: number;
  /** Tempo máximo de espera por um pedido ao portal (ms). */
  timeoutMs: number;
  /** Prazo total de uma chamada de ferramenta (ms), abaixo dos ~60 s em que o Claude desiste. */
  prazoMs: number;
}

export const PADRAO: Config = {
  intervaloMs: 3000,
  orcamento: 4,
  janelaMs: 120_000,
  pausaBloqueioMs: 10 * 60_000,
  timeoutMs: 20_000,
  prazoMs: 45_000,
};

function numero(env: Record<string, string | undefined>, nome: string, min: number, max: number): number | undefined {
  const bruto = env[nome]?.trim();
  if (!bruto || bruto.startsWith("${")) return undefined; // vazio ou não preenchido no instalador
  const n = Number(bruto.replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

/** Lê os ajustes do ambiente; valores ausentes ou fora da faixa ficam no padrão. */
export function lerConfig(env: Record<string, string | undefined> = process.env): Config {
  const intervalo = numero(env, "TJTO_INTERVALO_MS", 500, 60_000);
  const orcamento = numero(env, "TJTO_ORCAMENTO", 1, 100);
  const janela = numero(env, "TJTO_JANELA_S", 10, 3600);
  const pausa = numero(env, "TJTO_PAUSA_BLOQUEIO_MIN", 1, 120);
  const timeout = numero(env, "TJTO_TIMEOUT_S", 5, 55);
  const prazo = numero(env, "TJTO_PRAZO_S", 10, 55);
  return {
    intervaloMs: intervalo ?? PADRAO.intervaloMs,
    orcamento: orcamento != null ? Math.floor(orcamento) : PADRAO.orcamento,
    janelaMs: janela != null ? janela * 1000 : PADRAO.janelaMs,
    pausaBloqueioMs: pausa != null ? pausa * 60_000 : PADRAO.pausaBloqueioMs,
    timeoutMs: timeout != null ? timeout * 1000 : PADRAO.timeoutMs,
    prazoMs: prazo != null ? prazo * 1000 : PADRAO.prazoMs,
  };
}

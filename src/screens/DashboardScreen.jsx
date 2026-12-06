import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  IoCubeOutline,
  IoCheckmarkCircleOutline,
  IoSwapHorizontalOutline,
  IoConstructOutline,
  IoTimeOutline,
  IoAlertCircleOutline,
  IoRefreshOutline,
  IoChevronForward,
  IoCheckmarkDoneOutline,
  IoCloseCircleOutline,
} from "react-icons/io5";
import api from "../services/api";
import Toast from "../components/Toast";

const IFPE = {
  primary: "#15803d",
  primaryLight: "#f0fdf4",
  primaryBorder: "#bbf7d0",
};

const STATUS_MOVIMENTACAO = {
  pendente: "PENDENTE",
  aprovada: "APROVADA",
  reprovada: "REPROVADA",
};

const STATUS_MANUTENCAO = {
  pendente: "PENDENTE",
  aprovada: "APROVADA",
  reprovada: "REPROVADA",
  concluida: "CONCLUIDA",
};

function normalizarStatus(status) {
  return String(status || "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_");
}

function obterStatus(item) {
  return normalizarStatus(item?.status);
}

function extrairLista(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];

  const campos = ["content", "data", "items", "manutencoes", "movimentacoes"];
  for (const campo of campos) {
    if (Array.isArray(data[campo])) return data[campo];
  }

  return [];
}

function timestamp(data) {
  if (!data) return 0;
  const valor = new Date(data).getTime();
  return Number.isFinite(valor) ? valor : 0;
}

function ordenarPorData(lista, obterData) {
  return [...lista].sort((a, b) => timestamp(obterData(b)) - timestamp(obterData(a)));
}

/**
 * O backend disponibiliza o histórico por patrimônio.
 * Consulta em lotes para não disparar todas as requisições de uma vez.
 */
async function carregarManutencoes(patrimonios) {
  const respostaPendentes = await api.get("/manutencao/pendentes");
  const pendentes = extrairLista(respostaPendentes.data);

  const idsPatrimonios = [
    ...new Set(
      patrimonios
        .map((patrimonio) => patrimonio?.id)
        .filter((id) => id !== null && id !== undefined)
    ),
  ];

  const historicoPorId = new Map();
  const falhas = [];
  const tamanhoLote = 8;

  for (let inicio = 0; inicio < idsPatrimonios.length; inicio += tamanhoLote) {
    const lote = idsPatrimonios.slice(inicio, inicio + tamanhoLote);
    const resultados = await Promise.allSettled(
      lote.map((id) => api.get(`/manutencao/patrimonio/${id}`))
    );

    resultados.forEach((resultado, indice) => {
      if (resultado.status === "rejected") {
        falhas.push(lote[indice]);
        return;
      }

      extrairLista(resultado.value.data).forEach((manutencao) => {
        if (manutencao?.id !== null && manutencao?.id !== undefined) {
          historicoPorId.set(manutencao.id, manutencao);
        }
      });
    });
  }

  // Garante pendentes mesmo se algum histórico individual falhar
  pendentes.forEach((manutencao) => {
    if (manutencao?.id !== null && manutencao?.id !== undefined) {
      historicoPorId.set(manutencao.id, manutencao);
    }
  });

  return {
    lista: [...historicoPorId.values()],
    pendentes,
    historicoCompleto: falhas.length === 0,
    patrimoniosComFalha: falhas,
  };
}

export default function DashboardScreen() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [erroCarregamento, setErroCarregamento] = useState("");
  const [historicoManutencaoCompleto, setHistoricoManutencaoCompleto] = useState(true);
  const [stats, setStats] = useState({
    totalMateriais: 0,
    totalPatrimonios: 0,
    disponiveis: 0,
    emUso: 0,
    emManutencao: 0,
    pendentesMov: 0,
    pendentesManut: 0,
    concluidasMov: 0,
    aprovadasManut: 0,
    concluidasManut: 0,
    reprovadasManut: 0,
  });
  const [ultimasMov, setUltimasMov] = useState([]);
  const [ultimasManut, setUltimasManut] = useState([]);
  const [toast, setToast] = useState({
    visivel: false,
    tipo: "info",
    mensagem: "",
  });

  const carregar = useCallback(async () => {
    setLoading(true);
    setErroCarregamento("");

    try {
      const [resMateriais, resPatrimonios, resPendentesMov, resMovimentacoes] =
        await Promise.all([
          api.get("/material"),
          api.get("/patrimonio"),
          api.get("/movimentacao/pendentes"),
          api.get("/movimentacao"),
        ]);

      const materiais = extrairLista(resMateriais.data);
      const todosPatrimonios = extrairLista(resPatrimonios.data);
      const patrimoniosAtivos = todosPatrimonios.filter((patrimonio) => {
        const habilitado = patrimonio?.habilitado !== false;
        const naoBaixado = normalizarStatus(patrimonio?.status) !== "BAIXADO";
        return habilitado && naoBaixado;
      });
      const movimentacoesPendentes = extrairLista(resPendentesMov.data);
      const todasMovimentacoes = extrairLista(resMovimentacoes.data);

      const manutencoes = await carregarManutencoes(todosPatrimonios);
      const listaManutencoes = manutencoes.lista;

      let disponiveis = 0;
      let emUso = 0;
      let emManutencao = 0;

      patrimoniosAtivos.forEach((patrimonio) => {
        const status = normalizarStatus(patrimonio.status);
        if (status === "DISPONIVEL") disponiveis += 1;
        else if (status === "EM_USO") emUso += 1;
        else if (status === "EM_MANUTENCAO") emManutencao += 1;
      });

      const concluidasMov = todasMovimentacoes.filter(
        (movimentacao) => obterStatus(movimentacao) === STATUS_MOVIMENTACAO.aprovada
      ).length;

      const aprovadasManut = listaManutencoes.filter(
        (manutencao) => obterStatus(manutencao) === STATUS_MANUTENCAO.aprovada
      ).length;
      const concluidasManut = listaManutencoes.filter(
        (manutencao) => obterStatus(manutencao) === STATUS_MANUTENCAO.concluida
      ).length;
      const reprovadasManut = listaManutencoes.filter(
        (manutencao) => obterStatus(manutencao) === STATUS_MANUTENCAO.reprovada
      ).length;

      const movimentacoesRecentes = ordenarPorData(
        todasMovimentacoes,
        (movimentacao) =>
          movimentacao.dataMovimentacao ||
          movimentacao.dataResposta ||
          movimentacao.dataSolicitacao
      ).slice(0, 5);

      const manutencoesRecentes = ordenarPorData(
        listaManutencoes,
        (manutencao) => manutencao.dataSolicitacao
      ).slice(0, 8);

      setStats({
        totalMateriais: materiais.length,
        totalPatrimonios: patrimoniosAtivos.length,
        disponiveis,
        emUso,
        emManutencao,
        pendentesMov: movimentacoesPendentes.length,
        pendentesManut: manutencoes.pendentes.length,
        concluidasMov,
        aprovadasManut,
        concluidasManut,
        reprovadasManut,
      });
      setUltimasMov(movimentacoesRecentes);
      setUltimasManut(manutencoesRecentes);
      setHistoricoManutencaoCompleto(manutencoes.historicoCompleto);

      if (!manutencoes.historicoCompleto) {
        setToast({
          visivel: true,
          tipo: "info",
          mensagem:
            "Parte do histórico de manutenção não pôde ser consultada. Os totais históricos foram ocultados para evitar números incompletos.",
        });
      }
    } catch (erro) {
      console.error("Erro ao carregar dashboard:", erro);
      setErroCarregamento(
        "Não foi possível carregar os dados do painel. Verifique a conexão com a API e tente novamente."
      );
      setToast({
        visivel: true,
        tipo: "erro",
        mensagem: "Falha ao carregar o dashboard.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const formatarData = (dataString) => {
    if (!dataString) return "—";
    const data = new Date(dataString);
    if (Number.isNaN(data.getTime())) return "—";

    return data.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const obterBadgeMovimentacao = (item) => {
    const status = obterStatus(item);

    if (status === STATUS_MOVIMENTACAO.aprovada) {
      return { label: "Concluída", bg: "#ecfdf5", cor: "#059669" };
    }
    if (status === STATUS_MOVIMENTACAO.reprovada) {
      return { label: "Reprovada", bg: "#fef2f2", cor: "#dc2626" };
    }
    if (status === STATUS_MOVIMENTACAO.pendente) {
      return { label: "Pendente", bg: "#fffbeb", cor: "#d97706" };
    }
    return { label: status || "—", bg: "#f1f5f9", cor: "#64748b" };
  };

  const obterBadgeManutencao = (item) => {
    const status = obterStatus(item);

    if (status === STATUS_MANUTENCAO.concluida) {
      return { label: "Concluída", bg: "#ecfdf5", cor: "#059669" };
    }
    if (status === STATUS_MANUTENCAO.aprovada) {
      return { label: "Aprovada", bg: "#eff6ff", cor: "#2563eb" };
    }
    if (status === STATUS_MANUTENCAO.reprovada) {
      return { label: "Reprovada", bg: "#fef2f2", cor: "#dc2626" };
    }
    if (status === STATUS_MANUTENCAO.pendente) {
      return { label: "Pendente", bg: "#fffbeb", cor: "#d97706" };
    }
    return { label: status || "—", bg: "#f1f5f9", cor: "#64748b" };
  };

  const cards = [
    {
      label: "Materiais",
      value: stats.totalMateriais,
      icon: IoCubeOutline,
      color: IFPE.primary,
      bg: IFPE.primaryLight,
      onClick: () => navigate("/materiais"),
    },
    {
      label: "Disponíveis",
      value: stats.disponiveis,
      icon: IoCheckmarkCircleOutline,
      color: "#059669",
      bg: "#ecfdf5",
      onClick: () => navigate("/materiais"),
    },
    {
      label: "Em uso",
      value: stats.emUso,
      icon: IoSwapHorizontalOutline,
      color: IFPE.primary,
      bg: IFPE.primaryLight,
      onClick: () => navigate("/movimentacoes"),
    },
    {
      label: "Em manutenção",
      value: stats.emManutencao,
      icon: IoConstructOutline,
      color: "#d97706",
      bg: "#fffbeb",
      onClick: () => navigate("/solicitacoes"),
    },
  ];

  return (
    <div style={styles.page}>
      <Toast
        visivel={toast.visivel}
        tipo={toast.tipo}
        mensagem={toast.mensagem}
        onClose={() => setToast((atual) => ({ ...atual, visivel: false }))}
      />

      <div style={styles.container}>
        <div style={styles.topo}>
          <div>
            <h2 style={styles.titulo}>Painel gerencial</h2>
            <p style={styles.subtitulo}>
              Inventário, pendências e histórico de operações
            </p>
          </div>
          <button
            type="button"
            style={styles.btnRefresh}
            onClick={carregar}
            disabled={loading}
            title="Atualizar"
            aria-label="Atualizar dashboard"
          >
            <IoRefreshOutline size={20} color={IFPE.primary} />
          </button>
        </div>

        {loading ? (
          <div style={styles.loadingBox}>
            <div style={styles.spinner} />
            <span style={styles.loadingText}>Carregando indicadores...</span>
          </div>
        ) : erroCarregamento ? (
          <div style={styles.erroBox}>
            <p>{erroCarregamento}</p>
            <button type="button" style={styles.tentarNovamente} onClick={carregar}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <>
            <div style={styles.grid}>
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.label}
                    type="button"
                    style={{ ...styles.card, backgroundColor: card.bg }}
                    onClick={card.onClick}
                  >
                    <Icon size={22} color={card.color} />
                    <span style={{ ...styles.cardValue, color: card.color }}>
                      {card.value}
                    </span>
                    <span style={styles.cardLabel}>{card.label}</span>
                  </button>
                );
              })}
            </div>

            <div style={styles.secao}>
              <h3 style={styles.secaoTitulo}>Histórico processado</h3>
              <div style={styles.gridConcluidas}>
                <div style={styles.cardConcluida}>
                  <div style={styles.concluidaIcon}>
                    <IoCheckmarkDoneOutline size={20} color={IFPE.primary} />
                  </div>
                  <div>
                    <div style={styles.concluidaValor}>{stats.concluidasMov}</div>
                    <div style={styles.concluidaLabel}>Transferências concluídas</div>
                  </div>
                </div>

                <div style={styles.cardConcluida}>
                  <div style={{ ...styles.concluidaIcon, backgroundColor: "#eff6ff" }}>
                    <IoConstructOutline size={20} color="#2563eb" />
                  </div>
                  <div>
                    <div style={styles.concluidaValor}>
                      {historicoManutencaoCompleto ? stats.aprovadasManut : "—"}
                    </div>
                    <div style={styles.concluidaLabel}>Manutenções aprovadas</div>
                  </div>
                </div>

                <div style={styles.cardConcluida}>
                  <div style={{ ...styles.concluidaIcon, backgroundColor: "#ecfdf5" }}>
                    <IoCheckmarkCircleOutline size={20} color="#059669" />
                  </div>
                  <div>
                    <div style={styles.concluidaValor}>
                      {historicoManutencaoCompleto ? stats.concluidasManut : "—"}
                    </div>
                    <div style={styles.concluidaLabel}>Manutenções concluídas</div>
                  </div>
                </div>

                <div style={styles.cardConcluida}>
                  <div style={{ ...styles.concluidaIcon, backgroundColor: "#fef2f2" }}>
                    <IoCloseCircleOutline size={20} color="#dc2626" />
                  </div>
                  <div>
                    <div style={styles.concluidaValor}>
                      {historicoManutencaoCompleto ? stats.reprovadasManut : "—"}
                    </div>
                    <div style={styles.concluidaLabel}>Manutenções reprovadas</div>
                  </div>
                </div>
              </div>

              {!historicoManutencaoCompleto && (
                <p style={styles.hintApi}>
                  Não foi possível consultar o histórico de todos os patrimônios.
                  Os totais históricos de manutenção foram ocultados para não
                  apresentar números incompletos.
                </p>
              )}
            </div>

            <div style={styles.secao}>
              <h3 style={styles.secaoTitulo}>Pendências</h3>
              <button
                type="button"
                style={styles.alertaCard}
                onClick={() => navigate("/solicitacoes")}
              >
                <div style={styles.alertaLeft}>
                  <div style={styles.alertaIcon}>
                    <IoTimeOutline size={20} color="#d97706" />
                  </div>
                  <div>
                    <div style={styles.alertaTitulo}>Transferências aguardando</div>
                    <div style={styles.alertaSub}>
                      {stats.pendentesMov} solicitação(ões)
                    </div>
                  </div>
                </div>
                <IoChevronForward size={18} color="#94a3b8" />
              </button>

              <button
                type="button"
                style={{ ...styles.alertaCard, marginTop: 8 }}
                onClick={() => navigate("/solicitacoes")}
              >
                <div style={styles.alertaLeft}>
                  <div style={{ ...styles.alertaIcon, backgroundColor: "#fff7ed" }}>
                    <IoAlertCircleOutline size={20} color="#ea580c" />
                  </div>
                  <div>
                    <div style={styles.alertaTitulo}>Manutenções aguardando</div>
                    <div style={styles.alertaSub}>
                      {stats.pendentesManut} solicitação(ões)
                    </div>
                  </div>
                </div>
                <IoChevronForward size={18} color="#94a3b8" />
              </button>
            </div>

            <div style={styles.secao}>
              <div style={styles.secaoHeader}>
                <h3 style={{ ...styles.secaoTitulo, marginBottom: 0 }}>
                  Últimas movimentações
                </h3>
                <button
                  type="button"
                  style={styles.linkVer}
                  onClick={() => navigate("/movimentacoes")}
                >
                  Ver todas
                </button>
              </div>

              {ultimasMov.length === 0 ? (
                <p style={styles.vazio}>Nenhuma movimentação recente.</p>
              ) : (
                ultimasMov.map((item) => {
                  const badge = obterBadgeMovimentacao(item);
                  return (
                    <div key={item.id} style={styles.movCard}>
                      <div style={styles.movTop}>
                        <span style={styles.movCodigo}>
                          {item.patrimonio?.codigoPatrimonio || `Movimentação #${item.id}`}
                        </span>
                        <span
                          style={{
                            ...styles.statusPill,
                            backgroundColor: badge.bg,
                            color: badge.cor,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div style={styles.movRota}>
                        {item.localOrigem?.nome || "—"} → {item.localDestino?.nome || "—"}
                      </div>
                      <div style={styles.movMeta}>
                        <span>
                          {formatarData(
                            item.dataMovimentacao ||
                              item.dataResposta ||
                              item.dataSolicitacao
                          )}
                        </span>
                        {item.solicitante?.nome && (
                          <span>Solicitante: {item.solicitante.nome}</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div style={styles.secao}>
              <h3 style={styles.secaoTitulo}>Últimas manutenções</h3>
              {ultimasManut.length === 0 ? (
                <p style={styles.vazio}>Nenhuma manutenção recente.</p>
              ) : (
                ultimasManut.map((item) => {
                  const badge = obterBadgeManutencao(item);
                  return (
                    <div key={item.id} style={styles.movCard}>
                      <div style={styles.movTop}>
                        <span style={styles.movCodigo}>
                          {item.patrimonio?.codigoPatrimonio || `Manutenção #${item.id}`}
                        </span>
                        <span
                          style={{
                            ...styles.statusPill,
                            backgroundColor: badge.bg,
                            color: badge.cor,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      {item.descricao && (
                        <div style={styles.movRota}>
                          {item.descricao.length > 80
                            ? `${item.descricao.slice(0, 80)}…`
                            : item.descricao}
                        </div>
                      )}
                      <div style={styles.movMeta}>
                        <span>Solicitada em: {formatarData(item.dataSolicitacao)}</span>
                        {item.solicitante?.nome && (
                          <span>Solicitante: {item.solicitante.nome}</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <p style={styles.footerHint}>
              Patrimônios ativos contabilizados: {stats.totalPatrimonios}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100%",
    backgroundColor: "#f8fafc",
    fontFamily: "sans-serif",
  },
  container: {
    padding: 16,
    paddingBottom: 24,
    maxWidth: 720,
    margin: "0 auto",
  },
  topo: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  titulo: {
    margin: 0,
    fontSize: 18,
    fontWeight: 800,
    color: "#0f172a",
  },
  subtitulo: {
    margin: "4px 0 0 0",
    fontSize: 13,
    color: "#64748b",
  },
  btnRefresh: {
    width: 40,
    height: 40,
    borderRadius: 12,
    border: `1px solid ${IFPE.primaryBorder}`,
    backgroundColor: IFPE.primaryLight,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  loadingBox: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 12,
    padding: 48,
  },
  spinner: {
    width: 32,
    height: 32,
    border: "3px solid #e2e8f0",
    borderTop: `3px solid ${IFPE.primary}`,
    borderRadius: "50%",
    animation: "spin 0.8s linear infinite",
  },
  loadingText: { fontSize: 13, color: "#64748b" },
  erroBox: {
    padding: 20,
    border: "1px solid #fecaca",
    borderRadius: 14,
    backgroundColor: "#fff7f7",
    color: "#991b1b",
    textAlign: "center",
    fontSize: 13,
  },
  tentarNovamente: {
    marginTop: 8,
    padding: "9px 14px",
    border: "none",
    borderRadius: 9,
    backgroundColor: IFPE.primary,
    color: "#ffffff",
    fontWeight: 700,
    cursor: "pointer",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 10,
    marginBottom: 20,
  },
  card: {
    border: "1px solid #e2e8f0",
    borderRadius: 16,
    padding: "16px 14px",
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 6,
    cursor: "pointer",
    textAlign: "left",
  },
  cardValue: {
    fontSize: 26,
    fontWeight: 800,
    lineHeight: 1,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
  },
  secao: { marginBottom: 20 },
  secaoHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  secaoTitulo: {
    margin: "0 0 10px 0",
    fontSize: 13,
    fontWeight: 800,
    color: "#334155",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  linkVer: {
    background: "none",
    border: "none",
    color: IFPE.primary,
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  },
  gridConcluidas: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 10,
  },
  cardConcluida: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 14,
  },
  concluidaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: IFPE.primaryLight,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  concluidaValor: {
    fontSize: 22,
    fontWeight: 800,
    color: "#0f172a",
    lineHeight: 1,
  },
  concluidaLabel: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: 600,
    marginTop: 2,
  },
  hintApi: {
    margin: "10px 0 0 0",
    fontSize: 11,
    color: "#b45309",
    lineHeight: 1.4,
  },
  alertaCard: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    cursor: "pointer",
    textAlign: "left",
  },
  alertaLeft: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  alertaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#fffbeb",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  alertaTitulo: {
    fontSize: 14,
    fontWeight: 700,
    color: "#0f172a",
  },
  alertaSub: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 2,
  },
  movCard: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  movTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  movCodigo: {
    fontSize: 13,
    fontWeight: 700,
    color: "#0f172a",
  },
  statusPill: {
    fontSize: 10,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 8,
    textTransform: "uppercase",
    whiteSpace: "nowrap",
  },
  movRota: {
    fontSize: 12,
    color: "#475569",
  },
  movMeta: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 6,
    flexWrap: "wrap",
  },
  vazio: {
    fontSize: 13,
    color: "#94a3b8",
    textAlign: "center",
    padding: 16,
  },
  footerHint: {
    textAlign: "center",
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 8,
  },
};
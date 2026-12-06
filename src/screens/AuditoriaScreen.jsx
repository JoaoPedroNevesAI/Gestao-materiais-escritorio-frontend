import React, { useState, useEffect, useCallback } from "react";
import {
  IoRefreshOutline,
  IoFilterOutline,
  IoChevronBack,
  IoChevronForward,
  IoDocumentTextOutline,
  IoAlertCircleOutline,
  IoSearchOutline,
} from "react-icons/io5";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import Toast from "../components/Toast";

const IFPE = {
  primary: "#15803d",
  primaryDark: "#166534",
  primaryLight: "#f0fdf4",
  primaryBorder: "#bbf7d0",
  primaryText: "#14532d",
};

const ACOES = [
  "",
  "CRIACAO",
  "ATUALIZACAO",
  "EXCLUSAO",
  "LOGIN_SUCESSO",
  "LOGIN_FALHA",
  "APROVACAO",
  "REPROVACAO",
];

const ENTIDADES = [
  "",
  "MATERIAL",
  "PATRIMONIO",
  "USUARIO",
  "MOVIMENTACAO",
  "MANUTENCAO",
  "CATEGORIA",
  "LOCAL",
];

function formatarDataHora(valor) {
  if (!valor) return "—";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function resumoJson(obj) {
  if (obj == null) return null;
  try {
    const s = typeof obj === "string" ? obj : JSON.stringify(obj, null, 0);
    return s.length > 120 ? `${s.slice(0, 120)}…` : s;
  } catch {
    return String(obj);
  }
}

/** Aceita ROLE_ADM, ADM, ADMIN, etc. */
function usuarioEhAdm(usuario) {
  const role = String(usuario?.role || usuario?.perfil || "")
    .trim()
    .toUpperCase()
    .replace(/^ROLE_/, "");
  return role === "ADM" || role === "ADMIN" || role === "ADMINISTRADOR";
}

export default function AuditoriaScreen() {
  const { usuario } = useAuth();
  const isAdm = usuarioEhAdm(usuario);

  const [registros, setRegistros] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [size] = useState(20);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  const [filtroAcao, setFiltroAcao] = useState("");
  const [filtroEntidade, setFiltroEntidade] = useState("");
  const [filtroUsuarioId, setFiltroUsuarioId] = useState("");
  const [expandidoId, setExpandidoId] = useState(null);

  const [erroPermissao, setErroPermissao] = useState(false);
  const [erroRota, setErroRota] = useState(false);
  const [detalheErro, setDetalheErro] = useState("");
  const [toast, setToast] = useState({
    visivel: false,
    tipo: "info",
    mensagem: "",
  });

  const mostrarToast = (mensagem, tipo = "erro") =>
    setToast({ visivel: true, tipo, mensagem });

  const carregar = useCallback(
    async (pagina = 0) => {
      if (!isAdm) {
        setErroPermissao(true);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErroPermissao(false);
      setErroRota(false);
      setDetalheErro("");

      const params = { page: pagina, size };
      if (filtroAcao) params.acao = filtroAcao;
      if (filtroEntidade) params.entidade = filtroEntidade;
      if (filtroUsuarioId.trim()) {
        const idNum = Number(filtroUsuarioId.trim());
        if (!Number.isNaN(idNum)) params.usuarioId = idNum;
      }

      try {
        // baseURL do axios deve terminar em /api → path relativo /auditoria
        const response = await api.get("/auditoria", { params });
        const data = response.data || {};
        const lista = Array.isArray(data.content)
          ? data.content
          : Array.isArray(data)
          ? data
          : [];

        setRegistros(lista);
        setTotalPages(typeof data.totalPages === "number" ? data.totalPages : 1);
        setTotalElements(
          typeof data.totalElements === "number" ? data.totalElements : lista.length
        );
        setPage(typeof data.number === "number" ? data.number : pagina);
      } catch (error) {
        const status = error.response?.status;
        const msgBackend =
          error.response?.data?.message ||
          error.response?.data?.error ||
          "";

        if (status === 403) {
          setErroPermissao(true);
          setRegistros([]);
          setDetalheErro(
            msgBackend ||
              "Backend recusou com 403. Quase sempre é role do JWT (precisa ROLE_ADM) ou Security do Spring desatualizado."
          );
          mostrarToast(
            "403 na auditoria: confira role no login e a branch do backend.",
            "erro"
          );
        } else if (status === 401) {
          mostrarToast("Sessão expirada. Faça login novamente.", "erro");
        } else if (status === 404) {
          setErroRota(true);
          setRegistros([]);
          setDetalheErro(
            "404: path /api/auditoria não existe neste backend. Confira o controller e se a baseURL termina em /api."
          );
          mostrarToast("Rota de auditoria não encontrada (404).", "erro");
        } else if (!error.response) {
          setDetalheErro(
            "Sem resposta do servidor (rede/CORS). Verifique se a API está no ar e o CORS libera o front."
          );
          mostrarToast("Erro de conexão com a API.", "erro");
        } else {
          mostrarToast(
            msgBackend || "Não foi possível carregar a auditoria.",
            "erro"
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [isAdm, size, filtroAcao, filtroEntidade, filtroUsuarioId]
  );

  useEffect(() => {
    carregar(0);
  }, [carregar]);

  const aplicarFiltros = () => {
    setPage(0);
    carregar(0);
  };

  const irParaPagina = (nova) => {
    if (nova < 0 || nova >= totalPages) return;
    setPage(nova);
    carregar(nova);
  };

  const roleAtual = usuario?.role || usuario?.perfil || "(sem role)";
  const temToken =
    typeof localStorage !== "undefined" && !!localStorage.getItem("@token");

  if (!isAdm) {
    return (
      <div style={styles.page}>
        <div style={styles.bloqueio}>
          <IoAlertCircleOutline size={40} color="#dc2626" />
          <h3 style={styles.bloqueioTitulo}>Acesso restrito</h3>
          <p style={styles.bloqueioTexto}>
            A auditoria é exclusiva de administradores.
          </p>
          <p style={styles.diag}>
            Role no cliente: <code>{String(roleAtual)}</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <Toast
        visivel={toast.visivel}
        tipo={toast.tipo}
        mensagem={toast.mensagem}
        onClose={() => setToast((t) => ({ ...t, visivel: false }))}
      />

      <div style={styles.container}>
        <div style={styles.topo}>
          <div>
            <h2 style={styles.titulo}>Registro de auditoria</h2>
            <p style={styles.subtitulo}>
              {totalElements} evento(s) • página {page + 1} de{" "}
              {Math.max(totalPages, 1)}
            </p>
          </div>
          <button
            type="button"
            style={styles.btnRefresh}
            onClick={() => carregar(page)}
            disabled={loading}
            title="Atualizar"
          >
            <IoRefreshOutline size={20} color={IFPE.primary} />
          </button>
        </div>

        <div style={styles.filtrosCard}>
          <div style={styles.filtrosHeader}>
            <IoFilterOutline size={16} color={IFPE.primary} />
            <span style={styles.filtrosTitulo}>Filtros</span>
          </div>
          <div style={styles.filtrosGrid}>
            <label style={styles.label}>
              Ação
              <select
                style={styles.select}
                value={filtroAcao}
                onChange={(e) => setFiltroAcao(e.target.value)}
              >
                <option value="">Todas</option>
                {ACOES.filter(Boolean).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label style={styles.label}>
              Entidade
              <select
                style={styles.select}
                value={filtroEntidade}
                onChange={(e) => setFiltroEntidade(e.target.value)}
              >
                <option value="">Todas</option>
                {ENTIDADES.filter(Boolean).map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </label>
            <label style={styles.label}>
              ID do usuário
              <input
                style={styles.input}
                value={filtroUsuarioId}
                onChange={(e) => setFiltroUsuarioId(e.target.value)}
                placeholder="Ex: 3"
                inputMode="numeric"
              />
            </label>
          </div>
          <button
            type="button"
            style={styles.btnFiltrar}
            onClick={aplicarFiltros}
            disabled={loading}
          >
            <IoSearchOutline size={16} color="#fff" />
            Aplicar filtros
          </button>
        </div>

        {(erroPermissao || erroRota || detalheErro) && (
          <div style={styles.erroBox}>
            <IoAlertCircleOutline size={22} color="#dc2626" />
            <div>
              <strong>
                {erroPermissao
                  ? "Sem permissão (403)"
                  : erroRota
                  ? "Rota não encontrada (404)"
                  : "Falha ao carregar"}
              </strong>
              <p style={styles.erroTexto}>{detalheErro}</p>
              <p style={styles.diag}>
                Role no cliente: <code>{String(roleAtual)}</code>
                {" · "}
                Token: <code>{temToken ? "presente" : "ausente"}</code>
                {" · "}
                Path chamado: <code>GET /auditoria</code> (com baseURL …/api)
              </p>
              <p style={styles.erroTexto}>
                Checklist rápido: (1) Network → URL final deve ser{" "}
                <code>…/api/auditoria</code>; (2) header{" "}
                <code>Authorization: Bearer …</code>; (3) login devolveu{" "}
                <code>ROLE_ADM</code>; (4) backend na branch com o controller de
                auditoria liberado para ADM.
              </p>
            </div>
          </div>
        )}

        {loading ? (
          <div style={styles.loadingBox}>
            <div style={styles.spinner} />
            <span style={styles.loadingText}>Carregando auditoria...</span>
          </div>
        ) : registros.length === 0 && !erroPermissao && !erroRota ? (
          <div style={styles.vazio}>
            <IoDocumentTextOutline size={48} color="#cbd5e1" />
            <p style={styles.vazioTitulo}>Nenhum registro encontrado</p>
            <p style={styles.vazioSub}>
              Ajuste os filtros ou aguarde novas ações no sistema.
            </p>
          </div>
        ) : (
          <>
            <div style={styles.lista}>
              {registros.map((item) => {
                const aberto = expandidoId === item.id;
                return (
                  <button
                    key={item.id ?? `${item.dataHora}-${item.acao}`}
                    type="button"
                    style={styles.card}
                    onClick={() => setExpandidoId(aberto ? null : item.id)}
                  >
                    <div style={styles.cardTop}>
                      <span style={styles.pillAcao}>{item.acao || "—"}</span>
                      <span style={styles.pillEntidade}>
                        {item.entidade || "—"}
                      </span>
                      <span style={styles.data}>
                        {formatarDataHora(item.dataHora)}
                      </span>
                    </div>
                    <div>
                      <div style={styles.linha}>
                        <strong>
                          {item.usuarioNome || `Usuário #${item.usuarioId}`}
                        </strong>
                        {item.usuarioTipo && (
                          <span style={styles.tipoUser}>{item.usuarioTipo}</span>
                        )}
                      </div>
                      {item.descricao && (
                        <p style={styles.descricao}>{item.descricao}</p>
                      )}
                      {item.registroId != null && (
                        <span style={styles.meta}>
                          Registro ID: {item.registroId}
                        </span>
                      )}
                    </div>
                    {aberto && (
                      <div style={styles.detalhe}>
                        {(item.dadosAnteriores != null ||
                          item.dadosNovos != null) && (
                          <>
                            <div style={styles.detalheBloco}>
                              <span style={styles.detalheLabel}>
                                Dados anteriores
                              </span>
                              <pre style={styles.pre}>
                                {resumoJson(item.dadosAnteriores) || "null"}
                              </pre>
                            </div>
                            <div style={styles.detalheBloco}>
                              <span style={styles.detalheLabel}>Dados novos</span>
                              <pre style={styles.pre}>
                                {resumoJson(item.dadosNovos) || "null"}
                              </pre>
                            </div>
                          </>
                        )}
                        {item.dadosAnteriores == null &&
                          item.dadosNovos == null && (
                            <span style={styles.meta}>
                              Sem snapshot de dados neste evento.
                            </span>
                          )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div style={styles.paginacao}>
                <button
                  type="button"
                  style={styles.pageBtn}
                  disabled={page <= 0 || loading}
                  onClick={() => irParaPagina(page - 1)}
                >
                  <IoChevronBack size={18} />
                  Anterior
                </button>
                <span style={styles.pageInfo}>
                  {page + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  style={styles.pageBtn}
                  disabled={page >= totalPages - 1 || loading}
                  onClick={() => irParaPagina(page + 1)}
                >
                  Próxima
                  <IoChevronForward size={18} />
                </button>
              </div>
            )}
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
    paddingBottom: 32,
    maxWidth: 800,
    margin: "0 auto",
  },
  topo: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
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
  filtrosCard: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  filtrosHeader: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  filtrosTitulo: {
    fontSize: 13,
    fontWeight: 700,
    color: IFPE.primaryText,
  },
  filtrosGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
    gap: 10,
    marginBottom: 12,
  },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    fontSize: 11,
    fontWeight: 700,
    color: "#475569",
  },
  select: {
    height: 40,
    borderRadius: 10,
    border: "1.5px solid #e2e8f0",
    padding: "0 10px",
    fontSize: 13,
    backgroundColor: "#f8fafc",
  },
  input: {
    height: 40,
    borderRadius: 10,
    border: "1.5px solid #e2e8f0",
    padding: "0 10px",
    fontSize: 13,
    backgroundColor: "#f8fafc",
  },
  btnFiltrar: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: IFPE.primary,
    color: "#fff",
    border: "none",
    borderRadius: 10,
    padding: "10px 14px",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  },
  erroBox: {
    display: "flex",
    gap: 10,
    backgroundColor: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  erroTexto: {
    margin: "4px 0 0 0",
    fontSize: 12,
    color: "#7f1d1d",
    lineHeight: 1.4,
  },
  diag: {
    margin: "8px 0 0 0",
    fontSize: 11,
    color: "#991b1b",
  },
  loadingBox: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    padding: 40,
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
  vazio: {
    textAlign: "center",
    padding: 40,
  },
  vazioTitulo: {
    fontSize: 15,
    fontWeight: 700,
    color: "#334155",
    margin: "10px 0 4px",
  },
  vazioSub: { fontSize: 13, color: "#94a3b8", margin: 0 },
  lista: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  card: {
    width: "100%",
    textAlign: "left",
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    padding: 12,
    cursor: "pointer",
  },
  cardTop: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  pillAcao: {
    fontSize: 10,
    fontWeight: 800,
    backgroundColor: IFPE.primaryLight,
    color: IFPE.primary,
    padding: "2px 8px",
    borderRadius: 6,
  },
  pillEntidade: {
    fontSize: 10,
    fontWeight: 700,
    backgroundColor: "#f1f5f9",
    color: "#475569",
    padding: "2px 8px",
    borderRadius: 6,
  },
  data: {
    marginLeft: "auto",
    fontSize: 11,
    color: "#94a3b8",
  },
  linha: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 14,
    color: "#0f172a",
  },
  tipoUser: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: 600,
  },
  descricao: {
    margin: "6px 0 0 0",
    fontSize: 13,
    color: "#475569",
    lineHeight: 1.4,
  },
  meta: {
    display: "block",
    marginTop: 6,
    fontSize: 11,
    color: "#94a3b8",
  },
  detalhe: {
    marginTop: 10,
    paddingTop: 10,
    borderTop: "1px solid #f1f5f9",
  },
  detalheBloco: { marginBottom: 8 },
  detalheLabel: {
    fontSize: 10,
    fontWeight: 700,
    color: "#64748b",
    textTransform: "uppercase",
  },
  pre: {
    margin: "4px 0 0 0",
    padding: 8,
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    fontSize: 11,
    color: "#334155",
    overflowX: "auto",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  paginacao: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    marginTop: 16,
  },
  pageBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "8px 12px",
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    backgroundColor: "#fff",
    fontSize: 13,
    fontWeight: 600,
    color: "#334155",
    cursor: "pointer",
  },
  pageInfo: {
    fontSize: 13,
    fontWeight: 700,
    color: "#64748b",
  },
  bloqueio: {
    maxWidth: 400,
    margin: "60px auto",
    textAlign: "center",
    padding: 24,
  },
  bloqueioTitulo: {
    fontSize: 16,
    fontWeight: 800,
    color: "#0f172a",
    margin: "12px 0 6px",
  },
  bloqueioTexto: {
    fontSize: 13,
    color: "#64748b",
    margin: 0,
  },
};
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";
import {
  IoArrowBack,
  IoFlash,
  IoFlashOff,
  IoCamera,
  IoShieldCheckmarkOutline,
  IoSearchOutline,
} from "react-icons/io5";
import api from "../services/api";
import Toast from "../components/Toast";

const IFPE = {
  primary: "#15803d",
  primaryDark: "#166534",
  primaryLight: "#f0fdf4",
  accent: "#4ade80",
  pageBg: "#0f172a",
  headerBg: "#14532d",
};

/** QR do backend = texto do código patrimonial (ex.: PAT-000001), não URL/JSON */
function extrairCodigo(valorLido) {
  const texto = String(valorLido || "").trim();
  if (!texto) return null;
  const match = texto.match(/PAT-\d+/i);
  if (match) return match[0].toUpperCase();
  if (/^[A-Z0-9-]+$/i.test(texto) && texto.length <= 40) {
    return texto.toUpperCase();
  }
  return null;
}

export default function QrCodeScannerScreen() {
  const navigate = useNavigate();
  const html5QrCodeRef = useRef(null);
  const scannedRef = useRef(false);

  const [permission, setPermission] = useState(null); // null | true | false
  const [scanned, setScanned] = useState(false);
  const [torch, setTorch] = useState(false);
  const [codigoManual, setCodigoManual] = useState("");
  const [toast, setToast] = useState({
    visivel: false,
    tipo: "info",
    mensagem: "",
  });

  const mostrarToast = (mensagem, tipo = "erro") =>
    setToast({ visivel: true, tipo, mensagem });

  const pararScanner = async () => {
    if (!html5QrCodeRef.current) return;
    try {
      const estado = html5QrCodeRef.current.getState?.();
      // 2 = SCANNING no html5-qrcode
      if (estado === 2 || estado === undefined) {
        await html5QrCodeRef.current.stop().catch(() => {});
      }
      await html5QrCodeRef.current.clear?.().catch(() => {});
    } catch {
      // ignore
    }
  };

  const abrirDetalhes = async (valorLido) => {
    if (scannedRef.current) return;

    const codigo = extrairCodigo(valorLido);
    if (!codigo) {
      mostrarToast("QR inválido. Esperado código como PAT-000001.", "aviso");
      return;
    }

    scannedRef.current = true;
    setScanned(true);

    try {
      // Contrato João: GET /api/patrimonio/qrcode/{qrcode}
      // qrCode no banco = codigoPatrimonio
      const response = await api.get(
        `/patrimonio/qrcode/${encodeURIComponent(codigo)}`
      );

      const patrimonio = response.data;
      const materialId =
        patrimonio?.material?.id ||
        patrimonio?.materialId ||
        patrimonio?.material?.materialId;

      if (!materialId) {
        mostrarToast(
          "Material associado a este patrimônio não foi encontrado.",
          "erro"
        );
        scannedRef.current = false;
        setScanned(false);
        return;
      }

      await pararScanner();

      // Abre a rota de detalhes do material e envia o patrimônio lido para destaque.
      navigate(`/materiais/detalhes/${materialId}`, {
        replace: true,
        state: {
          material: patrimonio.material || { id: materialId },
          patrimonioDestaque: patrimonio,
        },
      });
    } catch (error) {
      const msg =
        error.response?.status === 404
          ? `Patrimônio ${codigo} não cadastrado no sistema.`
          : error.response?.data?.message ||
            "Erro ao consultar o código de patrimônio.";
      mostrarToast(msg, "erro");
      scannedRef.current = false;
      setScanned(false);
    }
  };

  const iniciarScanner = async () => {
    try {
      const devices = await Html5Qrcode.getCameras();
      if (!devices || devices.length === 0) {
        setPermission(false);
        return;
      }

      setPermission(true);

      // evita instâncias duplicadas
      if (html5QrCodeRef.current) {
        await pararScanner();
      }

      const html5QrCode = new Html5Qrcode("qr-reader");
      html5QrCodeRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        },
        (decodedText) => {
          if (!scannedRef.current) {
            abrirDetalhes(decodedText);
          }
        },
        () => {}
      );
    } catch (err) {
      console.error(err);
      setPermission(false);
    }
  };

  const solicitarPermissao = async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ video: true });
      iniciarScanner();
    } catch {
      setPermission(false);
      mostrarToast("Permissão de câmera negada.", "erro");
    }
  };

  useEffect(() => {
    iniciarScanner();
    return () => {
      pararScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleTorch = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      const videoTrack = stream.getVideoTracks()[0];
      const capabilities = videoTrack.getCapabilities?.() || {};

      if (capabilities.torch) {
        await videoTrack.applyConstraints({
          advanced: [{ torch: !torch }],
        });
        setTorch((t) => !t);
      } else {
        mostrarToast("Flash não suportado neste dispositivo.", "aviso");
      }
      // não para o stream do scanner principal se já estiver rodando
      stream.getTracks().forEach((t) => {
        if (t !== videoTrack) t.stop();
      });
    } catch {
      mostrarToast("Não foi possível controlar o flash.", "aviso");
    }
  };

  const buscarManual = () => {
    if (!codigoManual.trim()) {
      mostrarToast("Informe o código, ex.: PAT-000001.", "aviso");
      return;
    }
    abrirDetalhes(codigoManual.trim());
  };

  if (permission === null) {
    return (
      <div style={styles.center}>
        <div style={styles.spinner} />
      </div>
    );
  }

  if (permission === false) {
    return (
      <div style={styles.permissionContainer}>
        <Toast
          visivel={toast.visivel}
          tipo={toast.tipo}
          mensagem={toast.mensagem}
          onClose={() => setToast((t) => ({ ...t, visivel: false }))}
        />

        <div style={styles.permissionIconCircle}>
          <IoCamera size={44} color={IFPE.accent} />
        </div>

        <h2 style={styles.permissionTitle}>Acesso à Câmera</h2>
        <p style={styles.permissionText}>
          Precisamos da permissão para ler o QR Code dos bens patrimoniais
          (código no formato PAT-000001).
        </p>

        <button
          type="button"
          style={styles.permissionButton}
          onClick={solicitarPermissao}
        >
          <IoShieldCheckmarkOutline size={18} color="#ffffff" />
          <span style={styles.permissionButtonText}>Permitir Acesso</span>
        </button>

        <div style={styles.manualBox}>
          <label style={styles.manualLabel}>Ou digite o código</label>
          <div style={styles.manualRow}>
            <input
              style={styles.manualInput}
              value={codigoManual}
              onChange={(e) => setCodigoManual(e.target.value.toUpperCase())}
              placeholder="PAT-000001"
              onKeyDown={(e) => e.key === "Enter" && buscarManual()}
            />
            <button type="button" style={styles.btnBuscar} onClick={buscarManual}>
              <IoSearchOutline size={18} color="#fff" />
            </button>
          </div>
        </div>

        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => navigate(-1)}
        >
          <span style={styles.secondaryButtonText}>Voltar</span>
        </button>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <Toast
        visivel={toast.visivel}
        tipo={toast.tipo}
        mensagem={toast.mensagem}
        onClose={() => setToast((t) => ({ ...t, visivel: false }))}
      />

      <div id="qr-reader" style={styles.camera} />

      <div style={styles.topControls}>
        <button
          type="button"
          style={styles.iconCircleBtn}
          onClick={() => navigate(-1)}
        >
          <IoArrowBack size={22} color="#ffffff" />
        </button>

        <div style={styles.topCenterTitleBox}>
          <span style={styles.topCenterTitle}>Leitor Patrimonial</span>
        </div>

        <button
          type="button"
          style={{
            ...styles.iconCircleBtn,
            ...(torch ? styles.iconCircleBtnActive : {}),
          }}
          onClick={toggleTorch}
        >
          {torch ? (
            <IoFlash size={20} color="#f59e0b" />
          ) : (
            <IoFlashOff size={20} color="#ffffff" />
          )}
        </button>
      </div>

      <div style={styles.overlay}>
        <div style={styles.targetFrame}>
          <div style={{ ...styles.corner, ...styles.cornerTL }} />
          <div style={{ ...styles.corner, ...styles.cornerTR }} />
          <div style={{ ...styles.corner, ...styles.cornerBL }} />
          <div style={{ ...styles.corner, ...styles.cornerBR }} />
          <div style={styles.crosshairH} />
          <div style={styles.crosshairV} />
        </div>

        <div style={styles.hintContainer}>
          <h3 style={styles.title}>Posicione o QR Code</h3>
          <p style={styles.subtitle}>
            O QR guarda só o código patrimonial (ex.: PAT-000001), igual ao
            gerado no backend.
          </p>
        </div>
      </div>

      {/* Campo manual sempre visível (PC / câmera falha) */}
      <div style={styles.manualBar}>
        <input
          style={styles.manualInputBar}
          value={codigoManual}
          onChange={(e) => setCodigoManual(e.target.value.toUpperCase())}
          placeholder="PAT-000001"
          onKeyDown={(e) => e.key === "Enter" && buscarManual()}
        />
        <button
          type="button"
          style={styles.btnBuscarBar}
          onClick={buscarManual}
          disabled={scanned}
        >
          Buscar
        </button>
      </div>
    </div>
  );
}

const styles = {
  container: {
    position: "relative",
    width: "100%",
    height: "100vh",
    backgroundColor: "#000000",
    overflow: "hidden",
    fontFamily: "sans-serif",
  },
  camera: {
    width: "100%",
    height: "100%",
  },
  center: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    height: "100vh",
    backgroundColor: IFPE.pageBg,
  },
  spinner: {
    width: 40,
    height: 40,
    border: "3px solid #334155",
    borderTop: `3px solid ${IFPE.primary}`,
    borderRadius: "50%",
    animation: "spin 0.8s linear infinite",
  },

  permissionContainer: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    height: "100vh",
    backgroundColor: IFPE.pageBg,
    padding: 24,
    textAlign: "center",
    fontFamily: "sans-serif",
  },
  permissionIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(74, 222, 128, 0.12)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
    border: "1px solid rgba(74, 222, 128, 0.3)",
  },
  permissionTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: "#ffffff",
    marginBottom: 8,
  },
  permissionText: {
    fontSize: 14,
    color: "#94a3b8",
    lineHeight: 1.5,
    marginBottom: 28,
    maxWidth: 300,
  },
  permissionButton: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: IFPE.primary,
    height: 50,
    width: "100%",
    maxWidth: 280,
    borderRadius: 14,
    border: "none",
    cursor: "pointer",
    marginBottom: 16,
    boxShadow: "0 4px 12px rgba(21, 128, 61, 0.35)",
  },
  permissionButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: 700,
  },
  manualBox: {
    width: "100%",
    maxWidth: 280,
    marginBottom: 16,
    textAlign: "left",
  },
  manualLabel: {
    display: "block",
    fontSize: 11,
    fontWeight: 700,
    color: "#94a3b8",
    marginBottom: 6,
  },
  manualRow: {
    display: "flex",
    gap: 8,
  },
  manualInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    border: "1.5px solid #334155",
    backgroundColor: "#1e293b",
    color: "#fff",
    padding: "0 12px",
    fontSize: 14,
    fontWeight: 600,
    outline: "none",
  },
  btnBuscar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    border: "none",
    backgroundColor: IFPE.primary,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  secondaryButton: {
    background: "transparent",
    border: "none",
    padding: "10px 20px",
    cursor: "pointer",
  },
  secondaryButtonText: {
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: 600,
  },

  topControls: {
    position: "absolute",
    top: 24,
    left: 16,
    right: 16,
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    zIndex: 20,
  },
  iconCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(15, 23, 42, 0.75)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    border: "1px solid rgba(255, 255, 255, 0.15)",
    cursor: "pointer",
  },
  iconCircleBtnActive: {
    backgroundColor: "rgba(245, 158, 11, 0.25)",
    border: "1px solid #f59e0b",
  },
  topCenterTitleBox: {
    backgroundColor: "rgba(20, 83, 45, 0.85)",
    padding: "8px 14px",
    borderRadius: 20,
    border: "1px solid rgba(74, 222, 128, 0.35)",
  },
  topCenterTitle: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: 0.4,
  },

  overlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    pointerEvents: "none",
    zIndex: 10,
  },
  targetFrame: {
    width: 240,
    height: 240,
    position: "relative",
    marginBottom: 32,
  },
  corner: {
    position: "absolute",
    width: 26,
    height: 26,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTop: `3.5px solid ${IFPE.accent}`,
    borderLeft: `3.5px solid ${IFPE.accent}`,
    borderTopLeftRadius: 10,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTop: `3.5px solid ${IFPE.accent}`,
    borderRight: `3.5px solid ${IFPE.accent}`,
    borderTopRightRadius: 10,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottom: `3.5px solid ${IFPE.accent}`,
    borderLeft: `3.5px solid ${IFPE.accent}`,
    borderBottomLeftRadius: 10,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottom: `3.5px solid ${IFPE.accent}`,
    borderRight: `3.5px solid ${IFPE.accent}`,
    borderBottomRightRadius: 10,
  },
  crosshairH: {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    width: 20,
    height: 1.5,
    backgroundColor: "rgba(74, 222, 128, 0.45)",
  },
  crosshairV: {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    height: 20,
    width: 1.5,
    backgroundColor: "rgba(74, 222, 128, 0.45)",
  },
  hintContainer: {
    textAlign: "center",
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    padding: "14px 20px",
    borderRadius: 16,
    maxWidth: 300,
    border: "1px solid rgba(74, 222, 128, 0.2)",
  },
  title: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: 800,
    margin: 0,
  },
  subtitle: {
    color: "#bbf7d0",
    fontSize: 12.5,
    margin: "4px 0 0 0",
    lineHeight: 1.4,
  },

  manualBar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 24,
    zIndex: 20,
    display: "flex",
    gap: 8,
    pointerEvents: "auto",
  },
  manualInputBar: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.2)",
    backgroundColor: "rgba(15, 23, 42, 0.9)",
    color: "#fff",
    padding: "0 14px",
    fontSize: 14,
    fontWeight: 600,
    outline: "none",
  },
  btnBuscarBar: {
    height: 46,
    padding: "0 16px",
    borderRadius: 12,
    border: "none",
    backgroundColor: IFPE.primary,
    color: "#fff",
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
  },
};
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import QRCode from "react-native-qrcode-svg";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { PublicKey } from "@solana/web3.js";
import {
  addCustomerIx,
  getProgram,
  initStoreIx,
  pesosToBase,
  setAgentIx,
  storePda,
} from "@caja-viva/shared";
import {
  enviarTexto,
  enviarVoz,
  escucharTienda,
  getTienda,
  mandarRecordatorio,
  type Accion,
  type Snapshot,
} from "./src/api";
import { anunciarPago, reproducirUrl } from "./src/sound";
import { connectWallet, connection, signAndSend } from "./src/wallet";
import { AGENT_PUBKEY, MXN_PER_USDC, USDC_MINT } from "./src/config";

const C = {
  bg: "#0b1020",
  card: "#141b33",
  ink: "#f8fafc",
  muted: "#a5b0cf",
  brand: "#facc15",
  ok: "#22c55e",
  bad: "#f87171",
  rec: "#ef4444",
};

const DEMO_STORE = process.env.EXPO_PUBLIC_DEMO_STORE || "";
const program = getProgram(connection);
const $ = (n: number) => `$${n.toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;

type Tab = "caja" | "fiado" | "corte" | "tienda";

export default function App() {
  const [tab, setTab] = useState<Tab>("caja");
  const [store, setStore] = useState<string>(DEMO_STORE);
  const [owner, setOwner] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [ultimo, setUltimo] = useState<string>("Sin movimientos todavía");
  const [cobro, setCobro] = useState<Extract<Accion, { tipo: "cobro" }> | null>(null);
  const [pagado, setPagado] = useState(false);
  const [sugerencia, setSugerencia] = useState<{ cliente: string; wallet: string; texto: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    try {
      setSnap(await getTienda(store));
    } catch (e) {
      console.warn("tienda", (e as Error).message);
    }
  }, [store]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Eventos on-chain en tiempo real (vía backend)
  useEffect(() => {
    if (!store) return;
    return escucharTienda(store, (ev) => {
      if (ev.tipo === "SaleEvent") {
        setUltimo(`Venta cobrada: ${$(ev.montoPesos)}`);
        setPagado(true);
        anunciarPago(ev.montoPesos, "venta");
        refresh();
      } else if (ev.tipo === "RepaidEvent") {
        setUltimo(`Abono de fiado: ${$(ev.montoPesos)}${ev.aTiempo ? " (a tiempo)" : ""}`);
        anunciarPago(ev.montoPesos, "abono");
        refresh();
      } else if (ev.tipo === "FiadoEvent") {
        setUltimo(`Fiado apuntado: ${$(ev.montoPesos)}`);
        refresh();
      } else if (ev.tipo === "SugerenciaRecordatorio") {
        setSugerencia(ev);
      }
    });
  }, [store, refresh]);

  const onAccion = (a: Accion) => {
    if (!a) return;
    if (a.tipo === "cobro") {
      setPagado(false);
      setCobro(a);
    } else if (a.tipo === "fiado_apuntado") {
      setUltimo(`Fiado a ${a.cliente}: ${$(a.montoPesos)}`);
      refresh();
    } else if (a.tipo === "recordatorio") {
      Linking.openURL(a.whatsapp).catch(() => Alert.alert("Link", a.link));
    }
  };

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="light" />
      <View style={s.header}>
        <Text style={s.logo}>Caja Viva</Text>
        <Text style={s.small}>{store ? `Tienda ${store.slice(0, 4)}…${store.slice(-4)}` : "Sin tienda"}</Text>
      </View>

      {sugerencia && (
        <View style={[s.card, { borderColor: C.brand, borderWidth: 2, marginHorizontal: 16 }]}>
          <Text style={s.body}>⏰ {sugerencia.texto}</Text>
          <View style={s.row}>
            <Btn
              label="Mandar recordatorio"
              onPress={async () => {
                const r = await mandarRecordatorio(store, sugerencia.wallet);
                setSugerencia(null);
                Linking.openURL(r.whatsapp).catch(() => Alert.alert("Link de pago", r.link));
              }}
            />
            <Btn label="Luego" ghost onPress={() => setSugerencia(null)} />
          </View>
        </View>
      )}

      <View style={{ flex: 1 }}>
        {tab === "caja" && <Caja store={store} snap={snap} ultimo={ultimo} onAccion={onAccion} />}
        {tab === "fiado" && <Fiado store={store} snap={snap} refresh={refresh} />}
        {tab === "corte" && <Corte store={store} snap={snap} refresh={refresh} />}
        {tab === "tienda" && (
          <Tienda
            store={store}
            owner={owner}
            onOwner={(pk) => {
              setOwner(pk.toBase58());
              setStore(storePda(pk).toBase58());
            }}
            refresh={refresh}
          />
        )}
      </View>

      <View style={s.tabs}>
        {(
          [
            ["caja", "🎤 Caja"],
            ["fiado", "📒 Fiado"],
            ["corte", "🧾 Corte"],
            ["tienda", "🏪 Tienda"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}>
            <Text style={[s.tabText, tab === k && { color: "#111827" }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Modal visible={!!cobro} animationType="slide" onRequestClose={() => setCobro(null)}>
        <SafeAreaView style={[s.root, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
          {cobro && !pagado && (
            <>
              <Text style={s.h2}>Cobrar</Text>
              <Text style={[s.huge, { color: C.brand }]}>{$(cobro.montoPesos)}</Text>
              <View style={{ backgroundColor: "#fff", padding: 16, borderRadius: 24, marginVertical: 24 }}>
                <QRCode value={cobro.url} size={300} />
              </View>
              <Text style={s.body}>Escanea con tu wallet de Solana</Text>
              <Text style={s.small}>≈ {cobro.montoUsdc.toFixed(2)} USDC</Text>
            </>
          )}
          {pagado && (
            <>
              <Text style={{ fontSize: 96 }}>✅</Text>
              <Text style={[s.huge, { color: C.ok }]}>¡Pagado!</Text>
            </>
          )}
          <View style={{ width: "100%", marginTop: 32 }}>
            <Btn label={pagado ? "Listo" : "Cerrar"} ghost={!pagado} onPress={() => setCobro(null)} />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ------------------------------------------------------------------ Caja (micrófono)

function Caja({
  store,
  snap,
  ultimo,
  onAccion,
}: {
  store: string;
  snap: Snapshot | null;
  ultimo: string;
  onAccion: (a: Accion) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [estado, setEstado] = useState<"listo" | "grabando" | "pensando">("listo");
  const [dijiste, setDijiste] = useState("");
  const [respuesta, setRespuesta] = useState("Mantén presionado y dime qué cobrar o apuntar.");
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    AudioModule.requestRecordingPermissionsAsync();
  }, []);

  const procesar = async (p: Promise<Awaited<ReturnType<typeof enviarTexto>>>) => {
    setEstado("pensando");
    try {
      const r = await p;
      setDijiste(r.transcripcion);
      setRespuesta(r.texto);
      setConfirmar(r.accion?.tipo === "confirmar" ? r.accion.resumen : null);
      onAccion(r.accion);
      if (r.audioUrl) reproducirUrl(r.audioUrl).catch(() => {});
    } catch (e) {
      setRespuesta(`Error: ${(e as Error).message}`);
    } finally {
      setEstado("listo");
    }
  };

  const start = async () => {
    if (!store) return Alert.alert("Primero conecta tu tienda en la pestaña Tienda");
    const { granted } = await AudioModule.requestRecordingPermissionsAsync();
    if (!granted) return Alert.alert("Necesito permiso del micrófono");
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    startedAt.current = Date.now();
    setEstado("grabando");
  };

  const stop = async () => {
    if (estado !== "grabando") return;
    await recorder.stop();
    if (Date.now() - startedAt.current < 400 || !recorder.uri) {
      setEstado("listo");
      return;
    }
    procesar(enviarVoz(store, recorder.uri));
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <View style={s.card}>
        <Text style={s.label}>Vendido hoy</Text>
        <Text style={[s.huge, { color: C.brand }]}>{$(snap?.ventasHoy ?? 0)}</Text>
        <Text style={s.small}>Último: {ultimo}</Text>
      </View>

      <View style={{ alignItems: "center", marginVertical: 8 }}>
        <Pressable
          onPressIn={start}
          onPressOut={stop}
          disabled={estado === "pensando"}
          style={[s.mic, estado === "grabando" && { backgroundColor: C.rec, transform: [{ scale: 1.08 }] }]}
        >
          {estado === "pensando" ? (
            <ActivityIndicator size="large" color="#111827" />
          ) : (
            <Text style={{ fontSize: 88 }}>{estado === "grabando" ? "🔴" : "🎤"}</Text>
          )}
        </Pressable>
        <Text style={[s.body, { marginTop: 12 }]}>
          {estado === "grabando" ? "Te escucho… suelta para enviar" : estado === "pensando" ? "Pensando…" : "Mantén presionado para hablar"}
        </Text>
      </View>

      {!!dijiste && <Text style={s.small}>Dijiste: “{dijiste}”</Text>}
      <View style={s.card}>
        <Text style={s.body}>{respuesta}</Text>
      </View>

      {confirmar && (
        <View style={s.row}>
          <Btn label="✅ Sí" onPress={() => procesar(enviarTexto(store, "sí"))} />
          <Btn label="✖ No" ghost onPress={() => procesar(enviarTexto(store, "no"))} />
        </View>
      )}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ Fiado

function Fiado({ store, snap, refresh }: { store: string; snap: Snapshot | null; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const clientes = snap?.clientes ?? [];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
        />
      }
    >
      <Text style={s.h2}>Libreta del fiado</Text>
      <Text style={s.small}>Pendiente total: {$(snap?.fiadoPendiente ?? 0)}</Text>
      {clientes.length === 0 && <Text style={s.body}>Aún no hay clientes. Dalos de alta en Tienda.</Text>}
      {clientes.map((c) => {
        const total = c.reputacion.aTiempo + c.reputacion.tarde;
        const estrellas = total === 0 ? "Nuevo" : "⭐".repeat(Math.max(1, Math.round((c.reputacion.aTiempo / total) * 5)));
        return (
          <View key={c.wallet} style={[s.card, c.vencido && { borderColor: C.bad, borderWidth: 2 }]}>
            <View style={[s.row, { justifyContent: "space-between" }]}>
              <Text style={s.h3}>{c.nombre}</Text>
              <Text style={[s.h3, { color: c.debe > 0 ? C.brand : C.ok }]}>{$(c.debe)}</Text>
            </View>
            <Text style={s.small}>
              Límite {$(c.limite)}
              {c.debe > 0 && c.vence > 0
                ? ` · ${c.vencido ? "VENCIDO" : "vence"} ${new Date(c.vence * 1000).toLocaleDateString("es-MX")}`
                : ""}
            </Text>
            <Text style={s.small}>
              Reputación: {estrellas} · {c.reputacion.aTiempo} a tiempo, {c.reputacion.tarde} tarde · {c.reputacion.tiendas}{" "}
              {c.reputacion.tiendas === 1 ? "tienda" : "tiendas"}
            </Text>
            {c.debe > 0 && (
              <View style={{ marginTop: 8 }}>
                <Btn
                  label={busy === c.wallet ? "Generando nota de voz…" : "🔊 Mandar recordatorio"}
                  ghost={!c.vencido}
                  onPress={async () => {
                    setBusy(c.wallet);
                    try {
                      const r = await mandarRecordatorio(store, c.wallet);
                      await Linking.openURL(r.whatsapp).catch(() => Alert.alert("Link de pago", r.link));
                    } catch (e) {
                      Alert.alert("Error", (e as Error).message);
                    } finally {
                      setBusy(null);
                    }
                  }}
                />
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ Corte de caja

function Corte({ store, snap, refresh }: { store: string; snap: Snapshot | null; refresh: () => Promise<void> }) {
  const [texto, setTexto] = useState<string | null>(null);
  const vencidos = snap?.clientes.filter((c) => c.vencido) ?? [];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={s.h2}>Corte de caja</Text>
      <Stat label="Vendido hoy" value={$(snap?.ventasHoy ?? 0)} color={C.brand} />
      <Stat label="Fiado pendiente" value={$(snap?.fiadoPendiente ?? 0)} />
      <Stat label="Fiado que apuntó el agente hoy" value={`${$(snap?.fiadoAgenteHoy ?? 0)} de ${$(snap?.topeAgente ?? 0)}`} />
      <Stat label="Ventas históricas" value={$(snap?.ventasTotales ?? 0)} />
      <View style={s.card}>
        <Text style={s.label}>Vencidos</Text>
        {vencidos.length === 0 ? (
          <Text style={[s.body, { color: C.ok }]}>Nadie vencido 🎉</Text>
        ) : (
          vencidos.map((c) => (
            <Text key={c.wallet} style={[s.body, { color: C.bad }]}>
              {c.nombre}: {$(c.debe)}
            </Text>
          ))
        )}
      </View>
      {texto && (
        <View style={s.card}>
          <Text style={s.body}>{texto}</Text>
        </View>
      )}
      <Btn
        label="🔊 Dime el corte"
        onPress={async () => {
          await refresh();
          const r = await enviarTexto(store, "Dame el corte de caja de hoy");
          setTexto(r.texto);
          if (r.audioUrl) reproducirUrl(r.audioUrl).catch(() => {});
        }}
      />
    </ScrollView>
  );
}

// ------------------------------------------------------------------ Tienda (MWA)

function Tienda({
  store,
  owner,
  onOwner,
  refresh,
}: {
  store: string;
  owner: string | null;
  onOwner: (pk: PublicKey) => void;
  refresh: () => Promise<void>;
}) {
  const [existe, setExiste] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [nombre, setNombre] = useState("");
  const [wallet, setWallet] = useState("");
  const [limite, setLimite] = useState("500");
  const [tope, setTope] = useState("1000");
  const [agente, setAgente] = useState(AGENT_PUBKEY);

  useEffect(() => {
    if (!store) return setExiste(null);
    connection.getAccountInfo(new PublicKey(store)).then((a) => setExiste(!!a));
  }, [store, busy]);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      Alert.alert("Listo", label);
      await refresh();
    } catch (e) {
      Alert.alert("No se pudo", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h2}>Mi tienda</Text>
      <View style={s.card}>
        <Text style={s.label}>Wallet del tendero</Text>
        <Text style={s.body}>{owner ? `${owner.slice(0, 6)}…${owner.slice(-6)}` : "Sin conectar"}</Text>
        <Btn
          label={owner ? "Reconectar wallet" : "Conectar wallet"}
          onPress={() => run("Wallet conectada", async () => onOwner(await connectWallet()))}
        />
      </View>

      {owner && existe === false && (
        <View style={s.card}>
          <Text style={s.label}>Abrir tienda on-chain</Text>
          <Field label="Tope diario de fiado del agente (pesos)" value={tope} onChange={setTope} numeric />
          <Btn
            label="Crear tienda"
            onPress={() =>
              run("Tienda creada", () =>
                signAndSend(async (pk) => {
                  if (!USDC_MINT) throw new Error("Falta EXPO_PUBLIC_USDC_MINT");
                  return [
                    await initStoreIx(program, {
                      owner: pk,
                      mint: new PublicKey(USDC_MINT),
                      agentDailyCap: pesosToBase(Number(tope), MXN_PER_USDC),
                    }),
                  ];
                })
              )
            }
          />
        </View>
      )}

      {owner && existe && (
        <>
          <View style={s.card}>
            <Text style={s.label}>Agente de voz</Text>
            <Field label="Llave pública del agente" value={agente} onChange={setAgente} />
            <Field label="Tope diario de fiado (pesos)" value={tope} onChange={setTope} numeric />
            <Btn
              label="Autorizar agente"
              onPress={() =>
                run("Agente autorizado", () =>
                  signAndSend(async (pk) => [
                    await setAgentIx(program, {
                      owner: pk,
                      agent: new PublicKey(agente.trim()),
                      agentDailyCap: pesosToBase(Number(tope), MXN_PER_USDC),
                    }),
                  ])
                )
              }
            />
          </View>

          <View style={s.card}>
            <Text style={s.label}>Nuevo cliente de fiado</Text>
            <Field label="Nombre" value={nombre} onChange={setNombre} />
            <Field label="Wallet del cliente" value={wallet} onChange={setWallet} />
            <Field label="Límite (pesos)" value={limite} onChange={setLimite} numeric />
            <Btn
              label="Dar de alta"
              onPress={() =>
                run(`${nombre} dado de alta`, () =>
                  signAndSend(async (pk) => [
                    await addCustomerIx(program, {
                      owner: pk,
                      customerWallet: new PublicKey(wallet.trim()),
                      name: nombre.trim().slice(0, 32),
                      limit: pesosToBase(Number(limite), MXN_PER_USDC),
                    }),
                  ])
                )
              }
            />
          </View>
        </>
      )}
      {busy && <ActivityIndicator size="large" color={C.brand} />}
    </ScrollView>
  );
}

// ------------------------------------------------------------------ UI

function Btn({ label, onPress, ghost }: { label: string; onPress: () => void; ghost?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.btn, ghost && s.btnGhost, pressed && { opacity: 0.7 }]}>
      <Text style={[s.btnText, ghost && { color: C.ink }]}>{label}</Text>
    </Pressable>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={s.card}>
      <Text style={s.label}>{label}</Text>
      <Text style={[s.h1, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  numeric,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  numeric?: boolean;
}) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={s.small}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? "numeric" : "default"}
        autoCapitalize="none"
        style={s.input}
        placeholderTextColor={C.muted}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 16, paddingTop: 36, paddingBottom: 8 },
  logo: { color: C.brand, fontSize: 32, fontWeight: "900" },
  card: { backgroundColor: C.card, borderRadius: 24, padding: 20, gap: 6 },
  label: { color: C.muted, fontSize: 18, fontWeight: "700" },
  huge: { color: C.ink, fontSize: 64, fontWeight: "900" },
  h1: { color: C.ink, fontSize: 40, fontWeight: "900" },
  h2: { color: C.ink, fontSize: 30, fontWeight: "900" },
  h3: { color: C.ink, fontSize: 24, fontWeight: "800" },
  body: { color: C.ink, fontSize: 22, lineHeight: 30 },
  small: { color: C.muted, fontSize: 17 },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  mic: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: C.brand,
    alignItems: "center",
    justifyContent: "center",
    elevation: 8,
  },
  btn: { flex: 1, backgroundColor: C.brand, borderRadius: 18, paddingVertical: 18, alignItems: "center" },
  btnGhost: { backgroundColor: "transparent", borderWidth: 2, borderColor: "#334155" },
  btnText: { color: "#111827", fontSize: 20, fontWeight: "900" },
  input: {
    backgroundColor: "#0f1530",
    color: C.ink,
    fontSize: 20,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#334155",
  },
  tabs: { flexDirection: "row", padding: 8, gap: 6, backgroundColor: "#0a0f1f" },
  tab: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: "center" },
  tabOn: { backgroundColor: C.brand },
  tabText: { color: C.ink, fontSize: 16, fontWeight: "800" },
});

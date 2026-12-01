"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Label } from "@/shared/components/ui/label";
import { Input } from "@/shared/components/ui/input";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { DatePickerBR } from "@/shared/components/ui/date-picker-br";
import { Button } from "@/shared/components/ui/button";
import { FileUpload } from "@/shared/files/components/FileUpload";
import { AllPermissionsGate } from "@shared/components/auth/PermissionGate";
import { TIPO_GRAVACAO_OPTIONS } from "@features/gravacoes/lib/constants";
import { hojeLocalISO, tituloProvisorio } from "@features/gravacoes/lib/rascunho";
import {
  Mic, BookOpen, Presentation, FileAudio,
  ArrowRight, ArrowLeft, Loader2, Layers,
} from "lucide-react";
import Link from "next/link";

type Tipo = (typeof TIPO_GRAVACAO_OPTIONS)[number]["value"];

const TIPO_ICONS: Record<Tipo, typeof Mic> = {
  SERMAO: Mic,
  ESTUDO_BIBLICO: BookOpen,
  PALESTRA: Presentation,
  OUTRO: FileAudio,
};

const TIPO_DESCRIPTIONS: Record<Tipo, string> = {
  SERMAO: "Gravação completa do culto. Depois do envio você marca o trecho do sermão.",
  ESTUDO_BIBLICO: "Estudo bíblico gravado.",
  PALESTRA: "Palestra ou conferência.",
  OUTRO: "Outro tipo de gravação (assembleia, reunião, etc).",
};

function getLastSunday(): string {
  const now = new Date();
  return hojeLocalISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()));
}

type Step = "tipo" | "data" | "upload";

function NovaGravacaoForm() {
  const createGravacao = useMutation(api.gravacoes.mutations.create);
  const router = useRouter();

  const [step, setStep] = useState<Step>("tipo");
  const [tipo, setTipo] = useState<Tipo | "">("");
  const [data, setData] = useState(getLastSunday());
  // Titulo sugerido acompanha tipo e data ate a pessoa editar o campo.
  const [tituloDigitado, setTituloDigitado] = useState<string | null>(null);
  const [pregadorNome, setPregadorNome] = useState("");
  const [textoBase, setTextoBase] = useState("");
  const [creating, setCreating] = useState(false);
  // Endereco do audio ja enviado quando a criacao falhou: a nova tentativa nao reenvia.
  const [audioPendente, setAudioPendente] = useState<string | null>(null);

  // O FileUpload avisa enquanto comprime ou envia: nesse tempo nao da para voltar.
  const [uploading, setUploading] = useState(false);

  const titulo = tituloDigitado ?? (tipo ? tituloProvisorio(tipo, data) : "");

  // Valores atuais para o callback do envio, que pode terminar depois de a
  // tela mudar (o callback guardado na hora do clique ficaria com valores velhos).
  // step null = tela desmontada.
  const atual = useRef<{
    step: Step | null;
    tipo: Tipo | "";
    data: string;
    titulo: string;
    pregadorNome: string;
    textoBase: string;
  }>({ step, tipo, data, titulo, pregadorNome, textoBase });
  useEffect(() => {
    atual.current = { step, tipo, data, titulo, pregadorNome, textoBase };
  });
  useEffect(() => {
    const ref = atual;
    return () => {
      ref.current.step = null;
    };
  }, []);
  // Impede segunda criacao enquanto uma ja esta em andamento (o estado "creating"
  // so chega na proxima renderizacao; o ref vale na hora).
  const criandoRef = useRef(false);

  const criarGravacao = async (audioUrl: string) => {
    const c = atual.current;
    // Tela desmontada: nao ha onde mostrar nada.
    if (c.step === null) return;
    // Saiu do passo de envio antes de o envio terminar: nao cria; o audio fica
    // guardado e a nova tentativa aparece ao voltar ao passo de envio.
    if (c.step !== "upload") {
      setAudioPendente(audioUrl);
      return;
    }
    if (!c.tipo) return;
    if (criandoRef.current) return;
    criandoRef.current = true;
    setCreating(true);
    try {
      const id = await createGravacao({
        titulo: c.titulo.trim(),
        tipo: c.tipo,
        data: c.data,
        pregadorNome: c.pregadorNome.trim() || undefined,
        textoBase: c.textoBase.trim() || undefined,
        audioUrl,
      });
      toast.success("Gravação publicada");
      // Mantem "creating" ligado ate a tela trocar, para nao enviar duas vezes.
      router.replace(`/gravacoes/${id}/admin`);
    } catch (error) {
      criandoRef.current = false;
      setAudioPendente(audioUrl);
      setCreating(false);
      toast.error(error instanceof Error ? error.message : "Erro ao criar gravação");
    }
  };

  const handleAudioUploaded = (url: string | undefined) => {
    if (!url) return;
    void criarGravacao(url);
  };

  const stepNumber = step === "tipo" ? 1 : step === "data" ? 2 : 3;

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Link lote */}
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" className="text-xs text-muted-foreground min-h-11 md:min-h-0" asChild>
          <Link href="/gravacoes/lote">
            <Layers className="h-3.5 w-3.5 mr-1" />
            Upload em lote
          </Link>
        </Button>
      </div>

      {/* Progresso */}
      <div className="flex items-center gap-2 px-1">
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex items-center gap-2 flex-1">
            <div
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                n <= stepNumber ? "bg-primary" : "bg-muted"
              }`}
            />
          </div>
        ))}
      </div>

      {/* Step 1: Tipo */}
      {step === "tipo" && (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold">Qual o tipo da gravação?</h2>
              <p className="text-sm text-muted-foreground">Escolha o que melhor descreve o áudio.</p>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {TIPO_GRAVACAO_OPTIONS.map((opt) => {
                const Icon = TIPO_ICONS[opt.value] || FileAudio;
                const isSelected = tipo === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => setTipo(opt.value)}
                    className={`flex items-start gap-3 p-3 rounded-lg border text-left transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border hover:bg-accent/50"
                    }`}
                  >
                    <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                    <div>
                      <span className="text-sm font-medium">{opt.label}</span>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {TIPO_DESCRIPTIONS[opt.value]}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <Button
              className="w-full h-11 md:h-9"
              disabled={!tipo}
              onClick={() => setStep("data")}
            >
              Continuar
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Data e dados da gravação */}
      {step === "data" && (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold">Dados da gravação</h2>
              <p className="text-sm text-muted-foreground">
                A gravação é publicada assim que o áudio terminar de enviar. Dá para editar tudo depois.
              </p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="data">Data</Label>
              <DatePickerBR
                id="data"
                value={data}
                onChange={(iso) => setData(iso)}
                className="text-base"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="titulo">Título</Label>
              <Input
                id="titulo"
                value={titulo}
                onChange={(e) => setTituloDigitado(e.target.value)}
                autoComplete="off"
                className="text-base md:text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="pregador">Pregador (opcional)</Label>
              <Input
                id="pregador"
                value={pregadorNome}
                onChange={(e) => setPregadorNome(e.target.value)}
                autoComplete="off"
                className="text-base md:text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="textoBase">Texto base / Passagem (opcional)</Label>
              <Input
                id="textoBase"
                value={textoBase}
                onChange={(e) => setTextoBase(e.target.value)}
                placeholder="Ex: Romanos 8:28-30"
                autoComplete="off"
                className="text-base md:text-sm"
              />
            </div>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep("tipo")} className="flex-1 h-11 md:h-9">
                <ArrowLeft className="h-4 w-4 mr-1" />
                Voltar
              </Button>
              <Button
                onClick={() => setStep("upload")}
                disabled={!data || !titulo.trim()}
                className="flex-1 h-11 md:h-9"
              >
                Continuar
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Upload */}
      {step === "upload" && (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold">Envie o áudio</h2>
              <p className="text-sm text-muted-foreground">
                MP3, M4A ou WAV. O áudio será comprimido automaticamente antes do envio. Ao terminar o envio, a gravação é publicada.
              </p>
            </div>

            {audioPendente ? (
              <div className="space-y-3 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-sm">
                  O áudio já foi enviado, mas a gravação não foi criada. Tente de novo; o áudio não precisa ser reenviado.
                </p>
                <Button
                  className="w-full h-11 md:h-9"
                  disabled={creating}
                  onClick={() => void criarGravacao(audioPendente)}
                >
                  {creating ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                  Tentar de novo
                </Button>
              </div>
            ) : (
              !creating && (
                <FileUpload
                  folder="gravacoes-audio"
                  entityId="new"
                  accept="audio/*"
                  maxSizeMB={200}
                  onChange={handleAudioUploaded}
                  onBusyChange={setUploading}
                  label="Arraste ou clique para enviar"
                />
              )
            )}

            {creating && !audioPendente && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 p-3 rounded-md">
                <Loader2 className="h-4 w-4 animate-spin" />
                Publicando gravação...
              </div>
            )}

            {!creating && !uploading && (
              <Button variant="outline" onClick={() => setStep("data")} className="w-full h-11 md:h-9">
                <ArrowLeft className="h-4 w-4 mr-1" />
                Voltar
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function NovaGravacaoPage() {
  return (
    <AllPermissionsGate
      permissions={["gravacoes:create", "gravacoes:update"]}
      skeleton={<Skeleton className="h-96 w-full max-w-lg mx-auto" />}
      fallback={
        <p className="text-muted-foreground">
          Sem permissão para cadastrar gravações. É preciso poder criar e editar gravações.
        </p>
      }
    >
      <NovaGravacaoForm />
    </AllPermissionsGate>
  );
}

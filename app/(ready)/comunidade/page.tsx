import { Youtube } from "lucide-react";
import { PermissionGate } from "@shared/components/auth/PermissionGate";
import { HeaderLayout } from "@shared/components/layout/HeaderLayout";
import { PageHeader } from "@shared/components/layout/PageHeader";
import { Button } from "@shared/components/ui/button";
import { ContinueListeningCard } from "@features/comunidade/components/ContinueListeningCard";
import { RecentByTipo } from "@features/comunidade/components/RecentByTipo";

const CANAL_YOUTUBE_URL = "https://www.youtube.com/@igrejayonhap";

export default function ComunidadePage() {
  return (
    <HeaderLayout>
      <div className="-m-4 md:-m-6 md:max-w-2xl md:mx-auto">
        <div className="flex flex-col gap-5 py-4 md:py-6">
          <div className="px-4 flex flex-col gap-3">
            <PageHeader title="Gravações" subtitle="Sermões, estudos e palestras" />
            <PermissionGate permission="gravacoes:read">
              <Button asChild variant="outline" className="h-11 w-full md:w-fit">
                <a href={CANAL_YOUTUBE_URL} target="_blank" rel="noopener noreferrer">
                  <Youtube aria-hidden />
                  Ouvir sermão no YouTube
                </a>
              </Button>
            </PermissionGate>
            <ContinueListeningCard />
          </div>

          <RecentByTipo titulo="Pregações" tipo="SERMAO" />
          <RecentByTipo titulo="Estudos" tipo="ESTUDO_BIBLICO" />
          <RecentByTipo titulo="Palestras" tipo="PALESTRA" />
        </div>
      </div>
    </HeaderLayout>
  );
}

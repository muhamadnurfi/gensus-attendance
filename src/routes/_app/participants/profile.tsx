import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { resolveDefaultParticipantIdFn } from "@/lib/server/participants.functions";

export const Route = createFileRoute("/_app/participants/profile")({
  loader: async () => {
    const defaultId = await resolveDefaultParticipantIdFn();
    if (defaultId) {
      throw redirect({
        to: "/participants/$participantId",
        params: { participantId: defaultId },
        replace: true,
      });
    }
    return { empty: true };
  },
  component: EmptyParticipantProfilePage,
});

function EmptyParticipantProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Participant Profile & Attendance History"
        description="Profil peserta dan riwayat kehadiran pada seluruh sesi yang telah selesai."
      />
      <section className="rounded-xl border border-border bg-card px-6 py-12 text-center shadow-2xs">
        <Users className="mx-auto h-10 w-10 text-muted-foreground/70" aria-hidden="true" />
        <h2 className="mt-3 text-base font-semibold text-foreground">Belum Ada Data Participant</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Tambahkan peserta terlebih dahulu pada halaman Participants untuk melihat profil dan
          statistik kehadirannya.
        </p>
        <div className="mt-5">
          <Link to="/participants">
            <Button>Buka Halaman Participants</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

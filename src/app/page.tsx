import { MapPinned } from "lucide-react";
import { HomeActions } from "@/components/home/home-actions";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-10 sm:py-16">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-primary">
          <MapPinned className="size-6" aria-hidden />
          <span className="text-sm font-semibold tracking-wide uppercase">Pinpoint</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          See where your group is, and meet up without the back-and-forth.
        </h1>
        <p className="text-muted-foreground">
          Create a room, share the 8-character code, and everyone in it can see each other on the map.
        </p>
      </header>
      <HomeActions />
    </main>
  );
}
